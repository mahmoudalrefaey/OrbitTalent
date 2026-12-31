import { createClient } from "@supabase/supabase-js";
import { authMessage } from "@/context/auth";
import { humanToken } from "@/lib/human";

/**
 * Proof that someone can read the account's email: Supabase emails a code, and entering it
 * starts a new session. That session stays here, apart from the signed-in one. Nothing saves
 * it or tells other tabs about it, so it only serves the one request it was started for.
 */
const start = () =>
  createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
      storageKey: "orbittalent-email-code",
    },
  }).auth;
let client: ReturnType<typeof start> | undefined;
const apart = () => (client ??= start());

/** Emails a code to someone who already has an account. */
export async function sendEmailCode(email: string): Promise<void> {
  const { error } = await apart().signInWithOtp({
    email,
    options: { shouldCreateUser: false, captchaToken: await humanToken() },
  });
  if (error) throw new Error(authMessage(error));
}

/** Exchanges the code for the access token of its new session. Each code works once. */
export async function checkEmailCode(email: string, code: string): Promise<string> {
  const { data, error } = await apart().verifyOtp({ email, token: code, type: "email" });
  if (error?.code === "otp_expired") {
    throw new Error("That code is wrong or has expired. Check the latest email, or send a new code.");
  }
  if (error) throw new Error(authMessage(error));
  if (!data.session) throw new Error("We couldn't check that code. Send a new one and try again.");
  return data.session.access_token;
}
