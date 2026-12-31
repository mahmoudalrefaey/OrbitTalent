// Typed client for the Orbit Talent API. Sends the Supabase access token as a Bearer token.

import { PRIVACY_VERSION, type AccountChoice } from "@/lib/privacy";
import { supabase } from "@/lib/supabase";
import type { components } from "./schema";

// API types come from the backend's OpenAPI contract (backend/openapi.json), generated into
// ./schema.d.ts by `npm run gen:api`. Don't hand-write response shapes here (audit ARCH-07).
type Schemas = components["schemas"];

export type Job = Schemas["JobOut"];
export type JobDetail = Schemas["JobDetailOut"];
export type JobStatus = Job["status"];
export type Criteria = Schemas["CriteriaOut"];
export type EditableCriteria = Omit<Criteria, "id" | "job_id">;

export type Candidate = Schemas["CandidateOut"];
export type CandidateDetail = Schemas["CandidateDetailOut"];
export type CandidateStage = Candidate["stage"];
export type RejectionReason = NonNullable<Candidate["rejection_reason"]>;
export type ScoreStatus = Candidate["score_status"];
export type CoverageRow = Schemas["RequirementCoverage"];
export type Verdict = Schemas["VerdictOut"];
export type StageEvent = Schemas["StageEventOut"];
export type RejectedFile = Schemas["RejectedFile"];
export type UploadResult = Schemas["UploadResult"];

export type AutomationRule = Schemas["RuleOut"];
export type SkillGap = Schemas["SkillGap"];
export type FunnelStage = Schemas["FunnelStage"];
export type JobSummary = Schemas["JobSummary"];
export type Overview = Schemas["Overview"];
export type Analytics = Schemas["Analytics"];
/** Request bodies: fields with server-side defaults may be left out. */
export type CandidateSearchRequest = Partial<Schemas["SearchRequest"]>;
export type SearchHit = Schemas["SearchHit"];
export type SearchResult = Schemas["SearchResult"];

export type Health = Schemas["HealthOut"];
export type Me = Schemas["MeOut"];
export type AccountType = NonNullable<Me["account_type"]>;
/** Step 2 of joining: only the answers of one part, and `finish` with the last. */
export type AboutYou = Partial<Omit<Schemas["AboutYouIn"], "cv_consent">>;
export type Guide = Schemas["GuideOut"];

export type CV = Schemas["CVOut"];
export type CVDetail = Schemas["CVDetailOut"];
export type ParseStatus = CV["parse_status"];
/** What someone chose for a CV made from their profile. */
export type CvChoices = Required<Schemas["Choices"]>;
export type CvMaker = Schemas["MakerOut"];
export type CvPreview = Schemas["CVPreviewOut"];
/** What AI made of the words in the profile, part by part, and what the person chose. */
export type Wording = Schemas["WordingOut"];
export type WordingPart = Schemas["WordingPart"];
export type Assessment = Schemas["AssessmentOut"];
export type AssessmentDetail = Schemas["AssessmentDetailOut"];
export type AssessmentStatus = Assessment["status"];
export type Review = Schemas["ReviewOut"];
export type TailorEdit = Schemas["EditOut"];
export type Tailored = Schemas["TailoredOut"];
export type TailorStatus = Tailored["status"];
export type EditStatus = TailorEdit["status"];
export type Preview = Schemas["PreviewOut"];
export type CoachUsage = Schemas["UsageOut"];
export type CandidateProfile = Schemas["CandidateProfileOut"];
export type ProfileFacts = Omit<CandidateProfile, "wishes" | "personal" | "achievements" | "photo" | "sharing" | "fill">;
export type Suggested = Schemas["Suggested"];
export type Shown = CandidateProfile["sharing"]["show"][number];
export type PublicProfile = Schemas["PublicProfileOut"];
export type Device = Schemas["DeviceOut"];
export type ContactMessage = Schemas["ContactIn"];

