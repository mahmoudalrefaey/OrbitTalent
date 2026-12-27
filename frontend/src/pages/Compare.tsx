import { Link, useSearchParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft } from "lucide-react";
import { api, type Candidate } from "@/api/client";
import { Skeleton } from "@/components/ui/misc";
import { Button } from "@/components/ui/button";
import { StageBadge } from "@/components/common";
import { Avatar } from "@/components/avatar";
import { FitBadge, candidateFit, notAssessedText } from "@/components/fit";
import { SkillChip } from "@/components/skills";
import { EmptyState, InlineAlert, PageHeader } from "@/components/feedback";
import { candidateLocation, candidateName } from "@/lib/people";

function Chips({ items, kind }: { items: string[]; kind: "matched" | "missing" }) {
  if (!items.length) return <span className="text-caption text-muted-foreground">None</span>;
  return (
    <ul className="flex flex-wrap gap-1">
      {items.map((s) => (
        <SkillChip key={s} skill={s} kind={kind} />
      ))}
    </ul>
  );
}

const GROUPS: { title: string; rows: { label: string; render: (c: Candidate) => React.ReactNode }[] }[] = [
  {
    title: "Fit",
    rows: [
      { label: "Overall", render: (c) => (
          <FitBadge
            value={c.score_status === "scored" ? candidateFit(c) : null}
            emptyText={notAssessedText(c.score_status)}
          />
        ),
      },
      { label: "Stage", render: (c) => <StageBadge stage={c.stage} /> },
    ],
  },
  {
    title: "Skills",
    rows: [
      { label: "What lines up", render: (c) => <Chips items={c.matched_keywords} kind="matched" /> },
      { label: "Skills to build", render: (c) => <Chips items={c.missing_keywords} kind="missing" /> },
    ],
  },
  {
    title: "Background",
    rows: [
      { label: "Experience", render: (c) => (c.experience_years != null ? `${c.experience_years} years` : "—") },
      { label: "Education", render: (c) => c.education ?? "—" },
      { label: "Location", render: (c) => candidateLocation(c) ?? "—" },
      { label: "Languages", render: (c) => c.languages.join(", ") || "—" },
      { label: "Certifications", render: (c) => c.certifications.join(", ") || "—" },
    ],
  },
];

export default function Compare() {
  const [params] = useSearchParams();
  const ids = (params.get("ids") ?? "")
    .split(",")
    .map((s) => Number(s))
    .filter((n) => n > 0);

  const { data: cands = [], isLoading, isError, refetch } = useQuery({
    queryKey: ["compare", ids],
    queryFn: () => api.compareCandidates(ids),
    enabled: ids.length >= 2,
  });
  const jobId = cands[0]?.job_id;

  return (
    <div className="space-y-6">
      {jobId && (
        <Link to={`/app/jobs/${jobId}/candidates`} className="inline-flex items-center gap-1 text-caption text-muted-foreground hover:text-foreground">
          <ChevronLeft className="h-4 w-4" aria-hidden /> Back to people
        </Link>
      )}
      <PageHeader title="Compare side by side" description="What each person brings, next to one another." />

      {ids.length < 2 ? (
        <EmptyState title="Pick two to four people to compare" action={<Link to="/app/jobs" className="text-label font-semibold text-link hover:underline">Go to your roles</Link>}>
          In a role's People tab, tick the people you'd like to compare, then choose Compare.
        </EmptyState>
      ) : isLoading ? (
        <Skeleton className="h-96 w-full rounded-lg" />
      ) : isError ? (
        <InlineAlert tone="error" title="The comparison didn't load" action={<Button size="sm" variant="secondary" onClick={() => refetch()}>Try again</Button>}>
          Check your connection and try again.
        </InlineAlert>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border bg-card">
          <table className="w-full min-w-[640px] text-body">
            <caption className="sr-only">Comparison of {cands.length} candidates</caption>
            <thead>
              <tr className="border-b border-border">
                <td className="w-40 p-4" />
                {cands.map((c) => {
                  const name = candidateName(c);
                  return (
                    <th key={c.id} scope="col" className="min-w-[200px] p-4 text-left align-top font-normal">
                      <div className="flex items-center gap-3">
                        <Avatar name={name} size={36} />
                        <Link to={`/app/jobs/${c.job_id}/candidates/${c.id}`} className="text-title-sm text-foreground hover:underline">
                          {name}
                        </Link>
                      </div>
                    </th>
                  );
                })}
              </tr>
            </thead>
            {GROUPS.map((g) => (
              <tbody key={g.title}>
                <tr>
                  <th colSpan={cands.length + 1} scope="colgroup" className="bg-secondary px-4 py-2 text-left text-label font-semibold text-foreground">
                    {g.title}
                  </th>
                </tr>
                {g.rows.map((row) => (
                  <tr key={row.label} className="border-b border-border/60 last:border-0">
                    <th scope="row" className="p-4 text-left align-top text-caption font-medium text-muted-foreground">
                      {row.label}
                    </th>
                    {cands.map((c) => (
                      <td key={c.id} className="p-4 align-top text-foreground">
                        {row.render(c)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>
      )}
    </div>
  );
}
