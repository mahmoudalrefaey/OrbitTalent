import { Link } from "react-router";
import { useAuth } from "@/context/auth";
import { ChangePassword } from "@/components/change-password";

/** Everything that protects the account. More ways, such as two-step sign-in, belong here. */
export function Security() {
  const { user } = useAuth();
  if (!user?.google_only) return <ChangePassword />;
  return (
    <div className="space-y-3">
      <p className="max-w-prose text-body text-muted-foreground">
        You sign in with Google, so you don&apos;t have an Orbit Talent password. If you&apos;d like another way in, you
        can set one.
      </p>
      <Link
        to="/forgot-password"
        state={{ email: user.email }}
        className="inline-flex min-h-11 items-center text-sm font-medium text-link underline-offset-4 hover:underline"
      >
        Set a password by email
      </Link>
    </div>
  );
}
