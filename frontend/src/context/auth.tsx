import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useNavigate } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import type { Session } from "@supabase/supabase-js";
import { api, setDeletedHandler, setUnauthorizedHandler, type AccountType, type Me } from "@/api/client";
import type { AccountChoice } from "@/lib/privacy";
import { supabase } from "@/lib/supabase";
import { dayAndTime } from "@/lib/when";

/** The signed-in person, as the app shows them. */
export interface User {
  id: string;
  email: string;
  name: string;
  /** A hiring team member's own role, such as Recruiter. */
  job_title: string;
  account_type: AccountType | null;
  needs_account_type: boolean;
  /** A job seeker who hasn't finished step 2 of joining. */
  needs_about_you: boolean;
  /** A job seeker who has seen the welcome. */
  welcomed: boolean;
  guide_hidden: boolean;
  workspace: Me["workspace"];
  /** Signs in with Google and has no Orbit Talent password. */
  google_only: boolean;
}

/** rejoinFrom: when they can join again with the same email, if the API said. */
export interface Deleted {
  rejoinFrom: string | null;
}

interface AuthCtx {
  user: User | null;
  /** Set once this person's account is deleted, until someone signs in again. */
  deleted: Deleted | null;
  loading: boolean; // true while the session is being restored
  login: (email: string, password: string) => Promise<User>;
  /** Returns needsConfirmation=true when the person must click the link in their email first. */
  register: (
    email: string,
    password: string,
    name: string,
    choice: AccountChoice,
    work?: { company: string; job_title: string }
  ) => Promise<{ needsConfirmation: boolean }>;
  /** Signs in with Google's answer and the one-time code it was asked with. A new person who
   * already chose a side (on the sign-up page) gets it saved before anything else happens;
   * without one, they still need to choose. */
  signInWithGoogle: (
    credential: string,
    code: string,
    choice?: AccountChoice
  ) => Promise<{ user: User; isNew: boolean }>;
  /** Sends the signup confirmation link again (the first one expires after an hour). */
  resendConfirmation: (email: string) => Promise<void>;
  /** Emails a link that signs the person in on /reset-password to choose a new password. */
  requestPasswordReset: (email: string) => Promise<void>;
  /** Sets a new password for the signed-in person (after a reset link, or from settings). */
  setNewPassword: (password: string) => Promise<void>;
  /** Starts an email change. Supabase emails a confirmation link to the new address (and, with
   * secure email change on, to the current one too); nothing changes until it's confirmed. */
  changeEmail: (newEmail: string) => Promise<void>;
  /** Changes the password of someone who knows the current one, and signs out other devices. */
  changePassword: (current: string, next: string) => Promise<{ othersSignedOut: boolean }>;
  /** Saves the given details; the rest stay as they are. */
  saveDetails: (changes: { name?: string; job_title?: string; company?: string }) => Promise<void>;
  /** Shows what the API just answered about step 2, the welcome or the guide. */
  updateMe: (me: Me) => void;
  chooseAccountType: (choice: AccountChoice) => Promise<User>;
  /** Signs out on this device only. */
  logout: () => Promise<void>;
  /** Signs out on every device. Throws, still signed in, if that didn't work. */
  logoutEverywhere: () => Promise<void>;
  /** The account is gone: ends the session on this device and shows when they can join again. */
  leaveDeleted: (rejoinFrom: string | null) => void;
  refresh: () => Promise<User | null>;
}

const AuthContext = createContext<AuthCtx | undefined>(undefined);

/** Where a person lands after signing in. */
export function homeFor(user: User | null): string {
  if (!user) return "/signin";
  if (user.needs_account_type) return "/welcome";
  if (user.account_type !== "candidate") return "/app";
  if (user.needs_about_you) return "/start";
  return user.welcomed ? "/me" : "/ready";
}

/** Supabase's English error messages, in Orbit Talent's voice. */
export function authMessage(err: unknown): string {
  const code = (err as { code?: string } | null)?.code;
  const msg = err instanceof Error ? err.message : String(err ?? "");
  const inbox = inboxMessage(err);
  if (inbox) return inbox;
  if (code === "invalid_credentials" || /invalid login credentials/i.test(msg))
    return "That email and password don't match. Check them and try again.";
  if (code === "email_not_confirmed" || /email not confirmed/i.test(msg))
    return "Confirm your email first: open the link we sent you, then sign in.";
  if (code === "user_already_exists" || /already registered/i.test(msg))
    return "This email is already in use.";
  if (code === "over_email_send_rate_limit" || /rate limit/i.test(msg))
    return "Too many attempts. Wait a minute and try again.";
  if (code === "weak_password") return "Choose a stronger password (at least 8 characters).";
  if (code === "current_password_invalid" || code === "current_password_required")
    return "That's not your current password. Try again, or reset it by email.";
  if (code === "same_password") return "That's your current password. Choose a different one.";
  if (code === "email_exists" || /already been registered/i.test(msg))
    return "That email is already used by another account.";
  if (code === "email_address_invalid") return "Enter a valid email address.";
  if (code === "session_not_found" || code === "session_expired" || /auth session missing/i.test(msg))
    return "Your reset link has expired. Ask for a new one.";
  return msg || "Something went wrong. Please try again.";
}

