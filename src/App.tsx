import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import Index from "./pages/Index";
import Dashboard from "./pages/Dashboard";
import ReviewDocument from "./pages/ReviewDocument";
import PatientDossier from "./pages/PatientDossier";
import TestEmail from "./pages/TestEmail";
import RealtimeKPIs from "./pages/RealtimeKPIs";
import GDPRCompliance from "./pages/GDPRCompliance";
import PreProduction from "./pages/PreProduction";
import Production from "./pages/Production";
import Runbook from "./pages/Runbook";
import Incidents from "./pages/Incidents";
import Roadmap from "./pages/Roadmap";
import ImportDictionnaire from "./pages/ImportDictionnaire";
import TestsDictionary from "./pages/TestsDictionary";
import TestApplyRules from "./pages/TestApplyRules";
import PipelineTest from "./pages/PipelineTest";
import TestApplyRulesWithDocId from "./pages/TestApplyRulesWithDocId";
import Scanner from "./pages/Scanner";
import EmailIntakeTest from "./pages/EmailIntakeTest";
import IntakeAllInOne from "./pages/IntakeAllInOne";
import RealtimeIngestions from "./pages/RealtimeIngestions";
import TestRunnerE2E from "./pages/TestRunnerE2E";
import TestPipelineUploadE2E from "./pages/TestPipelineUploadE2E";
import E2EMonitoring from "./pages/E2EMonitoring";
import PIIMonitoring from "./pages/PIIMonitoring";
import ImportDictionnaire340 from "./pages/ImportDictionnaire340";
import ImportDictionnaireUrgences from "./pages/ImportDictionnaireUrgences";
import QAReport from "./pages/QAReport";
import TestUrgencyDetection from "./pages/TestUrgencyDetection";
import NotificationSettings from "./pages/NotificationSettings";
import NotificationsDashboard from "./pages/NotificationsDashboard";
import Pipeline from "./pages/Pipeline";
import HDSMigration from "./pages/HDSMigration";
import E2EAutoReport from "./pages/E2EAutoReport";
import GCPDiagnostic from "./pages/GCPDiagnostic";
import CircuitBreakerMonitor from "./pages/CircuitBreakerMonitor";
import FreezeConfigs from "./pages/FreezeConfigs";
import PilotShadow from "./pages/PilotShadow";
import TestPilotWorkflow from "./pages/TestPilotWorkflow";
import PilotDashboard from "./pages/PilotDashboard";
import PilotOracles from "./pages/PilotOracles";
import PilotCompare from "./pages/PilotCompare";
import PilotReport from "./pages/PilotReport";
import AuditLogs from "./pages/AuditLogs";
import AuditAnalytics from "./pages/AuditAnalytics";
import CronJobs from "./pages/CronJobs";
import SecurityCheck from "./pages/SecurityCheck";
import SecurityDashboard from "./pages/SecurityDashboard";
import SecurityAlerts from "./pages/SecurityAlerts";
import ProductionStatus from "./pages/ProductionStatus";
import HDSMonitoring from "./pages/HDSMonitoring";
import HDSLogs from "./pages/HDSLogs";
import HDSAuditHistory from "./pages/HDSAuditHistory";
import HDSCertification from "./pages/HDSCertification";
import HDSProductionControl from "./pages/HDSProductionControl";
import HDSDiagnostic from "./pages/HDSDiagnostic";
import NotFound from "./pages/NotFound";

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Index />} />
          <Route path="/intake" element={<IntakeAllInOne />} />
          <Route path="/realtime-ingestions" element={<RealtimeIngestions />} />
          <Route path="/scanner" element={<Scanner />} />
          <Route path="/email-intake-test" element={<EmailIntakeTest />} />
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/review/:docId" element={<ReviewDocument />} />
          <Route path="/dossier/:docId" element={<PatientDossier />} />
          <Route path="/test-email" element={<TestEmail />} />
          <Route path="/realtime-kpis" element={<RealtimeKPIs />} />
          <Route path="/gdpr-compliance" element={<GDPRCompliance />} />
          <Route path="/preprod" element={<PreProduction />} />
          <Route path="/production" element={<Production />} />
          <Route path="/runbook" element={<Runbook />} />
          <Route path="/incidents" element={<Incidents />} />
          <Route path="/roadmap" element={<Roadmap />} />
          <Route path="/import-dictionnaire" element={<ImportDictionnaire />} />
          <Route path="/tests-dictionary" element={<TestsDictionary />} />
          <Route path="/test-apply-rules" element={<TestApplyRules />} />
          <Route path="/test-doc-id" element={<TestApplyRulesWithDocId />} />
          <Route path="/pipeline-test" element={<PipelineTest />} />
          <Route path="/test-runner-e2e" element={<TestRunnerE2E />} />
          <Route path="/test-pipeline-upload-e2e" element={<TestPipelineUploadE2E />} />
          <Route path="/e2e-monitoring" element={<E2EMonitoring />} />
          <Route path="/pii-monitoring" element={<PIIMonitoring />} />
          <Route path="/import-dictionnaire-340" element={<ImportDictionnaire340 />} />
          <Route path="/import-dictionnaire-urgences" element={<ImportDictionnaireUrgences />} />
          <Route path="/qa-report" element={<QAReport />} />
          <Route path="/test-urgency" element={<TestUrgencyDetection />} />
          <Route path="/notification-settings" element={<NotificationSettings />} />
          <Route path="/notifications-dashboard" element={<NotificationsDashboard />} />
          <Route path="/pipeline" element={<Pipeline />} />
          <Route path="/hds-migration" element={<HDSMigration />} />
          <Route path="/e2e-auto-report" element={<E2EAutoReport />} />
          <Route path="/gcp-diagnostic" element={<GCPDiagnostic />} />
          <Route path="/circuit-breaker" element={<CircuitBreakerMonitor />} />
          <Route path="/freeze-configs" element={<FreezeConfigs />} />
          <Route path="/pilot-shadow" element={<PilotShadow />} />
          <Route path="/test-pilot-workflow" element={<TestPilotWorkflow />} />
          <Route path="/pilot-dashboard" element={<PilotDashboard />} />
          <Route path="/pilot-oracles" element={<PilotOracles />} />
          <Route path="/pilot-compare" element={<PilotCompare />} />
          <Route path="/pilot-report" element={<PilotReport />} />
          <Route path="/audit-logs" element={<AuditLogs />} />
          <Route path="/audit-analytics" element={<AuditAnalytics />} />
          <Route path="/cron-jobs" element={<CronJobs />} />
          <Route path="/security-check" element={<SecurityCheck />} />
          <Route path="/security-dashboard" element={<SecurityDashboard />} />
          <Route path="/security-alerts" element={<SecurityAlerts />} />
          <Route path="/production-status" element={<ProductionStatus />} />
          <Route path="/hds-monitoring" element={<HDSMonitoring />} />
          <Route path="/hds-logs" element={<HDSLogs />} />
          <Route path="/hds-audit-history" element={<HDSAuditHistory />} />
          <Route path="/hds-certification" element={<HDSCertification />} />
          <Route path="/hds-production-control" element={<HDSProductionControl />} />
          <Route path="/hds-diagnostic" element={<HDSDiagnostic />} />
          {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
