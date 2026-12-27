import { Navigate, Route, Routes } from "react-router-dom";
import { MarketingLayout } from "@/components/marketing-layout";
import { AppLayout } from "@/components/app-layout";
import { JobLayout } from "@/components/job-layout";
import { RequireAuth } from "@/components/require-auth";
import Landing from "@/pages/Landing";
import Pricing from "@/pages/Pricing";
import Onboarding from "@/pages/Onboarding";
import SignIn from "@/pages/SignIn";
import SignUp from "@/pages/SignUp";
import Dashboard from "@/pages/Dashboard";
import JobsList from "@/pages/JobsList";
import JobSetup from "@/pages/JobSetup";
import CandidatesDashboard from "@/pages/CandidatesDashboard";
import CandidateDetail from "@/pages/CandidateDetail";
import Insights from "@/pages/Insights";
import Automation from "@/pages/Automation";
import SearchPage from "@/pages/Search";
import Compare from "@/pages/Compare";
import Settings from "@/pages/Settings";
import NotFound from "@/pages/NotFound";

export default function App() {
  return (
    <Routes>
      {/* Public marketing */}
      <Route element={<MarketingLayout />}>
        <Route path="/" element={<Landing />} />
        <Route path="/pricing" element={<Pricing />} />
      </Route>

      {/* Public auth */}
      <Route path="/signin" element={<SignIn />} />
      <Route path="/signup" element={<SignUp />} />

      {/* Authenticated routes */}
      <Route element={<RequireAuth />}>
        {/* Standalone onboarding (own chrome) */}
        <Route path="/onboarding" element={<Onboarding />} />

        <Route path="/app" element={<AppLayout />}>
          <Route index element={<Dashboard />} />
          <Route path="jobs" element={<JobsList />} />
          <Route path="settings" element={<Settings />} />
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
