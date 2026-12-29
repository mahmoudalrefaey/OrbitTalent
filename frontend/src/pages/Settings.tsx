import { useQuery } from "@tanstack/react-query";
import { api } from "@/api/client";
import { DeleteAccountCard } from "@/components/delete-account";
import { Switch } from "@/components/ui/switch";
import { PageHeader } from "@/components/feedback";
import { useTheme } from "@/components/theme-provider";
import { setScoringDetails, useScoringDetails } from "@/lib/prefs";
import { useToast } from "@/components/toast";
import { SignInDetailsCard } from "@/components/sign-in-details";

function Row({
  id,
  title,
  description,
  children,
}: {
  id: string;
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-6 py-4 first:pt-0 last:pb-0">
      <div className="min-w-0">
        <p id={`${id}-label`} className="text-label font-semibold text-foreground">{title}</p>
        <p id={`${id}-desc`} className="max-w-prose text-body text-muted-foreground">{description}</p>
      </div>
      {children}
    </div>
  );
}

export default function Settings() {
  const { theme, setTheme } = useTheme();
  const details = useScoringDetails();
  const toast = useToast();
  const { data: totals } = useQuery({ queryKey: ["overview"], queryFn: api.overview });

  return (
    <div className="max-w-[720px] space-y-6">
      <PageHeader title="Settings" description="Make Orbit Talent work the way you like." />

      <SignInDetailsCard />

      <section aria-labelledby="appearance-h" className="rounded-lg border border-border bg-card p-4 sm:p-5">
        <h2 id="appearance-h" className="mb-4 text-title-md text-foreground">Appearance</h2>
        <div className="divide-y divide-border">
          <Row id="dark" title="Dark theme" description="Easier on the eyes in the evening. Applies straight away.">
            <Switch
              checked={theme === "dark"}
              onCheckedChange={(v) => setTheme(v ? "dark" : "light")}
              aria-labelledby="dark-label"
            />
          </Row>
        </div>
      </section>

      <section aria-labelledby="scoring-h" className="rounded-lg border border-border bg-card p-4 sm:p-5">
        <h2 id="scoring-h" className="mb-4 text-title-md text-foreground">Scoring and usage</h2>
        <div className="divide-y divide-border">
          <Row
            id="details"
            title="Show scoring details"
            description="Shows how each result was produced (scoring stage, model cost and cached results) on profiles, lists and Insights. Useful for whoever manages your plan; most people can leave it off."
          >
            <Switch
              checked={details}
              onCheckedChange={(v) => {
                setScoringDetails(v);
                toast({ tone: "info", message: v ? "Scoring details are now visible." : "Scoring details are hidden." });
              }}
              aria-labelledby="details-label"
            />
          </Row>
        </div>
      </section>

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
