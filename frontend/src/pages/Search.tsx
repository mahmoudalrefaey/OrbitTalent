import { useState } from "react";
import { Link } from "react-router";
import { useMutation } from "@tanstack/react-query";
import { Search as SearchIcon, Loader2 } from "lucide-react";
import {
  api,
  CANDIDATE_STAGES,
  type SearchHit,
  type SearchResult,
  type CandidateSearchRequest,
  type CandidateStage,
} from "@/api/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Label } from "@/components/ui/misc";
import { Card, CardContent } from "@/components/ui/card";
import { ScoreBadge, StageBadge, STAGE_LABELS } from "@/components/common";
import { Avatar } from "@/components/avatar";
import { candidateLocation, candidateName } from "@/lib/people";

export default function SearchPage() {
  const [form, setForm] = useState<CandidateSearchRequest>({ query: "" });
  const [results, setResults] = useState<SearchHit[]>([]);
  const [total, setTotal] = useState(0);
  const [mode, setMode] = useState<SearchResult["mode"]>("filters");
  const [searched, setSearched] = useState(false);

  const search = useMutation({
    mutationFn: () => api.searchCandidates(form),
    onSuccess: (r) => {
      setResults(r.results);
      setTotal(r.total);
      setMode(r.mode);
      setSearched(true);
    },
  });

  const set = <K extends keyof CandidateSearchRequest>(
    k: K,
    v: CandidateSearchRequest[K]
  ) => setForm((f) => ({ ...f, [k]: v }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-title-lg text-foreground">People</h1>
        <p className="text-body text-muted-foreground">
          Search everyone who has applied, across all your roles. Describe who you're looking for in your own words.
        </p>
      </div>

      <Card>
        <CardContent className="space-y-4 p-5 sm:p-5">
          <div className="flex gap-2">
            <Input
              placeholder='e.g. "senior backend engineer with Django and AWS"'
              value={form.query ?? ""}
              onChange={(e) => set("query", e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && search.mutate()}
            />
            <Button onClick={() => search.mutate()} disabled={search.isPending}>
              {search.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <SearchIcon className="h-4 w-4" />
              )}
              Search
            </Button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <Label htmlFor="people-country">Country</Label>
              <Input
                id="people-country"
                value={form.country ?? ""}
                onChange={(e) => set("country", e.target.value || null)}
              />
            </div>
            <div>
              <Label htmlFor="people-experience">Years of experience, at least</Label>
              <Input
                id="people-experience"
                type="number"
                min={0}
                inputMode="numeric"
                value={form.min_experience ?? ""}
                onChange={(e) =>
                  set("min_experience", e.target.value ? Number(e.target.value) : null)
                }
              />
            </div>
            <div>
              <Label htmlFor="people-fit">Fit</Label>
              {/* Same bands as the fit badges: strong 80+, good 65+, partial 45+ (0–100). */}
              <Select
                id="people-fit"
                value={form.min_score ?? ""}
                onChange={(e) => set("min_score", e.target.value ? Number(e.target.value) : null)}
                className="w-full"
              >
                <option value="">Any fit</option>
                <option value="80">Strong fit</option>
                <option value="65">Good fit or better</option>
                <option value="45">Partial fit or better</option>
              </Select>
            </div>
            <div>
              <Label htmlFor="people-stage">Stage</Label>
              <Select
                id="people-stage"
                value={form.stage ?? ""}
                onChange={(e) =>
                  set("stage", (e.target.value || null) as CandidateStage | null)
                }
                className="w-full"
              >
                <option value="">Any</option>
                {CANDIDATE_STAGES.map((s) => (
                  <option key={s} value={s}>
                    {STAGE_LABELS[s]}
                  </option>
                ))}
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      {searched && (
        <div className="space-y-2">
          <p className="text-caption text-muted-foreground" aria-live="polite">
            {results.length === 0
              ? "No one matches yet. Try fewer filters or different words."
              : `${total} ${total === 1 ? "person" : "people"} found${total > results.length ? `, showing the first ${results.length}` : ""}`}
          </p>
          {mode === "keyword" && results.length > 0 && (
            <p className="text-caption text-muted-foreground">
              Matched on exact words only. This happens when you search for a person's name, or when
              meaning-based search is busy.
            </p>
          )}
          <ul className="space-y-2">
          {results.map((c) => {
            const name = candidateName(c);
            return (
              <li key={c.id} className="relative flex flex-col gap-3 rounded-lg border border-border bg-card p-4 transition-shadow duration-quick hover:shadow-raised focus-within:shadow-raised sm:flex-row sm:items-center">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <Avatar name={name} size={40} />
                  <div className="min-w-0">
                    <Link
                      to={`/app/jobs/${c.job_id}/candidates/${c.id}`}
                      className="text-title-sm text-foreground after:absolute after:inset-0 after:rounded-lg hover:underline focus-visible:outline-none"
                    >
                      {name}
                    </Link>
                    <p className="truncate text-caption text-muted-foreground">
                      {[candidateLocation(c), c.experience_years != null ? `${c.experience_years} yrs experience` : null].filter(Boolean).join(" · ") || c.filename}
                    </p>
                    {c.snippet && <p className="mt-1 line-clamp-2 text-caption text-muted-foreground">“{c.snippet}”</p>}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <StageBadge stage={c.stage} />
                  <ScoreBadge score={c.overall_score} />
                </div>
              </li>
            );
          })}
          </ul>
        </div>
      )}
    </div>
  );
}
