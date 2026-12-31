import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router";
import { LoadingScreen } from "@/components/loading-screen";
import { MarketingLayout } from "@/components/marketing-layout";
import { AppLayout, CoachLayout } from "@/components/app-layout";
import { JobLayout } from "@/components/job-layout";
import { RequireAuth } from "@/components/require-auth";
import Landing from "@/pages/Landing";
import Pricing from "@/pages/Pricing";
import SignIn from "@/pages/SignIn";
import SignUp from "@/pages/SignUp";
import NotFound from "@/pages/NotFound";
import Welcome from "@/pages/Welcome";
import AuthCallback from "@/pages/AuthCallback";

// Everything past the front door loads on demand, so the landing and sign-in pages stay small.
const JobSeekers = lazy(() => import("@/pages/JobSeekers"));
const HiringTeams = lazy(() => import("@/pages/HiringTeams"));
const About = lazy(() => import("@/pages/About"));
const Help = lazy(() => import("@/pages/help/Help"));
const Contact = lazy(() => import("@/pages/help/Contact"));
const Privacy = lazy(() => import("@/pages/privacy/Privacy"));
const Onboarding = lazy(() => import("@/pages/Onboarding"));
const Dashboard = lazy(() => import("@/pages/Dashboard"));
const JobsList = lazy(() => import("@/pages/JobsList"));
const JobSetup = lazy(() => import("@/pages/JobSetup"));
const CandidatesDashboard = lazy(() => import("@/pages/CandidatesDashboard"));
const CandidateDetail = lazy(() => import("@/pages/CandidateDetail"));
const Insights = lazy(() => import("@/pages/Insights"));
const Automation = lazy(() => import("@/pages/Automation"));
const SearchPage = lazy(() => import("@/pages/Search"));
const Compare = lazy(() => import("@/pages/Compare"));
const Settings = lazy(() => import("@/pages/Settings"));
const Start = lazy(() => import("@/pages/coach/Start"));
const WelcomeTour = lazy(() => import("@/pages/coach/WelcomeTour"));
const CoachHome = lazy(() => import("@/pages/coach/Home"));
const MyCVs = lazy(() => import("@/pages/coach/MyCVs"));
const CvMaker = lazy(() => import("@/pages/coach/CvMaker"));
const NewAssessment = lazy(() => import("@/pages/coach/NewAssessment"));
const Assessments = lazy(() => import("@/pages/coach/Assessments"));
const AssessmentResult = lazy(() => import("@/pages/coach/AssessmentResult"));
const TailorEditor = lazy(() => import("@/pages/coach/TailorEditor"));
const CoachProfile = lazy(() => import("@/pages/coach/Profile"));
const PublicProfile = lazy(() => import("@/pages/PublicProfile"));
const ProfileEditor = lazy(() => import("@/pages/coach/ProfileEditor"));
const CoachSettings = lazy(() => import("@/pages/coach/Settings"));
const ForgotPassword = lazy(() => import("@/pages/ForgotPassword"));
const ResetPassword = lazy(() => import("@/pages/ResetPassword"));
const EmailChanged = lazy(() => import("@/pages/EmailChanged"));
const AccountDeleted = lazy(() => import("@/pages/AccountDeleted"));

