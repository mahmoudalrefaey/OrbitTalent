import { useAuth } from "@/context/auth";
import { EmailDetails } from "@/components/settings/email";
import { YourDetails } from "@/components/settings/your-details";

/** Name (role and company for hiring teams) and the email they sign in with. */
export function Account() {
  const { user } = useAuth();
  return (
    <div className="space-y-6">
      <YourDetails />
      <div className="border-t border-border pt-6">
        {user?.google_only ? (
          <p className="text-body text-muted-foreground">
            You sign in with Google, as <strong className="text-foreground">{user.email}</strong>.
          </p>
        ) : (
          <EmailDetails />
        )}
      </div>
    </div>
  );
}
