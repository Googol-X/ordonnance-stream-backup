import { useState } from "react";
import { Link } from "react-router-dom";
import PrescriptionUpload from "@/components/PrescriptionUpload";
import ParsedResults from "@/components/ParsedResults";
import RulesOutput from "@/components/RulesOutput";
import PatientMessage from "@/components/PatientMessage";
import PipelineLogs from "@/components/PipelineLogs";
import E2ETestRunner from "@/components/E2ETestRunner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Activity } from "lucide-react";

const Index = () => {
  const [currentDocId, setCurrentDocId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<string>("e2e");

  const handleUploadSuccess = (docId: string) => {
    setCurrentDocId(docId);
    setActiveTab("logs");
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-secondary to-background">
      <header className="border-b bg-card/50 backdrop-blur-sm">
        <div className="container mx-auto px-4 py-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Activity className="h-8 w-8 text-primary" />
              <div>
                <h1 className="text-2xl font-bold">Système d'Ingestion Ordonnances</h1>
                <p className="text-sm text-muted-foreground">
                  Pipeline automatique complet avec traçabilité
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Link 
                to="/intake" 
                className="px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 transition-colors text-sm font-semibold"
              >
                📥 Intake All-in-one
              </Link>
              <Link 
                to="/realtime-ingestions" 
                className="px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 transition-colors text-sm font-semibold"
              >
                📊 Monitoring Temps Réel
              </Link>
              <Link 
                to="/circuit-breaker" 
                className="px-4 py-2 bg-destructive text-destructive-foreground rounded-lg hover:bg-destructive/90 transition-colors text-sm font-semibold"
              >
                🔴 Circuit Breaker
              </Link>
              <Link 
                to="/hds-monitoring" 
                className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors text-sm font-semibold"
              >
                🛡️ HDS Monitoring
              </Link>
              <Link 
                to="/pre-go-live-validator" 
                className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm font-semibold"
              >
                ✅ Pre-Go-Live
              </Link>
              <Link 
                to="/test-runner-e2e"
                className="px-4 py-2 bg-accent text-accent-foreground rounded-lg hover:bg-accent/90 transition-colors text-sm font-semibold"
              >
                🧪 Test Runner E2E
              </Link>
              <Link 
                to="/test-pipeline-upload-e2e" 
                className="px-4 py-2 bg-accent text-accent-foreground rounded-lg hover:bg-accent/90 transition-colors text-sm font-semibold"
              >
                🔄 Validation Pipeline Upload
              </Link>
              <Link 
                to="/scanner"
                className="px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 transition-colors text-sm"
              >
                📸 Scanner Mobile
              </Link>
              <Link 
                to="/email-intake-test" 
                className="px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 transition-colors text-sm"
              >
                📧 Email Intake
              </Link>
              <Link 
                to="/dashboard" 
                className="px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 transition-colors text-sm"
              >
                Dashboard
              </Link>
              <Link 
                to="/gdpr-compliance" 
                className="px-4 py-2 bg-secondary text-secondary-foreground rounded-lg hover:bg-secondary/90 transition-colors text-sm"
              >
                RGPD
              </Link>
              <Link 
                to="/preprod" 
                className="px-4 py-2 bg-accent text-accent-foreground rounded-lg hover:bg-accent/90 transition-colors text-sm"
              >
                Pré-Prod
              </Link>
              <Link 
                to="/production" 
                className="px-4 py-2 bg-destructive text-destructive-foreground rounded-lg hover:bg-destructive/90 transition-colors text-sm"
              >
                Production
              </Link>
              <Link 
                to="/hds-migration" 
                className="px-4 py-2 bg-orange-600 text-white rounded-lg hover:bg-orange-700 transition-colors text-sm font-semibold"
              >
                🏥 Migration HDS
              </Link>
              <Link 
                to="/gcp-diagnostic" 
                className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm font-semibold"
              >
                🔧 Diagnostic GCP
              </Link>
              <Link 
                to="/freeze-configs" 
                className="px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 transition-colors text-sm font-semibold"
              >
                🔒 Freeze Configs
              </Link>
              <Link 
                to="/audit-logs" 
                className="px-4 py-2 bg-gradient-to-r from-red-600 to-orange-600 text-white rounded-lg hover:from-red-700 hover:to-orange-700 transition-colors text-sm font-semibold"
              >
                🛡️ Audit Logs
              </Link>
              <Link 
                to="/cron-jobs" 
                className="px-4 py-2 bg-gradient-to-r from-indigo-600 to-purple-600 text-white rounded-lg hover:from-indigo-700 hover:to-purple-700 transition-colors text-sm font-semibold"
              >
                ⏰ Cron Jobs
              </Link>
              <Link 
                to="/security-check" 
                className="px-4 py-2 bg-gradient-to-r from-red-700 to-rose-700 text-white rounded-lg hover:from-red-800 hover:to-rose-800 transition-colors text-sm font-semibold"
              >
                🔒 Security Check
              </Link>
              <Link 
                to="/security-dashboard" 
                className="px-4 py-2 bg-gradient-to-r from-purple-700 to-pink-700 text-white rounded-lg hover:from-purple-800 hover:to-pink-800 transition-colors text-sm font-semibold"
              >
                📊 Security Dashboard
              </Link>
              <Link 
                to="/security-alerts" 
                className="px-4 py-2 bg-gradient-to-r from-red-600 to-pink-600 text-white rounded-lg hover:from-red-700 hover:to-pink-700 transition-colors text-sm font-semibold"
              >
                🔔 Security Alerts
              </Link>
              <Link 
                to="/production-status" 
                className="px-4 py-2 bg-gradient-to-r from-green-600 to-emerald-600 text-white rounded-lg hover:from-green-700 hover:to-emerald-700 transition-colors text-sm font-semibold"
              >
                ✅ Statut Production
              </Link>
              <Link 
                to="/pilot-shadow"
                className="px-4 py-2 bg-gradient-to-r from-purple-600 to-blue-600 text-white rounded-lg hover:from-purple-700 hover:to-blue-700 transition-colors text-sm font-semibold"
              >
                🎯 Pilote Shadow
              </Link>
              <Link 
                to="/test-pilot-workflow" 
                className="px-4 py-2 bg-gradient-to-r from-green-600 to-teal-600 text-white rounded-lg hover:from-green-700 hover:to-teal-700 transition-colors text-sm font-semibold"
              >
                🧪 Test Workflow
              </Link>
              <Link 
                to="/runbook" 
                className="px-4 py-2 bg-accent text-accent-foreground rounded-lg hover:bg-accent/90 transition-colors text-sm"
              >
                Runbook
              </Link>
              <Link 
                to="/incidents" 
                className="px-4 py-2 bg-destructive text-destructive-foreground rounded-lg hover:bg-destructive/90 transition-colors text-sm"
              >
                Incidents
              </Link>
              <Link 
                to="/roadmap" 
                className="px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 transition-colors text-sm"
              >
                Roadmap v2
              </Link>
              <Link 
                to="/import-dictionnaire" 
                className="px-4 py-2 bg-accent text-accent-foreground rounded-lg hover:bg-accent/90 transition-colors text-sm"
              >
                Import Tests
              </Link>
              <Link 
                to="/test-urgency" 
                className="px-4 py-2 bg-orange-500 text-white rounded-lg hover:bg-orange-600 transition-colors text-sm font-semibold"
              >
                🚨 Test Urgences
              </Link>
              <Link 
                to="/notification-settings" 
                className="px-4 py-2 bg-blue-500 text-white rounded-lg hover:bg-blue-600 transition-colors text-sm font-semibold"
              >
                🔔 Notifications
              </Link>
              <Link 
                to="/notifications-dashboard" 
                className="px-4 py-2 bg-purple-500 text-white rounded-lg hover:bg-purple-600 transition-colors text-sm font-semibold"
              >
                📊 Dashboard Notifs
              </Link>
              <Link 
                to="/dossier/demo-001" 
                className="px-4 py-2 bg-secondary text-secondary-foreground rounded-lg hover:bg-secondary/90 transition-colors text-sm"
              >
                Vue Patient
              </Link>
            </div>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8">
        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
          <TabsList className="grid w-full max-w-5xl mx-auto grid-cols-6 mb-8">
            <TabsTrigger value="e2e">E2E Validation</TabsTrigger>
            <TabsTrigger value="upload">Upload</TabsTrigger>
            <TabsTrigger value="logs" disabled={!currentDocId}>
              Pipeline
            </TabsTrigger>
            <TabsTrigger value="results" disabled={!currentDocId}>
              Tests
            </TabsTrigger>
            <TabsTrigger value="rules" disabled={!currentDocId}>
              Règles
            </TabsTrigger>
            <TabsTrigger value="message" disabled={!currentDocId}>
              Message
            </TabsTrigger>
          </TabsList>

          <TabsContent value="e2e" className="mt-0">
            <E2ETestRunner />
          </TabsContent>

          <TabsContent value="upload" className="mt-0">
            <PrescriptionUpload onUploadSuccess={handleUploadSuccess} />
          </TabsContent>

          <TabsContent value="logs" className="mt-0">
            {currentDocId && (
              <PipelineLogs 
                docId={currentDocId} 
                onNavigateToTests={() => setActiveTab("results")}
              />
            )}
          </TabsContent>

          <TabsContent value="results" className="mt-0">
            {currentDocId && <ParsedResults docId={currentDocId} />}
          </TabsContent>

          <TabsContent value="rules" className="mt-0">
            {currentDocId && <RulesOutput docId={currentDocId} />}
          </TabsContent>

          <TabsContent value="message" className="mt-0">
            {currentDocId && <PatientMessage docId={currentDocId} />}
          </TabsContent>
        </Tabs>
      </main>
    </div>
  );
};

export default Index;