export default function App() {
  return (
    <Routes>
      {/* Public marketing */}
      <Route element={<MarketingLayout />}>
        <Route path="/" element={<Landing />} />
        <Route path="/job-seekers" element={<JobSeekers />} />
        <Route path="/hiring-teams" element={<HiringTeams />} />
        <Route path="/pricing" element={<Pricing />} />
        <Route path="/about" element={<About />} />
        <Route path="/privacy" element={<Privacy />} />
        <Route path="/help" element={<Help />} />
        <Route path="/contact" element={<Contact />} />
      </Route>

      {/* A job seeker's profile, for anyone with their link */}
      <Route
        path="/p/:slug"
        element={
          <Suspense fallback={<LoadingScreen />}>
            <PublicProfile />
          </Suspense>
        }
      />

      {/* Public auth */}
      <Route path="/signin" element={<SignIn />} />
      <Route path="/signup" element={<SignUp />} />
      <Route path="/auth/callback" element={<AuthCallback />} />
      <Route
        path="/auth/email-change"
        element={
          <Suspense fallback={<LoadingScreen />}>
            <EmailChanged />
          </Suspense>
        }
      />
      <Route
        path="/forgot-password"
        element={
          <Suspense fallback={<LoadingScreen />}>
            <ForgotPassword />
          </Suspense>
        }
      />
      <Route
        path="/reset-password"
        element={
          <Suspense fallback={<LoadingScreen />}>
            <ResetPassword />
          </Suspense>
        }
      />
      <Route
        path="/account-deleted"
        element={
          <Suspense fallback={<LoadingScreen />}>
            <AccountDeleted />
          </Suspense>
        }
      />
      <Route path="/welcome" element={<Welcome />} />

      {/* Job seekers: the CV coach */}
      <Route element={<RequireAuth type="candidate" />}>
        {/* The last step of joining, and the welcome after it: no menu */}
        <Route
          path="/start"
          element={
            <Suspense fallback={<LoadingScreen />}>
              <Start />
            </Suspense>
          }
        />
        <Route
          path="/ready"
          element={
            <Suspense fallback={<LoadingScreen />}>
              <WelcomeTour />
            </Suspense>
          }
        />
        <Route path="/me" element={<CoachLayout />}>
          <Route index element={<CoachHome />} />
          <Route path="cvs" element={<MyCVs />} />
          <Route path="cvs/new" element={<CvMaker />} />
          <Route path="assess" element={<NewAssessment />} />
          <Route path="assessments" element={<Assessments />} />
          <Route path="assessments/:assessmentId" element={<AssessmentResult />} />
          <Route path="tailored/:tailoredId" element={<TailorEditor />} />
          <Route path="profile" element={<CoachProfile />} />
          <Route path="profile/edit/:section?" element={<ProfileEditor />} />
          <Route path="settings/:section?" element={<CoachSettings />} />
          {/* Its name before December 2026. */}
          <Route path="account" element={<Navigate to="/me/settings" replace />} />
        </Route>
      </Route>

      {/* Hiring teams */}
      <Route element={<RequireAuth type="hr" />}>
        {/* Standalone onboarding (own chrome) */}
        <Route
          path="/onboarding"
          element={
            <Suspense fallback={<LoadingScreen />}>
              <Onboarding />
            </Suspense>
          }
        />

        <Route path="/app" element={<AppLayout />}>
          <Route index element={<Dashboard />} />
          <Route path="jobs" element={<JobsList />} />
          <Route path="settings/:section?" element={<Settings />} />
          <Route path="search" element={<SearchPage />} />
          <Route path="compare" element={<Compare />} />

          {/* Candidate profile stands alone (full width, no tab chrome). */}
          <Route path="jobs/:jobId/candidates/:candidateId" element={<CandidateDetail />} />

          {/* Role workspace: 4 tabs (People, Insights, Automation, Role details). */}
          <Route path="jobs/:jobId" element={<JobLayout />}>
            <Route index element={<Navigate to="candidates" replace />} />
            <Route path="candidates" element={<CandidatesDashboard />} />
            <Route path="insights" element={<Insights />} />
            <Route path="automation" element={<Automation />} />
            <Route path="settings" element={<JobSetup />} />

            {/* Old tabs, merged in the redesign: keep links working. */}
            <Route path="overview" element={<Navigate to="../insights" replace />} />
            <Route path="analytics" element={<Navigate to="../insights" replace />} />
            <Route path="skill-gaps" element={<Navigate to="../insights" replace />} />
            <Route path="interviews" element={<Navigate to="../candidates?view=interviewing" replace />} />
            <Route path="rejected" element={<Navigate to="../candidates?view=closed" replace />} />
          </Route>
        </Route>
      </Route>

      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
