// Typed client for the OrbitTalent API. Sends the Supabase access token as a Bearer token.

import { supabase } from "@/lib/supabase";

export type JobStatus = "draft" | "ready" | "archived";

export type CandidateStage =
  | "new"
  | "ai_screened"
  | "qualified"
  | "shortlisted"
  | "assessment_pending"
  | "assessment_passed"
  | "interview_scheduled"
  | "interview_passed"
  | "final_review"
  | "offer_sent"
  | "hired"
  | "rejected"
  | "withdrawn";

export const CANDIDATE_STAGES: CandidateStage[] = [
  "new", "ai_screened", "qualified", "shortlisted", "assessment_pending",
  "assessment_passed", "interview_scheduled", "interview_passed",
  "final_review", "offer_sent", "hired", "rejected", "withdrawn",
];

// Ordered "happy path" (excludes rejected/withdrawn) — for funnel/board.
export const FUNNEL_STAGES: CandidateStage[] = [
  "new", "ai_screened", "qualified", "shortlisted", "assessment_pending",
  "assessment_passed", "interview_scheduled", "interview_passed",
  "final_review", "offer_sent", "hired",
];

export type RejectionReason =
  | "low_ai_score"
  | "missing_required_skills"
  | "wrong_experience_level"
  | "wrong_location"
  | "country_restriction"
  | "duplicate_application"
  | "recruiter_decision";

export const REJECTION_REASONS: RejectionReason[] = [
  "low_ai_score", "missing_required_skills", "wrong_experience_level",
  "wrong_location", "country_restriction", "duplicate_application",
  "recruiter_decision",
];

export type ScoreStatus =
  | "pending"
  | "processing"
  | "scored"
  | "failed"
  | "filtered_out";

export interface Criteria {
  id: number;
  job_id: number;
  required_skills: string[];
  preferred_skills: string[];
  min_years: number;
  must_haves: string[];
  weights: Record<string, number>;
  // Hiring rules (V2).
  geo_allow: string[];
  geo_block: string[];
  min_degree: string | null;
  preferred_universities: string[];
  min_experience: number | null;
  max_experience: number | null;
  ranking_weights: Record<string, number>;
}

export type EditableCriteria = Omit<Criteria, "id" | "job_id">;

/** Default criteria payload — includes the V2 hiring-rule fields. */
export const EMPTY_CRITERIA: EditableCriteria = {
  required_skills: [],
  preferred_skills: [],
  min_years: 0,
  must_haves: [],
  weights: { required_skills: 0.5, preferred_skills: 0.2, min_years: 0.15, must_haves: 0.15 },
  geo_allow: [],
  geo_block: [],
  min_degree: null,
  preferred_universities: [],
  min_experience: null,
  max_experience: null,
  ranking_weights: {},
};

export interface Job {
  id: number;
  title: string;
  jd_text: string;
  status: JobStatus;
  created_at: string;
  candidate_count: number;
}

export interface JobDetail extends Job {
  criteria: Criteria | null;
}

export interface Candidate {
  id: number;
  job_id: number;
  filename: string;
  ats_score: number | null;
  job_match_pct: number | null;
  overall_score: number | null;
  ats_issues: string[];
  matched_keywords: string[];
  missing_keywords: string[];
  reasoning: string;
  stage: CandidateStage;
  rejection_reason: RejectionReason | null;
  assigned_recruiter_id: number | null;
  score_status: ScoreStatus;
  error: string;
  created_at: string;
  applied_at: string | null;
  // ATS profile (V2).
  country: string | null;
  city: string | null;
  experience_years: number | null;
  education: string | null;
  certifications: string[];
  languages: string[];
  expected_salary: number | null;
  // Cascade telemetry.
  tier_reached: number;
  cache_hit: boolean;
  est_cost_usd: number;
}

export interface CandidateDetail extends Candidate {
  parsed_text: string;
  /** Per requirement: how well the CV covers it, with the CV excerpt that matched. */
  coverage: CoverageRow[];
  /** Deep evaluation (only for strong candidates). */
  evaluation: {
    score: number;
    verdicts: Verdict[];
    strengths: string[];
    concerns: string[];
    reasoning: string;
  } | null;
}

