import { useQuery } from "@tanstack/react-query";
import { api } from "@/api/client";
import { InlineAlert } from "@/components/feedback";
import { Progress, Skeleton } from "@/components/ui/misc";
import { errorText } from "@/lib/utils";

const useUsage = () => useQuery({ queryKey: ["coach-usage"], queryFn: api.coachUsage });

/** The server counts by month in UTC. */
export function resetDate(now = new Date()): string {
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", timeZone: "UTC" }).format(next);
}

export function useSubscriptionGist(): string {
  const { data } = useUsage();
  return data ? `Free plan, ${data.assessments_used} of ${data.assessments_limit} CV checks used` : "Free plan";
}

export function Meters() {
  const { data, error } = useUsage();
  if (error) return <InlineAlert tone="error" title="We couldn't load what you've used">{errorText(error)}</InlineAlert>;
  if (!data) return <Skeleton className="h-16 w-full" />;
  return (
    <div className="space-y-4">
      <Meter label="CV checks" used={data.assessments_used} limit={data.assessments_limit} />
      <Meter label="Tailorings" used={data.tailorings_used} limit={data.tailorings_limit} />
      <Meter label="CV improvements" used={data.improvements_used} limit={data.improvements_limit} />
    </div>
  );
}

/** The plan and what's used. Paid plans go here once there is something to buy. */
export function Subscription() {
  return (
    <div className="max-w-md space-y-4">
      <p className="text-body text-copy">
        <strong className="text-foreground">Free plan.</strong> What you&apos;ve used this month:
      </p>
      <Meters />
      <p className="text-caption text-muted-foreground">Starts again on {resetDate()}.</p>
    </div>
  );
}

function Meter({ label, used, limit }: { label: string; used: number; limit: number }) {
  return (
    <div className="space-y-1.5">
      <div className="flex justify-between text-body">
        <span className="text-copy">{label}</span>
        <span className="tabular font-semibold text-foreground">
          {used} of {limit}
        </span>
      </div>
      <Progress value={limit ? (used / limit) * 100 : 0} label={label} />
    </div>
  );
}
