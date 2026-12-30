import { useQuery } from "@tanstack/react-query";
import { api } from "@/api/client";
import { DeleteAccountCard } from "@/components/delete-account";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { PageHeader } from "@/components/feedback";
import { AppearanceCard, DevicesCard, YourDataCard } from "@/components/settings-cards";
import { setScoringDetails, useScoringDetails } from "@/lib/prefs";
import { useToast } from "@/components/toast";
import { SignInDetailsCard } from "@/components/sign-in-details";
import { YourDetailsCard } from "@/components/your-details";

export default function Settings() {
  const details = useScoringDetails();
  const toast = useToast();
  const { data: totals } = useQuery({ queryKey: ["overview"], queryFn: api.overview });

  return (
    <div className="max-w-[720px] space-y-6">
      <PageHeader title="Settings" description="Your account, and how Orbit Talent works for you." />

      <YourDetailsCard />
      <SignInDetailsCard />
      <DevicesCard />
      <AppearanceCard />

      <Card>
        <CardHeader>
          <CardTitle id="details-label">Show scoring details</CardTitle>
          <CardDescription>
            Shows how each result was produced (scoring stage, model cost and cached results) on profiles, lists and
            Insights. Useful for whoever manages your plan; most people can leave it off.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Switch
            checked={details}
            onCheckedChange={(v) => {
              setScoringDetails(v);
              toast({ tone: "info", message: v ? "Scoring details are now visible." : "Scoring details are hidden." });
            }}
            aria-labelledby="details-label"
          />
        </CardContent>
      </Card>

      <YourDataCard>
        One ZIP file with your account details, your company and the roles you set up. It leaves out the CVs you uploaded,
        because they&apos;re other people&apos;s data.
      </YourDataCard>

      <DeleteAccountCard>
        This deletes your workspace with all its roles, every CV you uploaded and its results, and your sign-in.
        {totals && totals.total_jobs > 0 && (
          <>
            {" "}
            Right now that&apos;s{" "}
            <strong className="text-foreground">
              {count(totals.total_jobs, "role", "roles")} and {count(totals.total_candidates, "person", "people")}
            </strong>
            .
          </>
        )}
      </DeleteAccountCard>
    </div>
  );
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
