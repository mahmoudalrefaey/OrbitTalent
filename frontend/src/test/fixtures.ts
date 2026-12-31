// Test data shaped by the generated API contract (src/api/schema.d.ts), shared by the
// Vitest unit tests and the Playwright end-to-end tests. Type-only imports keep this
// file free of app code, so Playwright can load it without the Vite alias.
import type { Analytics, Candidate, Job, Me } from "../api/client";

export function makeCandidate(over: Partial<Candidate> = {}): Candidate {
  return {
    id: 1,
    job_id: 6,
    filename: "amira_haddad_cv.pdf",
    stage: "new",
    rejection_reason: null,
    score_status: "scored",
    error: "",
    created_at: "2026-12-26T21:52:00Z",
    applied_at: null,
    ats_score: 80,
    job_match_pct: 86,
    overall_score: 86,
    ats_issues: [],
    matched_keywords: ["React", "TypeScript", "Accessibility"],
    missing_keywords: ["Kubernetes"],
    reasoning: "Strong frontend background.",
    assigned_recruiter_id: null,
    country: "Egypt",
    city: "Cairo",
    experience_years: 6,
    education: null,
    certifications: [],
    languages: [],
    expected_salary: null,
    tier_reached: 2,
    cache_hit: false,
    est_cost_usd: 0,
    waiting: null,
    ...over,
  };
}

/** Four people spanning every fit band, as on the People tab. */
export const PEOPLE: Candidate[] = [
  makeCandidate({ id: 1, filename: "amira_haddad_cv.pdf", overall_score: 86, stage: "new" }),
  makeCandidate({
    id: 2,
    filename: "priya_nair_CV_final.pdf",
    overall_score: 74,
    stage: "interview_scheduled",
    city: "Bangalore",
    country: "India",
    experience_years: 8,
    matched_keywords: ["React", "TypeScript", "Design systems", "Testing"],
  }),
  makeCandidate({
    id: 3,
    filename: "jonas-berg-resume.pdf",
    overall_score: 52,
    stage: "new",
    city: "Berlin",
    country: "Germany",
    experience_years: 3,
    matched_keywords: ["React", "Accessibility"],
  }),
  makeCandidate({
    id: 4,
    filename: "lucas_moreau.pdf",
    overall_score: 21,
    stage: "rejected",
    rejection_reason: "recruiter_decision",
    city: "Lyon",
    country: "France",
    experience_years: 5,
    matched_keywords: [],
  }),
];

export function makeJob(over: Partial<Job> = {}): Job {
  return {
    id: 6,
    title: "Senior Frontend Engineer",
    jd_text: "We are hiring a senior frontend engineer.",
    status: "ready",
    created_at: "2026-12-26T21:00:00Z",
    updated_at: "2026-12-26T21:00:00Z",
    candidate_count: PEOPLE.length,
    ...over,
  };
}

export function makeMe(over: Partial<Me> = {}): Me {
  return {
    user_id: "00000000-0000-4000-8000-000000000001",
    email: "sara@example.com",
    name: "Sara Test",
    job_title: "",
    account_type: "hr",
    needs_account_type: false,
    needs_password: false,
    needs_about_you: false,
    welcomed: true,
    guide_hidden: false,
    workspace: { id: 1, name: "Sara's workspace", role: "admin" },
    ...over,
  };
}

export function makeAnalytics(over: Partial<Analytics> = {}): Analytics {
  return {
    job_id: 6,
    total: 4,
    scored: 4,
    pending: 0,
    filtered_out: 0,
    failed: 0,
    avg_overall_score: 58,
    avg_ats_score: 80,
    avg_job_match_pct: 58,
    stage_counts: { new: 2, interview_scheduled: 1, rejected: 1 },
    top_missing_keywords: [],
    skill_gaps: [
      { keyword: "Kubernetes", required: true, count: 3, pct: 75, example_candidate_ids: [1, 2, 3] },
      { keyword: "GraphQL", required: false, count: 2, pct: 50, example_candidate_ids: [3, 4] },
    ],
    funnel: [
      { stage: "new", count: 4, conversion_from_prev: null },
      { stage: "ai_screened", count: 0, conversion_from_prev: 0 },
      { stage: "qualified", count: 0, conversion_from_prev: null },
      { stage: "shortlisted", count: 0, conversion_from_prev: null },
      { stage: "interview_scheduled", count: 1, conversion_from_prev: null },
    ],
    score_distribution: {},
    by_country: {},
    by_city: {},
    rejection_reasons: {},
    tier_distribution: {},
    cache_hit_rate: 0,
    est_total_cost_usd: 0,
    ...over,
  };
}
