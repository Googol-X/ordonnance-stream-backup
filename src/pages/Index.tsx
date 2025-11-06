import { useState } from "react";
import { PrescriptionUpload } from "@/components/PrescriptionUpload";
import { ParsedResults } from "@/components/ParsedResults";
import { RulesOutput } from "@/components/RulesOutput";
import { PatientMessage } from "@/components/PatientMessage";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Activity } from "lucide-react";

const Index = () => {
  const [currentDocId, setCurrentDocId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<string>("upload");

  const handleUploadSuccess = (docId: string) => {
    setCurrentDocId(docId);
    setActiveTab("results");
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-secondary to-background">
      <header className="border-b bg-card/50 backdrop-blur-sm">
        <div className="container mx-auto px-4 py-6">
          <div className="flex items-center gap-3">
            <Activity className="h-8 w-8 text-primary" />
            <div>
              <h1 className="text-2xl font-bold">Système d'Ingestion Ordonnances</h1>
              <p className="text-sm text-muted-foreground">
                Extraction automatique et normalisation des analyses médicales
              </p>
            </div>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8">
        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
          <TabsList className="grid w-full max-w-3xl mx-auto grid-cols-4 mb-8">
            <TabsTrigger value="upload">Upload</TabsTrigger>
            <TabsTrigger value="results" disabled={!currentDocId}>
              Tests
            </TabsTrigger>
            <TabsTrigger value="rules" disabled={!currentDocId}>
              Règles
            </TabsTrigger>
            <TabsTrigger value="message" disabled={!currentDocId}>
              Message Patient
            </TabsTrigger>
          </TabsList>

          <TabsContent value="upload" className="mt-0">
            <PrescriptionUpload onUploadSuccess={handleUploadSuccess} />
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
