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
import PreGoLiveValidator from "./pages/PreGoLiveValidator";
import HDSGoLive from "./pages/HDSGoLive";
import ProductionPilotDashboard from "./pages/ProductionPilotDashboard";
import HDSPostLiveMonitoring from "./pages/HDSPostLiveMonitoring";
import HDSRecoveryMonitor from "./pages/HDSRecoveryMonitor";
import HDSQuickFix from "./pages/HDSQuickFix";
import HDSRestore from "./pages/HDSRestore";
import Login from "./pages/Login";
import Signup from "./pages/Signup";
import ForgotPassword from "./pages/ForgotPassword";
import ResetPassword from "./pages/ResetPassword";
import AdminUsers from "./pages/AdminUsers";
import AdminDashboard from "./pages/AdminDashboard";
import ReprocessDocuments from "./pages/ReprocessDocuments";
import EnvironmentCheck from "./pages/EnvironmentCheck";
import NotFound from "./pages/NotFound";
import Unauthorized from "./pages/Unauthorized";
import HDSTestMonitoring from "./pages/HDSTestMonitoring";
import OCRCostMonitoring from "./pages/OCRCostMonitoring";
import UrgencyDictionary from "./pages/UrgencyDictionary";
import TestPatientRealHDS from "./pages/TestPatientRealHDS";
import ConfigReport from "./pages/ConfigReport";
import Monitoring from "./pages/Monitoring";
import LabflowTester from "./pages/LabflowTester";
import TestCoverageReport from "./pages/TestCoverageReport";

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
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          
          <Route path="/" element={<RoleBasedRedirect />} />
          <Route path="/unauthorized" element={<Unauthorized />} />
          
          <Route 
            path="/dashboard" 
            element={
              <ProtectedRoute requiredRole="admin">
                <Dashboard />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/review/:docId" 
            element={
              <ProtectedRoute>
                <ReviewDocument />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/pipeline" 
            element={
              <ProtectedRoute>
                <Pipeline />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/pipeline-test" 
            element={
              <ProtectedRoute requiredRole="admin">
                <PipelineTest />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/test-pipeline-upload-e2e" 
            element={
              <ProtectedRoute requiredRole="admin">
                <TestPipelineUploadE2E />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/import-dictionnaire" 
            element={
              <ProtectedRoute requiredRole="admin">
                <ImportDictionnaire />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/import-dictionnaire-340" 
            element={
              <ProtectedRoute requiredRole="admin">
                <ImportDictionnaire340 />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/import-urgences" 
            element={
              <ProtectedRoute requiredRole="admin">
                <ImportDictionnaireUrgences />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/urgency-dictionary" 
            element={
              <ProtectedRoute requiredRole="admin">
                <UrgencyDictionary />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/monitoring" 
            element={
              <ProtectedRoute requiredRole="admin">
                <Monitoring />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/labflow-tester" 
            element={
              <ProtectedRoute requiredRole="admin">
                <LabflowTester />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/tests-dictionary"
            element={
              <ProtectedRoute>
                <TestsDictionary />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/test-coverage-report"
            element={
              <ProtectedRoute requiredRole="admin">
                <TestCoverageReport />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/dossier/:docId" 
            element={
              <ProtectedRoute>
                <PatientDossier />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/test-apply-rules" 
            element={
              <ProtectedRoute requiredRole="admin">
                <TestApplyRules />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/test-apply-rules-doc" 
            element={
              <ProtectedRoute requiredRole="admin">
                <TestApplyRulesWithDocId />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/test-urgency" 
            element={
              <ProtectedRoute requiredRole="admin">
                <TestUrgencyDetection />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/scanner" 
            element={
              <ProtectedRoute>
                <Scanner />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/email-intake-test" 
            element={
              <ProtectedRoute requiredRole="admin">
                <EmailIntakeTest />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/test-patient-real-hds" 
            element={
              <ProtectedRoute requiredRole="admin">
                <TestPatientRealHDS />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/config-report" 
            element={
              <ProtectedRoute requiredRole="admin">
                <ConfigReport />
              </ProtectedRoute>
            } 
          />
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
          <Route 
            path="/gdpr" 
            element={
              <ProtectedRoute requiredRole="admin">
                <GDPRCompliance />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/pii-monitoring" 
            element={
              <ProtectedRoute requiredRole="admin">
                <PIIMonitoring />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/audit-logs" 
            element={
              <ProtectedRoute requiredRole="admin">
                <AuditLogs />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/runbook" 
            element={
              <ProtectedRoute>
                <Runbook />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/qa-report" 
            element={
              <ProtectedRoute>
                <QAReport />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/preprod" 
            element={
              <ProtectedRoute requiredRole="admin">
                <PreProduction />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/production" 
            element={
              <ProtectedRoute requiredRole="admin">
                <Production />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/production-status" 
            element={
              <ProtectedRoute>
                <ProductionStatus />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/security-check" 
            element={
              <ProtectedRoute requiredRole="admin">
                <SecurityCheck />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/pilot-shadow" 
            element={
              <ProtectedRoute requiredRole="admin">
                <PilotShadow />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/pilot-dashboard" 
            element={
              <ProtectedRoute>
                <PilotDashboard />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/pilot-compare" 
            element={
              <ProtectedRoute>
                <PilotCompare />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/pilot-report" 
            element={
              <ProtectedRoute>
                <PilotReport />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/pilot-oracles" 
            element={
              <ProtectedRoute requiredRole="admin">
                <PilotOracles />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/test-pilot-workflow" 
            element={
              <ProtectedRoute requiredRole="admin">
                <TestPilotWorkflow />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/roadmap" 
            element={
              <ProtectedRoute>
                <Roadmap />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/e2e-monitoring" 
            element={
              <ProtectedRoute>
                <E2EMonitoring />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/e2e-auto-report" 
            element={
              <ProtectedRoute>
                <E2EAutoReport />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/test-runner-e2e" 
            element={
              <ProtectedRoute requiredRole="admin">
                <TestRunnerE2E />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/incidents" 
            element={
              <ProtectedRoute>
                <Incidents />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/cron-jobs" 
            element={
              <ProtectedRoute requiredRole="admin">
                <CronJobs />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/circuit-breaker" 
            element={
              <ProtectedRoute>
                <CircuitBreakerMonitor />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/notifications" 
            element={
              <ProtectedRoute>
                <NotificationsDashboard />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/notification-settings" 
            element={
              <ProtectedRoute>
                <NotificationSettings />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/test-email" 
            element={
              <ProtectedRoute requiredRole="admin">
                <TestEmail />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/realtime-kpis" 
            element={
              <ProtectedRoute>
                <RealtimeKPIs />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/realtime-ingestions" 
            element={
              <ProtectedRoute>
                <RealtimeIngestions />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/hds-monitoring" 
            element={
              <ProtectedRoute requiredRole="admin">
                <HDSMonitoring />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/hds-test-monitoring" 
            element={
              <ProtectedRoute requiredRole="admin">
                <HDSTestMonitoring />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/hds-migration" 
            element={
              <ProtectedRoute requiredRole="admin">
                <HDSMigration />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/hds-logs" 
            element={
              <ProtectedRoute requiredRole="admin">
                <HDSLogs />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/hds-production-control" 
            element={
              <ProtectedRoute requiredRole="admin">
                <HDSProductionControl />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/hds-diagnostic" 
            element={
              <ProtectedRoute requiredRole="admin">
                <HDSDiagnostic />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/hds-audit-history" 
            element={
              <ProtectedRoute requiredRole="admin">
                <HDSAuditHistory />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/security-dashboard" 
            element={
              <ProtectedRoute requiredRole="admin">
                <SecurityDashboard />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/security-alerts" 
            element={
              <ProtectedRoute requiredRole="admin">
                <SecurityAlerts />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/freeze-configs" 
            element={
              <ProtectedRoute requiredRole="admin">
                <FreezeConfigs />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/audit-analytics" 
            element={
              <ProtectedRoute requiredRole="admin">
                <AuditAnalytics />
              </ProtectedRoute>
            } 
          />
          <Route 
            path="/gcp-diagnostic" 
            element={
              <ProtectedRoute requiredRole="admin">
                <GCPDiagnostic />
              </ProtectedRoute>
            } 
          />
          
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
            path="/pre-go-live-validator" 
            element={
              <ProtectedRoute requiredRole="admin">
                <PreGoLiveValidator />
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
            path="/production-pilot"
            element={
              <ProtectedRoute requiredRole="admin">
                <ProductionPilotDashboard />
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
            path="/ocr-cost-monitoring" 
            element={
              <ProtectedRoute requiredRole="admin">
                <OCRCostMonitoring />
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
