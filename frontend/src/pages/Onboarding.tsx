import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Sparkles,
  UploadCloud,
  PartyPopper,
  Loader2,
  FileText,
} from "lucide-react";
import { InlineAlert } from "@/components/feedback";
import { api, EMPTY_CRITERIA, type Criteria } from "@/api/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input, Textarea } from "@/components/ui/input";
import { Label, Progress } from "@/components/ui/misc";
import { ThemeToggle } from "@/components/theme-toggle";
import { Logo } from "@/components/logo";
import { cn, errorText } from "@/lib/utils";

type Editable = Omit<Criteria, "id" | "job_id">;

const EMPTY: Editable = EMPTY_CRITERIA;

const toText = (a: string[]) => a.join(", ");
const fromText = (s: string) =>
  s
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);

const STEPS = ["The role", "What to look for", "Add CVs", "Done"];

export default function Onboarding() {
  const nav = useNavigate();
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // Step 1
  const [title, setTitle] = useState("");
  const [jd, setJd] = useState("");
  const [jobId, setJobId] = useState<number | null>(null);

  // Step 2
  const [crit, setCrit] = useState<Editable>(EMPTY);
  const [llmEnabled, setLlmEnabled] = useState<boolean | null>(null);

  // Step 3
  const [uploaded, setUploaded] = useState<string[]>([]);

  useEffect(() => {
    void (async () => {
      try {
        const h = await api.health();
        setLlmEnabled(h.llm_enabled);
      } catch {
        setLlmEnabled(false);
      }
    })();
  }, []);

  async function handleCreateJob() {
    setError("");
    setBusy(true);
    try {
      const job = await api.createJob(title.trim(), jd);
      setJobId(job.id);
      setStep(1);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  async function handleExtract() {
    if (jobId == null) return;
    setError("");
    setBusy(true);
    try {
      const { model: _m, ...proposal } = await api.extractCriteria(jobId, jd);
      setCrit(proposal);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmCriteria() {
    if (jobId == null) return;
    setError("");
    setBusy(true);
    try {
      await api.updateCriteria(jobId, crit);
      setStep(2);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  async function handleUpload(files: FileList | null) {
    if (jobId == null || !files || files.length === 0) return;
    setError("");
    setBusy(true);
    try {
      const { created, rejected } = await api.uploadCandidates(jobId, files);
      setUploaded(created.map((c) => c.filename));
      if (rejected.length > 0)
        setError(rejected.map((r) => `${r.filename}: ${r.reason}`).join(" "));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  const progress = ((step + 1) / STEPS.length) * 100;

  return (
    <div className="flex min-h-screen flex-col bg-background">
      {/* Minimal chrome */}
      <header className="border-b border-border">
        <div className="container flex h-16 items-center justify-between">
          <Link to="/app" className="flex items-center">
            <Logo variant="full" height={28} />
          </Link>
          <ThemeToggle />
        </div>
      </header>

      <main className="container flex flex-1 flex-col items-center py-12">
        <div className="w-full max-w-2xl">
          {/* Step indicator */}
          <div className="mb-8">
            <div className="mb-3 flex items-center justify-between">
              {STEPS.map((label, i) => (
                <div key={label} className="flex items-center gap-2">
                  <div
                    className={cn(
                      "flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold transition-colors",
                      i < step
                        ? "bg-primary text-primary-foreground"
                        : i === step
                        ? "bg-primary text-primary-foreground ring-4 ring-primary/20"
                        : "bg-muted text-muted-foreground"
                    )}
                  >
                    {i < step ? <Check className="h-3.5 w-3.5" /> : i + 1}
                  </div>
                  <span
                    className={cn(
                      "hidden text-sm font-medium sm:inline",
                      i === step ? "text-foreground" : "text-muted-foreground"
                    )}
                  >
                    {label}
                  </span>
                </div>
              ))}
            </div>
            <Progress value={progress} tone="primary" />
          </div>

          {error && (
            <InlineAlert tone="error" title="That didn't work" className="mb-6">
              {error}
            </InlineAlert>
          )}

          <AnimatePresence mode="wait">
            {/* Step 1 — Create job */}
            {step === 0 && (
              <motion.div
                key="step1"
                initial={{ opacity: 0, x: 30 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -30 }}
                transition={{ duration: 0.3 }}
              >
                <Card>
                  <CardContent className="space-y-5 p-6 sm:p-6">
                    <div>
                      <h2 className="text-title-md text-foreground">Tell us about the role</h2>
                      <p className="mt-1 text-sm text-muted-foreground">
                        Give the role a title. If you paste the job description
                        too, we'll suggest the skills to look for.
                      </p>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="title">Job title</Label>
                      <Input
                        id="title"
                        placeholder="Senior Frontend Engineer"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        // First field of a single-purpose setup step.
                        // eslint-disable-next-line jsx-a11y/no-autofocus
                        autoFocus
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="jd">
                        Job description <span className="font-normal text-muted-foreground">(optional)</span>
                      </Label>
                      <Textarea
                        id="jd"
                        placeholder="Paste the whole description, including requirements and responsibilities."
                        value={jd}
                        onChange={(e) => setJd(e.target.value)}
                        className="min-h-[160px]"
                      />
                    </div>
                    <div className="flex justify-end">
                      <Button
                        onClick={handleCreateJob}
                        disabled={busy || !title.trim()}
                        loading={busy}
                      >
                        Next
                        <ArrowRight className="h-4 w-4" />
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              </motion.div>
            )}

            {/* Step 2 — Extract criteria */}
            {step === 1 && (
              <motion.div
                key="step2"
                initial={{ opacity: 0, x: 30 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -30 }}
                transition={{ duration: 0.3 }}
              >
                <Card>
                  <CardContent className="space-y-5 p-6 sm:p-6">
                    <div>
                      <h2 className="text-title-md text-foreground">What to look for</h2>
                      <p className="mt-1 text-sm text-muted-foreground">
                        We can read your job description and suggest the skills
                        to look for. You can change everything.
                      </p>
                    </div>

                    {llmEnabled === false && (
                      <div className="rounded-md border border-warning/40 bg-warning/10 p-3 text-sm text-warning">
                        Automatic suggestions are switched off for this workspace. You can add the criteria yourself below.
                      </div>
                    )}

                    {llmEnabled !== false && (
                      <Button
                        variant="secondary"
                        onClick={handleExtract}
                        disabled={busy || !jd.trim()}
                      >
                        {busy ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Sparkles className="h-4 w-4" />
                        )}
                        {busy ? "Reading the description…" : "Suggest skills from the description"}
                      </Button>
                    )}
                    {busy && (
                      <p className="text-caption text-muted-foreground" role="status">
                        This can take up to half a minute.
                      </p>
                    )}
                    {llmEnabled !== false && !jd.trim() && (
                      <p className="text-caption text-muted-foreground">
                        There's no job description, so add the skills yourself below.
                      </p>
                    )}

                    <div className="space-y-4">
                      <div className="space-y-2">
                        <Label htmlFor="crit-required">Must-have skills</Label>
                        <Input
                          id="crit-required"
                          value={toText(crit.required_skills)}
                          onChange={(e) =>
                            setCrit({
                              ...crit,
                              required_skills: fromText(e.target.value),
                            })
                          }
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="crit-preferred">Nice-to-have skills</Label>
                        <Input
                          id="crit-preferred"
                          value={toText(crit.preferred_skills)}
                          onChange={(e) =>
                            setCrit({
                              ...crit,
                              preferred_skills: fromText(e.target.value),
                            })
                          }
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="crit-musthaves">Must-have qualifications</Label>
                        <Input
                          id="crit-musthaves"
                          value={toText(crit.must_haves)}
                          onChange={(e) =>
                            setCrit({
                              ...crit,
                              must_haves: fromText(e.target.value),
                            })
                          }
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="crit-years">Minimum years of experience</Label>
                        <Input
                          id="crit-years"
                          type="number"
                          min={0}
                          value={crit.min_years}
                          onChange={(e) =>
                            setCrit({
                              ...crit,
                              min_years: Number(e.target.value),
                            })
                          }
                          className="w-32"
                        />
                      </div>
                    </div>

                    <div className="flex justify-between">
                      <Button variant="ghost" onClick={() => setStep(0)}>
                        <ArrowLeft className="h-4 w-4" />
                        Back
                      </Button>
                      <Button onClick={handleConfirmCriteria} disabled={busy}>
                        Save and continue
                        <ArrowRight className="h-4 w-4" />
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              </motion.div>
            )}

            {/* Step 3 — Upload CVs */}
            {step === 2 && (
              <motion.div
                key="step3"
                initial={{ opacity: 0, x: 30 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -30 }}
                transition={{ duration: 0.3 }}
              >
                <Card>
                  <CardContent className="space-y-5 p-6 sm:p-6">
                    <div>
                      <h2 className="text-title-md text-foreground">Add CVs</h2>
                      <p className="mt-1 text-sm text-muted-foreground">
                        Add the CVs you've received. We'll read each one and
                        show you how it lines up with the role.
                      </p>
                    </div>

                    <label
                      htmlFor="cv-upload"
                      className={cn(
                        "flex cursor-pointer flex-col items-center justify-center gap-3 rounded-lg border-2 border-dashed border-border bg-muted/30 px-6 py-12 text-center transition-colors hover:border-primary/50 hover:bg-primary/5",
                        busy && "pointer-events-none opacity-60"
                      )}
                    >
                      {busy ? (
                        <Loader2 className="h-8 w-8 animate-spin text-primary" />
                      ) : (
                        <UploadCloud className="h-8 w-8 text-muted-foreground" />
                      )}
                      <div>
                        <p className="text-sm font-medium">
                          Click to upload, or drag &amp; drop
                        </p>
                        <p className="text-xs text-muted-foreground">
                          PDF or Word (.docx) · up to 5 MB each · 10 at a time
                        </p>
                      </div>
                      <Input
                        id="cv-upload"
                        type="file"
                        multiple
                        accept=".pdf,.docx"
                        className="hidden"
                        onChange={(e) => void handleUpload(e.target.files)}
                      />
                    </label>

                    {uploaded.length > 0 && (
                      <div className="space-y-2">
                        <p className="text-sm font-medium text-success">
                          {uploaded.length === 1 ? "1 CV added" : `${uploaded.length} CVs added`}
                        </p>
                        <ul className="space-y-1">
                          {uploaded.map((name) => (
                            <li
                              key={name}
                              className="flex items-center gap-2 text-sm text-muted-foreground"
                            >
                              <FileText className="h-4 w-4 shrink-0" />
                              <span className="truncate">{name}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    <div className="flex justify-between">
                      <Button variant="ghost" onClick={() => setStep(1)}>
                        <ArrowLeft className="h-4 w-4" />
                        Back
                      </Button>
                      <Button
                        onClick={() => setStep(3)}
                        disabled={uploaded.length === 0}
                      >
                        Finish
                        <ArrowRight className="h-4 w-4" />
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              </motion.div>
            )}

            {/* Step 4 — Done */}
            {step === 3 && (
              <motion.div
                key="step4"
                initial={{ opacity: 0, x: 30 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -30 }}
                transition={{ duration: 0.3 }}
              >
                <Card>
                  <CardContent className="flex flex-col items-center gap-5 p-10 text-center sm:p-10">
                    <motion.div
                      initial={{ scale: 0, rotate: -30 }}
                      animate={{ scale: 1, rotate: 0 }}
                      transition={{
                        type: "spring",
                        stiffness: 200,
                        damping: 12,
                      }}
                      className="flex h-16 w-16 items-center justify-center rounded-full bg-success/15 text-success"
                    >
                      <PartyPopper className="h-8 w-8" />
                    </motion.div>
                    <div>
                      <h2 className="text-title-lg text-foreground">You're all set</h2>
                      <p className="mt-2 text-muted-foreground">
                        We're reading the CVs now. The people who fit best will
                        appear at the top of the list as each one is done.
                      </p>
                    </div>
                    {jobId != null && (
                      <Button onClick={() => nav(`/app/jobs/${jobId}/candidates`)}>
                        See the people
                        <ArrowRight className="h-4 w-4" />
                      </Button>
                    )}
                    <Link
                      to="/app"
                      className="text-sm text-muted-foreground underline-offset-4 hover:underline"
                    >
                      Go to Today
                    </Link>
                  </CardContent>
                </Card>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </main>
    </div>
  );
}
