import { useState, useEffect } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Upload, Play, CheckCircle2, XCircle, Clock, AlertTriangle, AlertCircle, FileDown } from "lucide-react";
import { RecognizedTestsDetails } from "@/components/patient/RecognizedTestsDetails";
import { exportTestReportToPDF } from "@/lib/pdfExport";

interface TestResult {
  test_id: string;
  ocr_status: "success" | "error";
  notification_status: "sent" | "failed";
  consignes_detected: string[];
  latency_ms: number;
  archived: boolean;
  details?: any;
  errors?: string[];
  message?: string;
}

export default function TestPatientRealHDS() {
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadedDocId, setUploadedDocId] = useState<string>("");
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<TestResult | null>(null);
  const [user, setUser] = useState<any>(null);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      setUser(data.user);
      console.log("User authenticated:", data.user);
    });
  }, []);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (selectedFile) {
      // Validation du format
      const validFormats = ['image/jpeg', 'image/png', 'image/webp', 'image/jpg'];
      
      if (!validFormats.includes(selectedFile.type)) {
        toast.error(
          "❌ Format non supporté. Utilisez JPG, PNG ou WEBP uniquement.",
          { duration: 5000 }
        );
        e.target.value = '';
        return;
      }
      
      setFile(selectedFile);
      setResult(null);
      toast.success(`Fichier sélectionné : ${selectedFile.name}`);
    }
  };

  const handleUpload = async () => {
    if (!file) return;

    setUploading(true);
    try {
      const docId = `TEST-REAL_${Date.now()}`;
      const filePath = `TEST-REAL/${docId}_${file.name}`;

      const { error: uploadError } = await supabase.storage
        .from("ordonnances")
        .upload(filePath, file);

      if (uploadError) throw uploadError;

      const storageUri = `ordonnances/${filePath}`;

      const { error: insertError } = await supabase.from("ingestions").insert({
        doc_id: docId,
        storage_uri: storageUri,
        status: "PENDING",
        ocr_vendor: "google",
      });

      if (insertError) throw insertError;

      setUploadedDocId(docId);
      toast.success(`Document uploadé: ${docId}`);
    } catch (error: any) {
      console.error("Full upload error:", error);
      console.error("Error details:", JSON.stringify(error, null, 2));
      toast.error(`Erreur upload: ${error.message || JSON.stringify(error)}`);
    } finally {
      setUploading(false);
    }
  };

  const handleRunTest = async () => {
    if (!uploadedDocId) {
      toast.error("Veuillez d'abord uploader un document");
      return;
    }

    setTesting(true);
    setResult(null);

    try {
      const { data, error } = await supabase.functions.invoke("test-patient-real-hds", {
        body: { doc_id: uploadedDocId },
      });

      if (error) throw error;

      setResult(data);

      if (data.success) {
        toast.success("✅ Test réel réussi !");
      } else {
        toast.error("⚠️ Test terminé avec des erreurs");
      }
    } catch (error: any) {
      console.error("Test error:", error);
      toast.error(`Erreur test: ${error.message}`);
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="container mx-auto p-6 max-w-5xl space-y-6">
      <div>
        <h1 className="text-3xl font-bold">Test Patient Réel HDS</h1>
        <p className="text-muted-foreground mt-2">
          Test complet du pipeline avec OCR réel et notifications activées
        </p>
        {user && (
          <Badge variant="outline" className="mt-2">
            👤 Authentifié: {user.email}
          </Badge>
        )}
        {!user && (
          <Alert className="mt-2">
            <AlertTriangle className="h-4 w-4" />
            <AlertDescription>
              ⚠️ Non authentifié - l'upload peut échouer
            </AlertDescription>
          </Alert>
        )}
      </div>

      {/* Configuration Check */}
      <Card>
        <CardHeader>
          <CardTitle>Configuration HDS</CardTitle>
          <CardDescription>
            Vérifiez que les variables suivantes sont configurées
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          <div className="grid grid-cols-2 gap-4 text-sm">
            <div>
              <strong>OCR_PROVIDER</strong>: google
            </div>
            <div>
              <strong>MOCK_OCR</strong>: false
            </div>
            <div>
              <strong>NOTIF_DRY_RUN</strong>: false
            </div>
            <div>
              <strong>HDS_COMPLIANT</strong>: true
            </div>
          </div>
          <Alert>
            <AlertTriangle className="h-4 w-4" />
            <AlertDescription>
              Ce test utilise des ressources réelles (Google Vision API, Twilio, Resend) et
              peut entraîner des coûts.
            </AlertDescription>
          </Alert>
        </CardContent>
      </Card>

      {/* Upload Section */}
      <Card>
        <CardHeader>
          <CardTitle>1️⃣ Upload du Document de Test</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="file">Ordonnance factice (image uniquement)</Label>
            <Alert className="bg-blue-50 border-blue-200">
              <AlertCircle className="h-4 w-4 text-blue-600" />
              <AlertDescription className="text-blue-800">
                ⚠️ <strong>Formats acceptés :</strong> JPG, PNG, WEBP uniquement.
                <br />
                Les PDFs ne sont pas encore supportés par l'OCR.
              </AlertDescription>
            </Alert>
            <Input
              id="file"
              type="file"
              accept="image/jpeg,image/jpg,image/png,image/webp"
              onChange={handleFileChange}
              disabled={uploading}
              className="cursor-pointer"
            />
            {!file && (
              <p className="text-sm text-muted-foreground">
                Sélectionnez d'abord un fichier pour activer l'upload
              </p>
            )}
          </div>

          {file && (
            <div className="flex items-center gap-2">
              <Badge variant="secondary">{file.name}</Badge>
              <Badge variant="outline">{(file.size / 1024).toFixed(1)} KB</Badge>
            </div>
          )}

          <Button 
            onClick={handleUpload} 
            disabled={!file || uploading}
            className="w-full"
          >
            <Upload className="mr-2 h-4 w-4" />
            {uploading ? "Upload en cours..." : !file ? "Sélectionnez un fichier d'abord" : "Upload Document"}
          </Button>

          {uploadedDocId && (
            <Alert>
              <CheckCircle2 className="h-4 w-4" />
              <AlertDescription>
                Document uploadé avec succès: <strong>{uploadedDocId}</strong>
              </AlertDescription>
            </Alert>
          )}
        </CardContent>
      </Card>

      {/* Test Execution */}
      <Card>
        <CardHeader>
          <CardTitle>2️⃣ Exécution du Test Réel</CardTitle>
          <CardDescription>
            Lance le pipeline complet avec OCR réel et notifications
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button
            onClick={handleRunTest}
            disabled={!uploadedDocId || testing}
            size="lg"
            className="w-full"
          >
            <Play className="mr-2 h-5 w-5" />
            {testing ? "Test en cours..." : "Lancer le Test Patient Réel"}
          </Button>
        </CardContent>
      </Card>

      {/* Results */}
      {result && (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                {result.ocr_status === "success" ? (
                  <CheckCircle2 className="h-5 w-5 text-green-500" />
                ) : (
                  <XCircle className="h-5 w-5 text-red-500" />
                )}
                <CardTitle>Résultats du Test</CardTitle>
              </div>
              <Button
                onClick={() => exportTestReportToPDF(result)}
                variant="outline"
                size="sm"
                className="gap-2"
              >
                <FileDown className="h-4 w-4" />
                Exporter PDF
              </Button>
            </div>
            <CardDescription>{result.message}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Test ID</Label>
                <div className="font-mono text-sm">{result.test_id}</div>
              </div>
              <div>
                <Label>Latence Totale</Label>
                <div className="flex items-center gap-2">
                  <Clock className="h-4 w-4" />
                  {result.latency_ms}ms
                </div>
              </div>
              <div>
                <Label>Statut OCR</Label>
                <Badge variant={result.ocr_status === "success" ? "default" : "destructive"}>
                  {result.ocr_status}
                </Badge>
              </div>
              <div>
                <Label>Statut Notification</Label>
                <Badge variant={result.notification_status === "sent" ? "default" : "destructive"}>
                  {result.notification_status}
                </Badge>
              </div>
              <div>
                <Label>Archivage HDS</Label>
                <Badge variant={result.archived ? "default" : "outline"}>
                  {result.archived ? "✅ Archivé" : "❌ Non archivé"}
                </Badge>
              </div>
              <div>
                <Label>Consignes Détectées</Label>
                <div className="text-lg font-semibold">{result.consignes_detected.length}</div>
              </div>
            </div>

            {result.details && (
              <div className="space-y-2">
                <Label>Détails Techniques</Label>
                <div className="bg-muted p-4 rounded-md text-sm space-y-1">
                  <div>
                    <strong>Document ID:</strong> {result.details.doc_id}
                  </div>
                  <div>
                    <strong>Confiance OCR:</strong>{" "}
                    {(result.details.confidence * 100).toFixed(1)}%
                  </div>
                  <div>
                    <strong>Tests extraits:</strong> {result.details.tests_count}
                  </div>
                  <div>
                    <strong>Notifications envoyées:</strong>{" "}
                    {result.details.notifications_count}
                  </div>
                  <div>
                    <strong>Latence OCR:</strong> {result.details.ocr_latency_ms}ms
                  </div>
                  <div>
                    <strong>Latence Pipeline:</strong> {result.details.pipeline_latency_ms}ms
                  </div>
                  {result.details.archive_path && (
                    <div>
                      <strong>Archive:</strong> {result.details.archive_path}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Tests reconnus avec détails complets */}
            {result.details?.rules_output?.consignes_json?.tests_reconnus && (
              <RecognizedTestsDetails 
                tests={result.details.rules_output.consignes_json.tests_reconnus}
              />
            )}

            {/* Résumé des consignes */}
            {result.consignes_detected.length > 0 && (
              <div className="space-y-2">
                <Label>Résumé des Consignes ({result.consignes_detected.length})</Label>
                <ul className="list-disc list-inside space-y-1 text-sm text-muted-foreground">
                  {result.consignes_detected.map((consigne, i) => (
                    <li key={i}>{consigne}</li>
                  ))}
                </ul>
              </div>
            )}

            {result.errors && result.errors.length > 0 && (
              <Alert variant="destructive">
                <XCircle className="h-4 w-4" />
                <AlertDescription>
                  <strong>Erreurs détectées:</strong>
                  <ul className="list-disc list-inside mt-2">
                    {result.errors.map((error, i) => (
                      <li key={i}>{error}</li>
                    ))}
                  </ul>
                </AlertDescription>
              </Alert>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