export interface StageEvent {
  id: number;
  from_stage: CandidateStage | null;
  to_stage: CandidateStage;
  reason: string;
  rejection_reason?: RejectionReason | null;
  by_user_id: string | null;
  rule_id?: number | null;
  at: string;
}

export interface SkillGap {
  keyword: string;
  /** A must-have for the role (any role, on the dashboard), not a nice-to-have. */
  required: boolean;
  count: number;
  pct: number;
  example_candidate_ids: number[];
}

export interface FunnelStage {
  stage: string;
  count: number;
  conversion_from_prev: number | null;
}

export interface AutomationRule {
  id: number;
  name: string;
  job_id: number | null;
  trigger_json: Array<Record<string, unknown>>;
  action_json: Record<string, unknown>;
  enabled: boolean;
  priority: number;
}

export interface JobSummary {
  id: number;
  title: string;
  status: JobStatus;
  total_candidates: number;
  hired: number;
  rejected: number;
  avg_overall_score: number | null;
}

export interface Overview {
  total_jobs: number;
  active_jobs: number;
  total_candidates: number;
  total_hired: number;
  total_rejected: number;
  avg_overall_score: number | null;
  top_missing_skills: SkillGap[];
  by_country: Record<string, number>;
  jobs: JobSummary[];
}

export interface CandidateSearchRequest {
  query?: string;
  job_id?: number | null;
  skills?: string[];
  country?: string | null;
  city?: string | null;
  min_experience?: number | null;
  max_experience?: number | null;
  education?: string | null;
  min_score?: number | null;
  max_score?: number | null;
  stage?: CandidateStage | null;
  applied_after?: string | null;
  applied_before?: string | null;
  max_salary?: number | null;
  languages?: string[];
  limit?: number;
  offset?: number;
}

export interface Analytics {
  job_id: number;
  total: number;
  scored: number;
  pending: number;
  filtered_out: number;
  failed: number;
  avg_overall_score: number | null;
  avg_ats_score: number | null;
  avg_job_match_pct: number | null;
  stage_counts: Record<string, number>;
  top_missing_keywords: { keyword: string; count: number }[];
  skill_gaps: SkillGap[];
  funnel: FunnelStage[];
  score_distribution: Record<string, number>;
  by_country: Record<string, number>;
  by_city: Record<string, number>;
  rejection_reasons: Record<string, number>;
  tier_distribution: Record<string, number>;
  cache_hit_rate: number;
  est_total_cost_usd: number;
}

export interface Health {
  status: string;
  environment: string;
  llm_enabled: boolean;
}

export type AccountType = "hr" | "candidate";

/** GET /api/me: who is signed in, and their workspace for hiring accounts. */
export interface Me {
  user_id: string;
  email: string | null;
  account_type: AccountType | null;
  needs_account_type: boolean;
  workspace: { id: number; name: string; role: string } | null;
}

export interface RejectedFile {
  filename: string;
  reason: string;
}

export interface UploadResult {
  created: Candidate[];
  rejected: RejectedFile[];
}

export interface SearchHit extends Candidate {
  relevance: number | null;
  snippet: string | null;
}

export interface SearchResult {
  total: number;
  results: SearchHit[];
  mode: "semantic" | "keyword" | "filters";
}

// ============================================================================ coach

export type ParseStatus = "pending" | "parsed" | "failed";
export type AssessmentStatus = "pending" | "processing" | "done" | "failed";
export type TailorStatus = "pending" | "processing" | "ready" | "failed";
export type EditStatus = "proposed" | "accepted" | "rejected" | "blocked";

export interface CV {
  id: number;
  filename: string;
  label: string | null;
  kind: "pdf" | "docx";
  size_bytes: number;
  parse_status: ParseStatus;
  parse_error: string;
  page_count: number | null;
  derived_from_id: number | null;
  created_at: string;
}

export interface CVDetail extends CV {
  text: string;
}

export interface Assessment {
  id: number;
  cv_document_id: number;
  parent_id: number | null;
  job_title: string;
  status: AssessmentStatus;
  error: string;
  match_pct: number | null;
  fit_score: number | null;
  created_at: string;
  completed_at: string | null;
}

export interface CoverageRow {
  requirement: string;
  kind: "required_skill" | "preferred_skill" | "must_have";
  coverage: number;
  evidence: string;
  section: string;
  stated: boolean;
}

