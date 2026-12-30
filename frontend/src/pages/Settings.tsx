import { useQuery } from "@tanstack/react-query";
import { SlidersHorizontal } from "lucide-react";
import { api } from "@/api/client";
import { SettingsPage } from "@/components/settings/settings-page";
import { useSharedSections } from "@/components/settings/shared";
import { useToast } from "@/components/toast";
import { Switch } from "@/components/ui/switch";
import { setScoringDetails, useScoringDetails } from "@/lib/prefs";

const BASE = "/app/settings";
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export default function Settings() {
  const details = useScoringDetails();
  const toast = useToast();
  const { data: totals } = useQuery({ queryKey: ["overview"], queryFn: api.overview });
  const { you, look, data } = useSharedSections(BASE, {
    account: "You, your company and the email you sign in with.",
    data: "One ZIP file with your account details, your company and the roles you set up. It leaves out the CVs you uploaded, because they're other people's data.",
    deletes: (
      <>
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
      </>
    ),
  });

  return (
    <SettingsPage
      base={BASE}
      sections={[
        ...you,
        look,
        {
          id: "scoring",
          title: "Scoring details",
          icon: SlidersHorizontal,
          category: "app",
          about:
            "Shows how each result was produced (scoring stage, model cost and cached results) on profiles, lists and Insights. Useful for whoever manages your plan; most people can leave it off.",
          gist: details ? "Shown" : "Hidden",
          body: (
            <div className="flex items-center gap-3">
              <Switch
                checked={details}
                onCheckedChange={(v) => {
                  setScoringDetails(v);
                  toast({ tone: "info", message: v ? "Scoring details are now visible." : "Scoring details are hidden." });
                }}
                aria-labelledby="details-label"
              />
              <span id="details-label" className="text-label text-foreground">Show scoring details</span>
            </div>
          ),
        },
        ...data,
      ]}
    />
  );
}
