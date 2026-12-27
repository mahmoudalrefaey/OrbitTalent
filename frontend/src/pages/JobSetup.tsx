import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { motion } from "framer-motion";
import { ArrowRight, CheckCircle2, Sparkles } from "lucide-react";
import { api, EMPTY_CRITERIA, type Criteria, type JobDetail } from "@/api/client";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input, Textarea } from "@/components/ui/input";
import { Label, Skeleton } from "@/components/ui/misc";
import { errorText } from "@/lib/utils";

type Editable = Omit<Criteria, "id" | "job_id">;

const EMPTY: Editable = EMPTY_CRITERIA;

const toText = (a: string[]) => a.join(", ");
const fromText = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);

export default function JobSetup() {
  const { jobId } = useParams();
  const id = Number(jobId);
  const nav = useNavigate();

  const [job, setJob] = useState<JobDetail | null>(null);
  const [jd, setJd] = useState("");
  const [crit, setCrit] = useState<Editable>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");

  useEffect(() => {
    void (async () => {
      try {
        const j = await api.getJob(id);
        setJob(j);
        setJd(j.jd_text);
        if (j.criteria) {
          const { id: _i, job_id: _j, ...rest } = j.criteria;
          void _i;
          void _j;
          setCrit(rest);
        }
      } catch (e) {
        setError(errorText(e));
      }
    })();
  }, [id]);

  async function extract() {
    setError("");
    setInfo("");
    setBusy(true);
    try {
      const { model: _m, ...proposal } = await api.extractCriteria(id, jd);
      void _m;
      // The AI proposes skills and requirements; how they're weighted stays the user's call.
      setCrit((prev) => ({ ...proposal, weights: prev.weights, ranking_weights: prev.ranking_weights }));
      setInfo("We found these in the description. Adjust anything that's off, then confirm.");
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  async function confirm() {
    setError("");
    setInfo("");
    setBusy(true);
    try {
      // The description is its own field on the job; criteria saving doesn't carry it.
      if (job && jd.trim() && jd !== job.jd_text) await api.updateJob(id, { jd_text: jd });
      await api.updateCriteria(id, crit);
      nav(`/app/jobs/${id}/candidates`);
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }

  if (!job) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-48 w-full rounded-lg" />
        <Skeleton className="h-64 w-full rounded-lg" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h2 className="text-title-md text-foreground">What this role needs</h2>
        <p className="max-w-prose text-body text-muted-foreground">
          The description and the skills we look for. Must-haves count most when we work out fit.
        </p>
      </div>

      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25 }}
      >
        <Card>
          <CardHeader>
            <CardTitle>Job description</CardTitle>
            <CardDescription>
              We read the description and suggest what to look for. You can change everything.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Textarea
              aria-label="Job description"
              value={jd}
              onChange={(e) => setJd(e.target.value)}
              className="min-h-[180px]"
              placeholder="Paste the full job description…"
            />
            <div className="flex flex-wrap items-center gap-3">
              <Button onClick={extract} disabled={busy || !jd.trim()}>
                <Sparkles className="h-4 w-4" />
                {busy ? "Reading the description…" : "Suggest skills from the description"}
              </Button>
              <span className="text-sm text-muted-foreground" role="status">
                {busy
                  ? "This can take up to half a minute."
                  : "Fills in the skills below. Nothing is saved until you save."}
              </span>
            </div>
          </CardContent>
        </Card>
      </motion.div>

      {info && (
        <div className="flex items-center gap-2 rounded-lg border border-success/40 bg-success/10 p-3 text-sm text-success">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {info}
        </div>
      )}
      {error && <p className="text-sm text-danger">{error}</p>}

      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, delay: 0.05 }}
      >
        <Card>
          <CardHeader>
            <CardTitle>Skills and requirements</CardTitle>
            <CardDescription>
              Separate skills with commas. Changes apply to CVs you add from now on.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="required">Must-have skills</Label>
              <Input
                id="required"
                value={toText(crit.required_skills)}
                onChange={(e) =>
                  setCrit({ ...crit, required_skills: fromText(e.target.value) })
                }
                placeholder="Python, FastAPI, PostgreSQL"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="preferred">Nice-to-have skills</Label>
              <Input
                id="preferred"
                value={toText(crit.preferred_skills)}
                onChange={(e) =>
                  setCrit({ ...crit, preferred_skills: fromText(e.target.value) })
                }
                placeholder="Docker, AWS, Kubernetes"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="musthaves">Must-have qualifications</Label>
              <Input
                id="musthaves"
                value={toText(crit.must_haves)}
                onChange={(e) =>
                  setCrit({ ...crit, must_haves: fromText(e.target.value) })
                }
                placeholder="Bachelor's degree, work authorization"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="minyears">Minimum years of experience</Label>
              <Input
                id="minyears"
                type="number"
                min={0}
                value={crit.min_years}
                onChange={(e) =>
                  setCrit({ ...crit, min_years: Number(e.target.value) })
                }
                className="w-32"
              />
            </div>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Button onClick={confirm} disabled={busy}>
                {busy ? "Saving…" : job.status === "draft" ? "Save and start adding CVs" : "Save changes"}
                <ArrowRight className="h-4 w-4" />
              </Button>
              {job.status === "draft" && (
                <span className="text-sm text-muted-foreground">
                  Saving opens the role so you can add CVs.
                </span>
              )}
            </div>
          </CardContent>
        </Card>
      </motion.div>
    </div>
  );
}
