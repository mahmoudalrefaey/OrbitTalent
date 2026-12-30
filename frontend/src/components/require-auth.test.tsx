import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";

const useAuth = vi.fn();
vi.mock("@/context/auth", async (orig) => ({
  ...(await orig<typeof import("@/context/auth")>()),
  useAuth: () => useAuth(),
}));
vi.mock("@/lib/supabase", () => ({ supabase: { auth: {} } }));
const { RequireAuth } = await import("./require-auth");

function Where() {
  const loc = useLocation();
  return <p>at {loc.pathname}{loc.state?.from ? ` from ${loc.state.from}` : ""}</p>;
}

function renderAt(url: string) {
  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route element={<RequireAuth type="hr" />}>
          <Route path="/app/*" element={<p>HR workspace</p>} />
        </Route>
        <Route element={<RequireAuth type="candidate" />}>
          <Route path="/me/*" element={<p>CV coach</p>} />
          <Route path="/start" element={<p>About you</p>} />
          <Route path="/ready" element={<p>The welcome</p>} />
        </Route>
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>
  );
}

const person = (over = {}) => ({
  id: "u",
  email: "a@example.com",
  name: "A",
  account_type: "hr",
  needs_account_type: false,
  needs_about_you: false,
  welcomed: true,
  workspace: null,
  google_only: false,
  ...over,
});

describe("RequireAuth", () => {
  it("shows a loading screen while the session is restored", () => {
    useAuth.mockReturnValue({ user: null, loading: true });
    renderAt("/app");
    expect(screen.getByText("Checking your session…")).toBeInTheDocument();
  });

  it("sends signed-out people to sign in, remembering where they were going", () => {
    useAuth.mockReturnValue({ user: null, loading: false });
    renderAt("/app/jobs/6");
    expect(screen.getByText("at /signin from /app/jobs/6")).toBeInTheDocument();
  });

  it("lets the right account type in", () => {
    useAuth.mockReturnValue({ user: person(), loading: false });
    renderAt("/app");
    expect(screen.getByText("HR workspace")).toBeInTheDocument();
  });

  it("sends a job seeker who opens the HR app to the CV coach", () => {
    useAuth.mockReturnValue({ user: person({ account_type: "candidate" }), loading: false });
    renderAt("/app");
    expect(screen.getByText("CV coach")).toBeInTheDocument();
  });

  it("asks people without an account type to choose one", () => {
    useAuth.mockReturnValue({ user: person({ account_type: null, needs_account_type: true }), loading: false });
    renderAt("/me");
    expect(screen.getByText("at /welcome")).toBeInTheDocument();
  });

  it.each(["/me", "/me/profile/edit/links", "/me/assess", "/ready", "/app"])("keeps a job seeker who opens %s on step 2 until it's done", (url) => {
    useAuth.mockReturnValue({ user: person({ account_type: "candidate", needs_about_you: true, welcomed: false }), loading: false });
    renderAt(url);
    expect(screen.getByText("About you")).toBeInTheDocument();
  });

  it("shows the welcome after step 2, and only once", () => {
    const seeker = { account_type: "candidate", welcomed: false };
    useAuth.mockReturnValue({ user: person(seeker), loading: false });
    renderAt("/start");
    expect(screen.getByText("The welcome")).toBeInTheDocument();
    useAuth.mockReturnValue({ user: person({ ...seeker, welcomed: true }), loading: false });
    renderAt("/ready");
    renderAt("/start");
    expect(screen.getAllByText("CV coach")).toHaveLength(2);
  });

  it("never shows step 2 to a hiring team", () => {
    useAuth.mockReturnValue({ user: person(), loading: false });
    renderAt("/start");
    expect(screen.getByText("HR workspace")).toBeInTheDocument();
  });
});
