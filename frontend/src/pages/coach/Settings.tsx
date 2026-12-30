import { useQuery } from "@tanstack/react-query";
import { api } from "@/api/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/misc";
import { PageHeader } from "@/components/feedback";
import { DeleteAccountCard } from "@/components/delete-account";
import { AppearanceCard, DevicesCard, YourDataCard } from "@/components/settings-cards";
import { SignInDetailsCard } from "@/components/sign-in-details";
import { YourDetailsCard } from "@/components/your-details";

export default function Settings() {
  const { data: usage } = useQuery({ queryKey: ["coach-usage"], queryFn: api.coachUsage });

  return (
    <div className="max-w-[720px] space-y-6">
      <PageHeader title="Settings" description="Your account, and how Orbit Talent works for you." />

      <YourDetailsCard />
      <SignInDetailsCard />
      <DevicesCard />
      <AppearanceCard />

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

      <YourDataCard>
        One ZIP file with your account details, your profile, your CVs, every assessment and every tailored version.
      </YourDataCard>

      <DeleteAccountCard>
        This deletes your profile, your CVs, every assessment and tailored version, and your sign-in.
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
