import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import Header from "./components/Header";
import ProtectedRoute from "./components/ProtectedRoute";
import Index from "./pages/Index";
import Dashboard from "./pages/Dashboard";
import ReviewDocument from "./pages/ReviewDocument";
import Pipeline from "./pages/Pipeline";
import PipelineTest from "./pages/PipelineTest";
import TestPipelineUploadE2E from "./pages/TestPipelineUploadE2E";
import ImportDictionnaire from "./pages/ImportDictionnaire";
import ImportDictionnaire340 from "./pages/ImportDictionnaire340";
import ImportDictionnaireUrgences from "./pages/ImportDictionnaireUrgences";
import TestsDictionary from "./pages/TestsDictionary";
import PatientDossier from "./pages/PatientDossier";
import TestApplyRules from "./pages/TestApplyRules";
import TestApplyRulesWithDocId from "./pages/TestApplyRulesWithDocId";
import TestUrgencyDetection from "./pages/TestUrgencyDetection";
import Scanner from "./pages/Scanner";
import EmailIntakeTest from "./pages/EmailIntakeTest";
import IntakeAllInOne from "./pages/IntakeAllInOne";
import UserProfile from "./pages/UserProfile";
import EditProfile from "./pages/EditProfile";
import PatientDashboard from "./pages/PatientDashboard";
import PatientDossierDetail from "./pages/PatientDossierDetail";
import AdminPatients from "./pages/AdminPatients";
import AdminPatientDetail from "./pages/AdminPatientDetail";
import RoleBasedRedirect from "./components/RoleBasedRedirect";
import GDPRCompliance from "./pages/GDPRCompliance";
import PIIMonitoring from "./pages/PIIMonitoring";
import AuditLogs from "./pages/AuditLogs";
import Runbook from "./pages/Runbook";
import QAReport from "./pages/QAReport";
import PreProduction from "./pages/PreProduction";
import Production from "./pages/Production";
import ProductionStatus from "./pages/ProductionStatus";
import SecurityCheck from "./pages/SecurityCheck";
import PilotShadow from "./pages/PilotShadow";
import PilotDashboard from "./pages/PilotDashboard";
import PilotCompare from "./pages/PilotCompare";
import PilotReport from "./pages/PilotReport";
import PilotOracles from "./pages/PilotOracles";
import TestPilotWorkflow from "./pages/TestPilotWorkflow";
import Roadmap from "./pages/Roadmap";
import E2EMonitoring from "./pages/E2EMonitoring";
import E2EAutoReport from "./pages/E2EAutoReport";
import TestRunnerE2E from "./pages/TestRunnerE2E";
import Incidents from "./pages/Incidents";
import CronJobs from "./pages/CronJobs";
import CircuitBreakerMonitor from "./pages/CircuitBreakerMonitor";
import NotificationsDashboard from "./pages/NotificationsDashboard";
import NotificationSettings from "./pages/NotificationSettings";
import TestEmail from "./pages/TestEmail";
import RealtimeKPIs from "./pages/RealtimeKPIs";
import RealtimeIngestions from "./pages/RealtimeIngestions";
import HDSMonitoring from "./pages/HDSMonitoring";
import HDSMigration from "./pages/HDSMigration";
import HDSLogs from "./pages/HDSLogs";
import HDSProductionControl from "./pages/HDSProductionControl";
import HDSDiagnostic from "./pages/HDSDiagnostic";
import HDSAuditHistory from "./pages/HDSAuditHistory";
import SecurityDashboard from "./pages/SecurityDashboard";
import SecurityAlerts from "./pages/SecurityAlerts";
import FreezeConfigs from "./pages/FreezeConfigs";
import AuditAnalytics from "./pages/AuditAnalytics";
import GCPDiagnostic from "./pages/GCPDiagnostic";
import HDSCertification from "./pages/HDSCertification";
import HDSAutoCorrection from "./pages/HDSAutoCorrection";
import PreFlightDashboard from "./pages/PreFlightDashboard";
import HDSGoLive from "./pages/HDSGoLive";
import HDSPostLiveMonitoring from "./pages/HDSPostLiveMonitoring";
import HDSRecoveryMonitor from "./pages/HDSRecoveryMonitor";
import HDSQuickFix from "./pages/HDSQuickFix";
import HDSRestore from "./pages/HDSRestore";
import Login from "./pages/Login";
import Signup from "./pages/Signup";
import AdminUsers from "./pages/AdminUsers";
import AdminDashboard from "./pages/AdminDashboard";
import ReprocessDocuments from "./pages/ReprocessDocuments";
import EnvironmentCheck from "./pages/EnvironmentCheck";
import NotFound from "./pages/NotFound";

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <Header />
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/signup" element={<Signup />} />
          
          <Route path="/" element={<RoleBasedRedirect />} />
          <Route path="/dashboard" element={<Index />} />
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/review/:docId" element={<ReviewDocument />} />
          <Route path="/pipeline" element={<Pipeline />} />
          <Route path="/pipeline-test" element={<PipelineTest />} />
          <Route path="/test-pipeline-upload-e2e" element={<TestPipelineUploadE2E />} />
          <Route path="/import-dictionnaire" element={<ImportDictionnaire />} />
          <Route path="/import-dictionnaire-340" element={<ImportDictionnaire340 />} />
          <Route path="/import-urgences" element={<ImportDictionnaireUrgences />} />
          <Route path="/tests-dictionary" element={<TestsDictionary />} />
          <Route path="/dossier/:docId" element={<PatientDossier />} />
          <Route path="/test-apply-rules" element={<TestApplyRules />} />
          <Route path="/test-apply-rules-doc" element={<TestApplyRulesWithDocId />} />
          <Route path="/test-urgency" element={<TestUrgencyDetection />} />
          <Route path="/scanner" element={<Scanner />} />
          <Route path="/email-intake-test" element={<EmailIntakeTest />} />
          <Route 
            path="/intake-all-in-one" 
            element={
              <ProtectedRoute>
                <IntakeAllInOne />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/profile" 
            element={
              <ProtectedRoute>
                <UserProfile />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/profile/edit" 
            element={
              <ProtectedRoute>
                <EditProfile />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/patient-dashboard" 
            element={
              <ProtectedRoute requiredRole="patient">
                <PatientDashboard />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/patient/dossier/:docId" 
            element={
              <ProtectedRoute requiredRole="patient">
                <PatientDossierDetail />
              </ProtectedRoute>
            } 
          />
          <Route
            path="/admin/patients"
            element={
              <ProtectedRoute requiredRole="admin">
                <AdminPatients />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/patient/:patientId"
            element={
              <ProtectedRoute requiredRole="admin">
                <AdminPatientDetail />
              </ProtectedRoute>
            }
          />
          <Route path="/gdpr" element={<GDPRCompliance />} />
          <Route path="/pii-monitoring" element={<PIIMonitoring />} />
          <Route path="/audit-logs" element={<AuditLogs />} />
          <Route path="/runbook" element={<Runbook />} />
          <Route path="/qa-report" element={<QAReport />} />
          <Route path="/preprod" element={<PreProduction />} />
          <Route path="/production" element={<Production />} />
          <Route path="/production-status" element={<ProductionStatus />} />
          <Route path="/security-check" element={<SecurityCheck />} />
          <Route path="/pilot-shadow" element={<PilotShadow />} />
          <Route path="/pilot-dashboard" element={<PilotDashboard />} />
          <Route path="/pilot-compare" element={<PilotCompare />} />
          <Route path="/pilot-report" element={<PilotReport />} />
          <Route path="/pilot-oracles" element={<PilotOracles />} />
          <Route path="/test-pilot-workflow" element={<TestPilotWorkflow />} />
          <Route path="/roadmap" element={<Roadmap />} />
          <Route path="/e2e-monitoring" element={<E2EMonitoring />} />
          <Route path="/e2e-auto-report" element={<E2EAutoReport />} />
          <Route path="/test-runner-e2e" element={<TestRunnerE2E />} />
          <Route path="/incidents" element={<Incidents />} />
          <Route path="/cron-jobs" element={<CronJobs />} />
          <Route path="/circuit-breaker" element={<CircuitBreakerMonitor />} />
          <Route path="/notifications" element={<NotificationsDashboard />} />
          <Route path="/notification-settings" element={<NotificationSettings />} />
          <Route path="/test-email" element={<TestEmail />} />
          <Route path="/realtime-kpis" element={<RealtimeKPIs />} />
          <Route path="/realtime-ingestions" element={<RealtimeIngestions />} />
          <Route path="/hds-monitoring" element={<HDSMonitoring />} />
          <Route path="/hds-migration" element={<HDSMigration />} />
          <Route path="/hds-logs" element={<HDSLogs />} />
          <Route path="/hds-production-control" element={<HDSProductionControl />} />
          <Route path="/hds-diagnostic" element={<HDSDiagnostic />} />
          <Route path="/hds-audit-history" element={<HDSAuditHistory />} />
          <Route path="/security-dashboard" element={<SecurityDashboard />} />
          <Route path="/security-alerts" element={<SecurityAlerts />} />
          <Route path="/freeze-configs" element={<FreezeConfigs />} />
          <Route path="/audit-analytics" element={<AuditAnalytics />} />
          <Route path="/gcp-diagnostic" element={<GCPDiagnostic />} />
          
          <Route 
            path="/hds-certification" 
            element={
              <ProtectedRoute requiredRole="admin">
                <HDSCertification />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/hds-auto-correction" 
            element={
              <ProtectedRoute requiredRole="admin">
                <HDSAutoCorrection />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/preflight" 
            element={
              <ProtectedRoute requiredRole="admin">
                <PreFlightDashboard />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/hds-go-live"
            element={
              <ProtectedRoute requiredRole="admin">
                <HDSGoLive />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/hds-postlive-monitoring" 
            element={
              <ProtectedRoute requiredRole="admin">
                <HDSPostLiveMonitoring />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/hds-recovery-monitor" 
            element={
              <ProtectedRoute requiredRole="admin">
                <HDSRecoveryMonitor />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/hds-quick-fix" 
            element={
              <ProtectedRoute requiredRole="admin">
                <HDSQuickFix />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/hds-restore" 
            element={
              <ProtectedRoute requiredRole="admin">
                <HDSRestore />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/admin/dashboard"
            element={
              <ProtectedRoute requiredRole="admin">
                <AdminDashboard />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/admin/users" 
            element={
              <ProtectedRoute requiredRole="admin">
                <AdminUsers />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/admin/reprocess-documents" 
            element={
              <ProtectedRoute requiredRole="admin">
                <ReprocessDocuments />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/admin/environment-check" 
            element={
              <ProtectedRoute requiredRole="admin">
                <EnvironmentCheck />
              </ProtectedRoute>
            } 
          />
          
          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
