import { Link, useLocation } from "react-router";
import { AuthShell } from "@/components/auth-shell";
import { InlineAlert } from "@/components/feedback";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Where people land once their account is gone, and when they try to join again too soon. */
export default function AccountDeleted() {
  const { rejoinFrom } = (useLocation().state ?? {}) as { rejoinFrom?: string | null };
  const when = rejoinFrom
    ? `from ${new Date(rejoinFrom).toLocaleString("en-GB", { dateStyle: "long", timeStyle: "short" })}`
    : "7 days after you deleted it";
  return (
    <AuthShell title="Your account is deleted">
      <div className="space-y-6">
        <InlineAlert tone="success" title="Your data is gone">
          We deleted this account and everything in it, and signed you out. You can join again with
          the same email {when}.
        </InlineAlert>
        <Link to="/" className={cn(buttonVariants({ variant: "secondary", size: "lg" }), "w-full")}>
          Go to the home page
        </Link>
      </div>
    </AuthShell>
  );
}
