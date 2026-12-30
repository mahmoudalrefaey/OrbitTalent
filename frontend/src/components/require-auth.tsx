import { Navigate, Outlet, useLocation } from "react-router";
import type { AccountType } from "@/api/client";
import { homeFor, useAuth } from "@/context/auth";
import { LoadingScreen } from "@/components/loading-screen";

/** Gate for signed-in routes. Logged out: to /signin (returning here afterwards).
 *  No account type yet: to /welcome. The other account type: to that person's home.
 *  A job seeker who hasn't finished joining: to /start, whatever they asked for. */
export function RequireAuth({ type }: { type?: AccountType }) {
  const { user, deleted, loading } = useAuth();
  const location = useLocation();

  if (loading) return <LoadingScreen label="Checking your session…" />;
  if (!user) {
    if (deleted) return <Navigate to="/account-deleted" replace state={deleted} />;
    return <Navigate to="/signin" replace state={{ from: location.pathname }} />;
  }
  if (type && user.needs_account_type) return <Navigate to="/welcome" replace />;
  if (type && user.account_type !== type) return <Navigate to={homeFor(user)} replace />;
  if (type === "candidate") {
    const joining = location.pathname === "/start";
    if (user.needs_about_you !== joining) return <Navigate to={homeFor(user)} replace />;
    // The welcome is shown once.
    if (user.welcomed && location.pathname === "/ready") return <Navigate to="/me" replace />;
  }
  return <Outlet />;
}
