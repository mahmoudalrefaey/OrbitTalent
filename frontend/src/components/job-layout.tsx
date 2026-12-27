import { Link, NavLink, useParams } from "react-router-dom";
import { PageOutlet } from "@/components/page-outlet";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft } from "lucide-react";
import { api, type JobStatus } from "@/api/client";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/misc";
import { cn } from "@/lib/utils";

/** Four tabs instead of eight (REDESIGN_BLUEPRINT §3.1). */
const TABS = [
  { to: "candidates", label: "People" },
  { to: "insights", label: "Insights" },
  { to: "automation", label: "Automation" },
  { to: "settings", label: "Role details" },
];

export const JOB_STATUS: Record<JobStatus, { label: string; variant: "success" | "secondary" | "outline" }> = {
  ready: { label: "Open", variant: "success" },
  draft: { label: "Draft", variant: "secondary" },
  archived: { label: "Closed", variant: "outline" },
};

/** Role workspace shell (nested under /app/jobs/:id). */
export function JobLayout() {
  const { jobId } = useParams();
  const id = Number(jobId);
  const { data: job, isLoading } = useQuery({
    queryKey: ["job", id],
    queryFn: () => api.getJob(id),
    enabled: !Number.isNaN(id),
  });

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Link
          to="/app/jobs"
          className="inline-flex items-center gap-1 text-caption text-muted-foreground hover:text-foreground"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden /> All roles
        </Link>
        {isLoading || !job ? (
          <Skeleton className="h-9 w-72" />
        ) : (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h1 className="text-title-lg text-foreground">{job.title}</h1>
            <Badge variant={JOB_STATUS[job.status].variant}>{JOB_STATUS[job.status].label}</Badge>
            <span className="text-caption text-muted-foreground">
              {job.candidate_count} {job.candidate_count === 1 ? "person" : "people"}
            </span>
          </div>
        )}
      </div>

      {/* Tabs: horizontally scrollable with snap on small screens. */}
      <nav aria-label="Role sections" className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <ul className="flex snap-x gap-1 border-b border-border">
          {TABS.map((t) => (
            <li key={t.to} className="snap-start">
              <NavLink
                to={`/app/jobs/${id}/${t.to}`}
                className={({ isActive }) =>
                  cn(
                    "-mb-px flex h-11 shrink-0 items-center border-b-2 px-3 text-label transition-colors duration-quick",
                    isActive
                      ? "border-primary font-semibold text-foreground"
                      : "border-transparent text-muted-foreground hover:text-foreground"
                  )
                }
              >
                {t.label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>

      <PageOutlet />
    </div>
  );
}