// Display orders. `satisfies` keeps them in step with the generated unions.
export const CANDIDATE_STAGES = [
  "new", "ai_screened", "qualified", "shortlisted", "assessment_pending",
  "assessment_passed", "interview_scheduled", "interview_passed",
  "final_review", "offer_sent", "hired", "rejected", "withdrawn",
] as const satisfies readonly CandidateStage[];

// Ordered "happy path" (excludes rejected/withdrawn): for the funnel and board.
export const FUNNEL_STAGES: CandidateStage[] = [
  "new", "ai_screened", "qualified", "shortlisted", "assessment_pending",
  "assessment_passed", "interview_scheduled", "interview_passed",
  "final_review", "offer_sent", "hired",
];

export const REJECTION_REASONS = [
  "low_ai_score", "missing_required_skills", "wrong_experience_level",
  "wrong_location", "country_restriction", "duplicate_application",
  "recruiter_decision",
] as const satisfies readonly RejectionReason[];

/** Default criteria for a new role. */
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

/** Called when the API says this person deleted their account and can't join again yet (410). */
let onDeleted: (rejoinFrom: string | null) => void = () => {};
export function setDeletedHandler(fn: (rejoinFrom: string | null) => void) {
  onDeleted = fn;
}
const REJOIN_HEADER = "X-Rejoin-From";