export interface Verdict {
  requirement: string;
  met: "yes" | "partial" | "no";
  evidence: string;
}

export interface Review {
  score: number;
  summary: string;
  verdicts: Verdict[];
  strengths: string[];
  gaps: { requirement: string; severity: "missing" | "weak"; advice: string }[];
  recommendations: {
    priority: "high" | "medium" | "low";
    title: string;
    detail: string;
    requirement: string;
  }[];
}

export interface AssessmentDetail extends Assessment {
  jd_text: string;
  criteria: Partial<EditableCriteria> | null;
  coverage: CoverageRow[];
  keywords: { matched?: string[]; missing?: string[]; required_missing?: string[] };
  quick: { score: number; ats_score: number; ats_issues: string[] } | null;
  review: Review | null;
  parent_fit_score: number | null;
  tailored_id: number | null;
}

export interface TailorEdit {
  id: string;
  span_id: string;
  page: number;
  original: string;
  proposed: string;
  text: string;
  reason: string;
  requirement: string;
  status: EditStatus;
  problems: string[];
  custom: boolean;
}

export interface Tailored {
  id: number;
  assessment_id: number;
  source_document_id: number;
  kind: "pdf" | "docx";
  status: TailorStatus;
  error: string;
  edits: TailorEdit[];
  created_at: string;
}

export interface Preview {
  version: "original" | "tailored";
  pages: { n: number; width: number; height: number }[];
  highlights: { edit_id: string; status: EditStatus; page: number; rects: number[][] }[];
}

export interface CoachUsage {
  assessments_used: number;
  assessments_limit: number;
  tailorings_used: number;
  tailorings_limit: number;
  period: string;
}

// ============================================================================ transport

const API_ORIGIN = (import.meta.env.VITE_API_URL ?? "").replace(/\/+$/, "");
const BASE = `${API_ORIGIN}/api`;

/** Error carrying the HTTP status so callers can react to 401 etc. */
export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
    this.name = "ApiError";
  }
}

async function authHeader(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

/** Called when the API rejects the session (expired or revoked). Set by the auth context. */
let onUnauthorized: () => void = () => {};
export function setUnauthorizedHandler(fn: () => void) {
  onUnauthorized = fn;
}

async function errorFrom(res: Response): Promise<ApiError> {
  // The body may be JSON (FastAPI) or an HTML page from a proxy; never parse blindly.
  let detail =
    res.status >= 500
      ? "OrbitTalent is having trouble right now. Please try again in a moment."
      : `${res.status} ${res.statusText}`.trim();
  if (res.headers.get("content-type")?.includes("application/json")) {
    try {
      const body = await res.json();
      const d = body?.detail;
      if (typeof d === "string") detail = d;
      else if (Array.isArray(d) && d[0]?.msg) detail = String(d[0].msg).replace(/^Value error, /, "");
    } catch {
      /* keep the status text */
    }
  }
  return new ApiError(res.status, detail);
}

async function send(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  for (const [k, v] of Object.entries(await authHeader())) headers.set(k, v);
  if (init.body && !(init.body instanceof FormData) && !headers.has("Content-Type"))
    headers.set("Content-Type", "application/json");
  const res = await fetch(`${BASE}${path}`, { ...init, headers });
  if (!res.ok) {
    if (res.status === 401) onUnauthorized();
    throw await errorFrom(res);
  }
  return res;
}

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await send(path, init);
  return res.status === 204 ? (undefined as T) : ((await res.json()) as T);
}

/** Fetch every page of a list endpoint that reports X-Total-Count. */
async function all<T>(path: string, pageSize = 200, cap = 2000): Promise<T[]> {
  const out: T[] = [];
  const sep = path.includes("?") ? "&" : "?";
  for (let offset = 0; offset < cap; offset += pageSize) {
    const res = await send(`${path}${sep}limit=${pageSize}&offset=${offset}`);
    const page = (await res.json()) as T[];
    out.push(...page);
    const total = Number(res.headers.get("X-Total-Count") ?? out.length);
    if (page.length < pageSize || out.length >= total) break;
  }
  return out;
}

/** Authenticated download (an <a href> can't send the Bearer token). */
async function blob(path: string): Promise<{ blob: Blob; filename: string | null }> {
  const res = await send(path);
  const cd = res.headers.get("Content-Disposition") ?? "";
  const m = /filename="([^"]+)"/.exec(cd);
  return { blob: await res.blob(), filename: m ? m[1] : null };
}