/** Our own check, just before Supabase would create an account: this inbox already has one, or
 * had one until recently (migration 0014). Null when Supabase refused for another reason. */
export function inboxMessage(err: unknown): string | null {
  const msg = err instanceof Error ? err.message : "";
  if (!/^This email (is already in use|was used for)/.test(msg)) return null;
  return msg.replace(/\d{4}-\d\d-\d\dT[\d:]+Z/, dayAndTime);
}

/** An Error in Orbit Talent's voice that keeps Supabase's error code for the page to branch on. */
function authError(err: { code?: string } & Error): Error & { code?: string } {
  return Object.assign(new Error(authMessage(err)), { code: err.code });
}

/** True when sign-in failed only because the email address isn't confirmed yet. */
export function isUnconfirmed(err: unknown): boolean {
  return (err as { code?: string } | null)?.code === "email_not_confirmed";
}

const confirmRedirect = () => `${window.location.origin}/auth/callback`;
const resetRedirect = () => `${window.location.origin}/reset-password`;
const emailChangeRedirect = () => `${window.location.origin}/auth/email-change`;

function toUser(me: Me, session: Session): User {
  const providers: unknown = session.user.app_metadata?.providers;
  return {
    id: me.user_id,
    email: me.email ?? session.user.email ?? "",
    name: me.name,
    job_title: me.job_title,
    account_type: me.account_type,
    needs_account_type: me.needs_account_type,
    needs_about_you: me.needs_about_you,
    welcomed: me.welcomed,
    guide_hidden: me.guide_hidden,
    workspace: me.workspace,
    google_only: Array.isArray(providers) && providers.includes("google") && !providers.includes("email"),
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [deleted, setDeleted] = useState<Deleted | null>(null);
  const nav = useNavigate();
  const qc = useQueryClient();
  // While signInWithGoogle saves a new person's side, the "signed in" event must not show them
  // as someone who still has to choose.
  const settling = useRef(false);

  // Someone else may sign in on this tab next: forget what was loaded for this person.
  const userId = user?.id;
  useEffect(() => (userId ? () => qc.clear() : undefined), [userId, qc]);

  const load = useCallback(async (session: Session | null): Promise<User | null> => {
    if (!session) {
      setUser(null);
      return null;
    }
    try {
      const u = toUser(await api.me(), session);
      setDeleted(null);
      setUser(u);
      return u;
    } catch (e) {
      console.error("could not load your account", e);
      setUser(null);
      return null;
    }
  }, []);

  useEffect(() => {
    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      load(data.session).finally(() => active && setLoading(false));
    });
    // Supabase advises against awaiting its own calls inside this callback, so the
    // profile load is deferred to the next tick.
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT") setUser(null);
      else if (settling.current) return; // signInWithGoogle loads the account itself
      else if (event === "SIGNED_IN" || event === "USER_UPDATED")
        setTimeout(() => active && load(session), 0);
    });
    // The API rejected the token (expired or revoked): end the local session.
    setUnauthorizedHandler(() => {
      supabase.auth.signOut({ scope: "local" }).finally(() => setUser(null));
    });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [load]);

  const login = useCallback(
    async (email: string, password: string) => {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw authError(error);
      const u = await load(data.session);
      if (!u) throw new Error("We couldn't load your account. Please try again.");
      return u;
    },
    [load]
  );

  const register = useCallback(
    async (email: string, password: string, name: string, choice: AccountChoice, work?: { company: string; job_title: string }) => {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          // A database trigger copies account_type and cv_consent into app_metadata at signup.
          // The API reads the name, company and role from the token on the first visit.
          data: { name, ...choice, ...work },
          emailRedirectTo: confirmRedirect(),
        },
      });
      if (error) throw new Error(authMessage(error));
      // With email confirmation on, Supabase returns no session (and, for an address that's
      // already registered, a user with no identities).
      if (data.user && data.user.identities?.length === 0)
        throw new Error(authMessage({ code: "user_already_exists" }));
      if (!data.session) return { needsConfirmation: true };
      await load(data.session);
      return { needsConfirmation: false };
    },
    [load]
  );

  const resendConfirmation = useCallback(async (email: string) => {
    const { error } = await supabase.auth.resend({
      type: "signup",
      email,
      options: { emailRedirectTo: confirmRedirect() },
    });
    if (error) throw authError(error);
  }, []);

  const requestPasswordReset = useCallback(async (email: string) => {
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: resetRedirect() });
    if (error) throw authError(error);
  }, []);

  const setNewPassword = useCallback(async (password: string) => {
    const { error } = await supabase.auth.updateUser({ password });
    if (error) throw authError(error);
  }, []);

  const changeEmail = useCallback(async (newEmail: string) => {
    const { error } = await supabase.auth.updateUser(
      { email: newEmail },
      { emailRedirectTo: emailChangeRedirect() }
    );
    if (error) throw authError(error);
  }, []);

  const changePassword = useCallback(async (current: string, next: string) => {
    const { error } = await supabase.auth.updateUser({ password: next, current_password: current });
    if (error) throw authError(error);
    const { error: othersStay } = await supabase.auth.signOut({ scope: "others" });
    void qc.invalidateQueries({ queryKey: ["devices"] });
    return { othersSignedOut: !othersStay };
  }, [qc]);

  const saveDetails = useCallback(
    async ({ company, ...own }: { name?: string; job_title?: string; company?: string }) => {
      if (Object.keys(own).length) {
        const { name, job_title } = await api.updateMe(own);
        setUser((u) => u && { ...u, name, job_title });
      }
      if (company !== undefined) {
        const workspace = await api.renameCompany(company);
        setUser((u) => u && { ...u, workspace });
      }
    },
    []
  );

  const updateMe = useCallback(
    ({ needs_about_you, welcomed, guide_hidden }: Me) =>
      setUser((u) => u && { ...u, needs_about_you, welcomed, guide_hidden }),
    []
  );

  const leaveDeleted = useCallback(
    (rejoinFrom: string | null) => {
      // Pages that need an account send people there themselves (RequireAuth), because this
      // page change can finish after the sign-out.
      setDeleted({ rejoinFrom });
      nav("/account-deleted", { replace: true, state: { rejoinFrom } });
      supabase.auth.signOut({ scope: "local" }).finally(() => setUser(null));
    },
    [nav]
  );
  // They deleted this account (maybe on another device), or are joining again too soon.
  useEffect(() => setDeletedHandler(leaveDeleted), [leaveDeleted]);

  const chooseAccountType = useCallback(
    async (choice: AccountChoice) => {
      const res = await api.chooseAccountType(choice);
      // The new claim is only in a fresh access token.
      const { data } = res.refresh_session
        ? await supabase.auth.refreshSession()
        : await supabase.auth.getSession();
      const u = await load(data.session);
      if (!u) throw new Error("We couldn't load your account. Please try again.");
      return u;
    },
    [load]
  );

  const signInWithGoogle = useCallback(
    async (credential: string, code: string, choice?: AccountChoice) => {
      settling.current = true;
      try {
        const { data, error } = await supabase.auth.signInWithIdToken({
          provider: "google",
          token: credential,
          nonce: code,
        });
        if (error) {
          console.error("Google sign-in was refused", error);
          throw new Error(
            inboxMessage(error) ?? "Google sign-in didn't work. Try again, or use your email."
          );
        }
        const isNew = (await api.me()).needs_account_type;
        if (isNew && choice) return { user: await chooseAccountType(choice), isNew };
        const user = await load(data.session);
        if (!user) throw new Error("We couldn't load your account. Please try again.");
        return { user, isNew };
      } finally {
        settling.current = false;
      }
    },
    [load, chooseAccountType]
  );

  const logout = useCallback(async () => {
    try {
      await supabase.auth.signOut({ scope: "local" });
    } finally {
      setUser(null);
    }
  }, []);

  const logoutEverywhere = useCallback(async () => {
    const { error } = await supabase.auth.signOut({ scope: "global" });
    if (error) throw new Error("We couldn't reach our sign-in service. Try again in a moment.");
    setUser(null);
  }, []);

  const refresh = useCallback(async () => {
    const { data } = await supabase.auth.getSession();
    return load(data.session);
  }, [load]);

  const value = useMemo(
    () => ({
      user,
      deleted,
      loading,
      login,
      register,
      signInWithGoogle,
      resendConfirmation,
      requestPasswordReset,
      setNewPassword,
      changeEmail,
      changePassword,
      saveDetails,
      updateMe,
      chooseAccountType,
      logout,
      logoutEverywhere,
      leaveDeleted,
      refresh,
    }),
    [
      user,
      deleted,
      loading,
      login,
      register,
      signInWithGoogle,
      resendConfirmation,
      requestPasswordReset,
      setNewPassword,
      changeEmail,
      changePassword,
      saveDetails,
      updateMe,
      chooseAccountType,
      logout,
      logoutEverywhere,
      leaveDeleted,
      refresh,
    ]
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthCtx {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