async function errorFrom(res: Response): Promise<ApiError> {
  // The body may be JSON (FastAPI) or an HTML page from a proxy; never parse blindly.
  let detail =
    res.status >= 500
      ? "Orbit Talent is having trouble right now. Please try again in a moment."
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
  if (!headers.has("Authorization"))
    for (const [k, v] of Object.entries(await authHeader())) headers.set(k, v);
  if (init.body && !(init.body instanceof FormData) && !headers.has("Content-Type"))
    headers.set("Content-Type", "application/json");
  const res = await fetch(`${BASE}${path}`, { ...init, headers });
  if (!res.ok) {
    if (res.status === 401) onUnauthorized();
    if (res.status === 410) onDeleted(res.headers.get(REJOIN_HEADER));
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
async function blob(path: string, init?: RequestInit): Promise<{ blob: Blob; filename: string | null }> {
  const res = await send(path, init);
  const cd = res.headers.get("Content-Disposition") ?? "";
  // The encoded name comes first: it's the only one that can hold Arabic.
  const encoded = /filename\*=UTF-8''([^;]+)/.exec(cd)?.[1];
  const plain = /filename="([^"]+)"/.exec(cd)?.[1];
  return { blob: await res.blob(), filename: encoded ? decodeURIComponent(encoded) : (plain ?? null) };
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
  updateMe: (patch: { name?: string; job_title?: string; welcomed?: true; guide_hidden?: boolean }) =>
    req<Me>("/me", { method: "PATCH", body: json(patch) }),
  /** Continuing is the agreement to the notice shown with the questions. */
  saveAboutYou: (answers: AboutYou) =>
    req<Me>("/me/about-you", { method: "PUT", body: json({ ...answers, cv_consent: PRIVACY_VERSION }) }),
  guide: () => req<Guide>("/me/guide"),
  devices: () => req<Device[]>("/me/devices"),
  signOutDevice: (id: string) => req<void>(`/me/devices/${id}`, { method: "DELETE" }),
  /** Signed in, the message says which account it came from. */
  contact: (message: ContactMessage, signedIn: boolean) =>
    req<void>(signedIn ? "/me/contact" : "/contact", { method: "POST", body: json(message) }),
  renameCompany: (name: string) =>
    req<NonNullable<Me["workspace"]>>("/hr/workspace", { method: "PATCH", body: json({ name }) }),
  myProfile: () => req<CandidateProfile>("/me/profile"),
  /** The photo itself. `CandidateProfile.photo` changes whenever this does. */
  profilePhoto: async () => (await blob("/me/profile/photo")).blob,
  saveProfilePhoto: (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return req<CandidateProfile>("/me/profile/photo", { method: "PUT", body: form });
  },
  removeProfilePhoto: () => req<CandidateProfile>("/me/profile/photo", { method: "DELETE" }),
  /** Each section sent replaces what was saved; the others stay as they are. */
  saveProfile: (sections: Partial<Omit<CandidateProfile, "fill" | "photo" | "sharing">>) =>
    req<CandidateProfile>("/me/profile", { method: "PATCH", body: json(sections) }),
  /** `agreed` only when the person pressed "Make it public". Without it the server refuses to make
   *  a private profile public, so another open tab can't do it by accident. */
  shareProfile: ({ on, show, agreed }: { on: boolean; show?: Shown[]; agreed?: true }) =>
    req<CandidateProfile>("/me/profile/sharing", {
      method: "PUT",
      body: json({ on, ...(show && { show }), ...(agreed && { consent: PRIVACY_VERSION }) }),
    }),
  publicProfile: (slug: string) => req<PublicProfile>(`/public/profiles/${encodeURIComponent(slug)}`),
  publicPhoto: async (slug: string) => (await blob(`/public/profiles/${encodeURIComponent(slug)}/photo`)).blob,
  clearProfile: () => req<void>("/me/profile", { method: "DELETE" }),
  /** Pressing the button is the agreement to the notice next to it. */
  fillProfile: (cvId: number) =>
    req<CandidateProfile>("/me/profile/fill", {
      method: "POST",
      body: json({ cv_id: cvId, cv_consent: PRIVACY_VERSION }),
    }),
  acceptProfileFill: (chosen: object) =>
    req<CandidateProfile>("/me/profile/fill/accept", { method: "POST", body: json(chosen) }),
  discardProfileFill: () => req<void>("/me/profile/fill", { method: "DELETE" }),
  /** A ZIP with everything Orbit Talent keeps about the signed-in person. */
  downloadMyData: async () => {
    const { blob: b } = await blob("/me/export");
    saveBlob(b, "orbit-talent-data.zip");
  },
  /** Fails with the reason when their email can't be changed to this one. */
  checkNewEmail: (email: string) =>
    req<void>("/me/email-check", { method: "POST", body: json({ email }) }),
  chooseAccountType: (choice: AccountChoice) =>
    req<{ account_type: AccountType; refresh_session: boolean }>("/me/account-type", {
      method: "POST",
      body: json(choice),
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

  cvMaker: (from?: number) => req<CvMaker>(`/me/cv-maker${from ? `?cv_id=${from}` : ""}`),
  previewMadeCV: (choices: CvChoices, signal?: AbortSignal) =>
    req<CvPreview>("/me/cv-maker/preview", { method: "POST", body: json(choices), signal }),
  downloadMadeCV: async (choices: CvChoices, name: string) => {
    const { blob: b, filename } = await blob("/me/cv-maker/file", { method: "POST", body: json(choices) });
    saveBlob(b, filename ?? `${name} - CV.pdf`);
  },
  saveMadeCV: (choices: CvChoices) => req<CV>("/me/cvs/made", { method: "POST", body: json(choices) }),
  wording: () => req<Wording>("/me/cv-maker/wording"),
  improveWording: () =>
    req<Wording>("/me/cv-maker/wording", { method: "POST", body: json({ cv_consent: PRIVACY_VERSION }) }),
  /** `text`: their own change to the improved words; empty goes back to the AI's version. */
  chooseWords: (body: { id: string; own: boolean; text: string }) =>
    req<Wording>("/me/cv-maker/wording", { method: "PATCH", body: json(body) }),
  letAiSeeWebsite: (agreed: boolean) => req<Wording>("/me/cv-maker/websites", { method: "PUT", body: json({ agreed }) }),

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
  /** Needs the access token that a code from the person's email gave (see lib/email-code).
   * Returns when they can join again. */
  deleteAccount: async (token: string) => {
    const res = await send("/me/account", { method: "DELETE", headers: { Authorization: `Bearer ${token}` } });
    return res.headers.get(REJOIN_HEADER);
  },
};
