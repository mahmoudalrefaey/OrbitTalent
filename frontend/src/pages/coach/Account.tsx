import { useQuery } from "@tanstack/react-query";
import { api } from "@/api/client";
import { useAuth } from "@/context/auth";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/misc";
import { PageHeader } from "@/components/feedback";
import { DeleteAccountCard } from "@/components/delete-account";
import { SignInDetailsCard } from "@/components/sign-in-details";

export default function Account() {
  const { user } = useAuth();
  const { data: usage } = useQuery({ queryKey: ["coach-usage"], queryFn: api.coachUsage });

  return (
    <div className="space-y-8">
      <PageHeader title="Account" description={user?.email} />

      {usage && (
        <Card>
          <CardHeader>
            <CardTitle>This month's free allowance</CardTitle>
            <CardDescription>Resets on the 1st of each month.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Meter label="CV checks" used={usage.assessments_used} limit={usage.assessments_limit} />
            <Meter label="Tailorings" used={usage.tailorings_used} limit={usage.tailorings_limit} />
          </CardContent>
        </Card>
      )}

      <SignInDetailsCard />

      <DeleteAccountCard>
        This deletes your CVs, every assessment and tailored version, and your sign-in.
      </DeleteAccountCard>
    </div>
  );
}

function Meter({ label, used, limit }: { label: string; used: number; limit: number }) {
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-caption">
        <span className="text-muted-foreground">{label}</span>
        <span className="tabular font-medium text-foreground">
          {used} of {limit}
        </span>
      </div>
      <Progress value={limit ? (used / limit) * 100 : 0} label={label} />
    </div>
  );
}
