import { InlineAlert } from "@/components/feedback";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/misc";

/** While the profile loads, or when it couldn't. */
export function ProfileState({ failed, retry }: { failed: boolean; retry: () => void }) {
  if (!failed)
    return (
      <div role="status" aria-label="Loading" className="space-y-6">
        <Skeleton className="h-40" />
        <Skeleton className="h-96" />
      </div>
    );
  return (
    <InlineAlert
      tone="error"
      title="Your profile didn't load"
      action={
        <Button size="sm" variant="secondary" onClick={retry}>
          Try again
        </Button>
      }
    >
      Check your connection and try again.
    </InlineAlert>
  );
}