export function saveBlob(b: Blob, filename: string) {
  const url = URL.createObjectURL(b);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const json = (body: unknown) => JSON.stringify(body);

export const api = {
  health: () => req<Health>("/health"),

  // --- Account ---
  me: () => req<Me>("/me"),
  chooseAccountType: (account_type: AccountType) =>
    req<{ account_type: AccountType; refresh_session: boolean }>("/me/account-type", {
      method: "POST",
      body: json({ account_type }),
    }),

  // --- HR: roles ---
  listJobs: () => req<Job[]>("/hr/jobs"),
  createJob: (title: string, jd_text: string) =>
    req<Job>("/hr/jobs", { method: "POST", body: json({ title, jd_text }) }),
  getJob: (id: number) => req<JobDetail>(`/hr/jobs/${id}`),
  updateJob: (id: number, patch: { title?: string; jd_text?: string; status?: JobStatus }) =>
    req<Job>(`/hr/jobs/${id}`, { method: "PATCH", body: json(patch) }),
  deleteJob: (id: number) => req<void>(`/hr/jobs/${id}`, { method: "DELETE" }),
  /** A proposal only: nothing is saved until updateCriteria. */
  extractCriteria: (id: number, jd_text?: string) =>
    req<EditableCriteria & { model: string }>(`/hr/jobs/${id}/extract-criteria`, {
      method: "POST",
      body: json({ jd_text: jd_text ?? null }),
    }),
  updateCriteria: (id: number, c: EditableCriteria) =>
    req<Criteria>(`/hr/jobs/${id}/criteria`, { method: "PUT", body: json(c) }),
  rescoreJob: (id: number) => req<{ queued: number }>(`/hr/jobs/${id}/rescore`, { method: "POST" }),

  // --- HR: candidates ---
  listCandidates: (jobId: number, stage?: CandidateStage) =>
    all<Candidate>(`/hr/jobs/${jobId}/candidates${stage ? `?stage=${stage}` : ""}`),
  getCandidate: (id: number) => req<CandidateDetail>(`/hr/candidates/${id}`),
  deleteCandidate: (id: number) => req<void>(`/hr/candidates/${id}`, { method: "DELETE" }),
  retryCandidate: (id: number) => req<Candidate>(`/hr/candidates/${id}/retry`, { method: "POST" }),
  candidateHistory: (id: number) => req<StageEvent[]>(`/hr/candidates/${id}/history`),
  updateStage: (
    id: number,
    stage: CandidateStage,
    opts?: { reason?: string; rejection_reason?: RejectionReason | null }
  ) => req<Candidate>(`/hr/candidates/${id}/stage`, { method: "PATCH", body: json({ stage, ...opts }) }),
  patchCandidate: (id: number, patch: Partial<Candidate>) =>
    req<Candidate>(`/hr/candidates/${id}`, { method: "PATCH", body: json(patch) }),
  bulkAction: (body: {
    candidate_ids: number[];
    action: "move_stage" | "reject" | "shortlist" | "export";
    stage?: CandidateStage;
    rejection_reason?: RejectionReason;
    reason?: string;
  }) =>
    req<{ action: string; updated?: number; skipped?: number[]; candidates?: Candidate[] }>(
      "/hr/candidates/bulk",
      { method: "POST", body: json(body) }
    ),
  /** Multipart upload; the response lists accepted CVs and rejected files with reasons. */
  uploadCandidates: (jobId: number, files: FileList | File[]) => {
    const form = new FormData();
    Array.from(files).forEach((f) => form.append("files", f));
    return req<UploadResult>(`/hr/jobs/${jobId}/candidates`, { method: "POST", body: form });
  },

  searchCandidates: (body: CandidateSearchRequest) =>
    req<SearchResult>("/hr/candidates/search", { method: "POST", body: json(body) }),
  compareCandidates: (ids: number[]) =>
    req<(Candidate & { coverage: CoverageRow[] })[]>(`/hr/candidates/compare?ids=${ids.join(",")}`),

  analytics: (jobId: number) => req<Analytics>(`/hr/jobs/${jobId}/analytics`),
  overview: () => req<Overview>("/hr/analytics/overview"),
  downloadAnalyticsCsv: async (jobId: number) => {
    const { blob: b, filename } = await blob(`/hr/jobs/${jobId}/analytics/export`);
    saveBlob(b, filename ?? `role-${jobId}.csv`);
  },

  listAutomationRules: (jobId?: number) =>
    req<AutomationRule[]>(`/hr/automation-rules${jobId ? `?job_id=${jobId}` : ""}`),
  createAutomationRule: (body: Omit<AutomationRule, "id">) =>
    req<AutomationRule>("/hr/automation-rules", { method: "POST", body: json(body) }),
  updateAutomationRule: (id: number, body: Omit<AutomationRule, "id">) =>
    req<AutomationRule>(`/hr/automation-rules/${id}`, { method: "PUT", body: json(body) }),
  deleteAutomationRule: (id: number) =>
    req<void>(`/hr/automation-rules/${id}`, { method: "DELETE" }),
  // Apply rules to a job's existing candidates (rules are not removed).
  applyAutomationRules: (job_id: number, rule_ids?: number[]) =>
    req<{ applied: number; matched_candidate_ids: number[] }>("/hr/automation-rules/apply", {
      method: "POST",
      body: json({ job_id, rule_ids: rule_ids ?? null }),
    }),

  // --- Job seeker: CV coach ---
  coachUsage: () => req<CoachUsage>("/me/coach/usage"),
  listCVs: () => req<CV[]>("/me/cvs"),
  getCV: (id: number) => req<CVDetail>(`/me/cvs/${id}`),
  uploadCV: (file: File, label?: string) => {
    const form = new FormData();
    form.append("file", file);
    if (label) form.append("label", label);
    return req<CV>("/me/cvs", { method: "POST", body: form });
  },
  renameCV: (id: number, label: string | null) =>
    req<CV>(`/me/cvs/${id}`, { method: "PATCH", body: json({ label }) }),
  deleteCV: (id: number) => req<void>(`/me/cvs/${id}`, { method: "DELETE" }),
  retryCV: (id: number) => req<CV>(`/me/cvs/${id}/retry`, { method: "POST" }),
  downloadCV: async (cv: CV) => {
    const { blob: b, filename } = await blob(`/me/cvs/${cv.id}/file`);
    saveBlob(b, filename ?? cv.filename);
  },

  listAssessments: (cvId?: number) =>
    req<Assessment[]>(`/me/assessments${cvId ? `?cv_id=${cvId}` : ""}`),
  createAssessment: (body: { cv_id: number; job_title: string; jd_text: string }) =>
    req<Assessment>("/me/assessments", { method: "POST", body: json(body) }),
  getAssessment: (id: number) => req<AssessmentDetail>(`/me/assessments/${id}`),
  deleteAssessment: (id: number) => req<void>(`/me/assessments/${id}`, { method: "DELETE" }),
  retryAssessment: (id: number) => req<Assessment>(`/me/assessments/${id}/retry`, { method: "POST" }),

  startTailoring: (assessmentId: number) =>
    req<Tailored>(`/me/assessments/${assessmentId}/tailor`, { method: "POST" }),
  getTailored: (id: number) => req<Tailored>(`/me/tailored/${id}`),
  decideEdit: (
    id: number,
    editId: string,
    body: { action: "accept" | "reject" | "edit" | "reset"; text?: string }
  ) => req<Tailored>(`/me/tailored/${id}/edits/${editId}`, { method: "PATCH", body: json(body) }),
  preview: (id: number, version: "original" | "tailored") =>
    req<Preview>(`/me/tailored/${id}/preview?version=${version}`),
  /** A page image as an object URL (revoke it when done). */
  previewPage: async (id: number, n: number, version: "original" | "tailored") => {
    const { blob: b } = await blob(`/me/tailored/${id}/preview/${n}.png?version=${version}`);
    return URL.createObjectURL(b);
  },
  exportTailored: async (id: number, format: "pdf" | "docx") => {
    const { blob: b, filename } = await blob(`/me/tailored/${id}/export?format=${format}`);
    saveBlob(b, filename ?? `cv-tailored.${format}`);
  },
  reassess: (id: number) => req<Assessment>(`/me/tailored/${id}/reassess`, { method: "POST" }),
  deleteAccount: () => req<void>("/me/account", { method: "DELETE" }),
};
