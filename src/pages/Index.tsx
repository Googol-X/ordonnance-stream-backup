import { useState } from "react";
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
              <a 
                href="/intake" 
                className="px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 transition-colors text-sm font-semibold"
              >
                📥 Intake All-in-one
              </a>
              <a 
                href="/realtime-ingestions" 
                className="px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 transition-colors text-sm font-semibold"
              >
                📊 Monitoring Temps Réel
              </a>
              <a 
                href="/test-runner-e2e" 
                className="px-4 py-2 bg-accent text-accent-foreground rounded-lg hover:bg-accent/90 transition-colors text-sm font-semibold"
              >
                🧪 Test Runner E2E
              </a>
              <a 
                href="/test-pipeline-upload-e2e" 
                className="px-4 py-2 bg-accent text-accent-foreground rounded-lg hover:bg-accent/90 transition-colors text-sm font-semibold"
              >
                🔄 Validation Pipeline Upload
              </a>
              <a 
                href="/scanner"
                className="px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 transition-colors text-sm"
              >
                📸 Scanner Mobile
              </a>
              <a 
                href="/email-intake-test" 
                className="px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 transition-colors text-sm"
              >
                📧 Email Intake
              </a>
              <a 
                href="/dashboard" 
                className="px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 transition-colors text-sm"
              >
                Dashboard
              </a>
              <a 
                href="/gdpr-compliance" 
                className="px-4 py-2 bg-secondary text-secondary-foreground rounded-lg hover:bg-secondary/90 transition-colors text-sm"
              >
                RGPD
              </a>
              <a 
                href="/preprod" 
                className="px-4 py-2 bg-accent text-accent-foreground rounded-lg hover:bg-accent/90 transition-colors text-sm"
              >
                Pré-Prod
              </a>
              <a 
                href="/production" 
                className="px-4 py-2 bg-destructive text-destructive-foreground rounded-lg hover:bg-destructive/90 transition-colors text-sm"
              >
                Production
              </a>
              <a 
                href="/runbook" 
                className="px-4 py-2 bg-accent text-accent-foreground rounded-lg hover:bg-accent/90 transition-colors text-sm"
              >
                Runbook
              </a>
              <a 
                href="/incidents" 
                className="px-4 py-2 bg-destructive text-destructive-foreground rounded-lg hover:bg-destructive/90 transition-colors text-sm"
              >
                Incidents
              </a>
              <a 
                href="/roadmap" 
                className="px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 transition-colors text-sm"
              >
                Roadmap v2
              </a>
              <a 
                href="/import-dictionnaire" 
                className="px-4 py-2 bg-accent text-accent-foreground rounded-lg hover:bg-accent/90 transition-colors text-sm"
              >
                Import Tests
              </a>
              <a 
                href="/test-urgency" 
                className="px-4 py-2 bg-orange-500 text-white rounded-lg hover:bg-orange-600 transition-colors text-sm font-semibold"
              >
                🚨 Test Urgences
              </a>
              <a 
                href="/notification-settings" 
                className="px-4 py-2 bg-blue-500 text-white rounded-lg hover:bg-blue-600 transition-colors text-sm font-semibold"
              >
                🔔 Notifications
              </a>
              <a 
                href="/notifications-dashboard" 
                className="px-4 py-2 bg-purple-500 text-white rounded-lg hover:bg-purple-600 transition-colors text-sm font-semibold"
              >
                📊 Dashboard Notifs
              </a>
              <a 
                href="/dossier/demo-001" 
                className="px-4 py-2 bg-secondary text-secondary-foreground rounded-lg hover:bg-secondary/90 transition-colors text-sm"
              >
                Vue Patient
              </a>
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
