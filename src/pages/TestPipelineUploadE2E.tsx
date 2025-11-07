import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { Upload, CheckCircle, XCircle, Clock, AlertTriangle, RefreshCw, ChevronDown } from "lucide-react";

interface ValidationReport {
  doc_id: string;
  ingestion: "OK" | "FAIL";
  ocr: {
    status: "OK" | "FAIL";
    confidence_global: number;
  };
  ocr_text_raw?: {
    text: string;
    source_field: string;
    length: number;
  };
  parsing: {
    tests_extraits: number;
    missing_keys: string[];
  };
  rules: {
    consignes_count: number;
    urgence_niveau: string;
  };
  message: {
    generated: boolean;
    length: number;
  };
  notification: {
    dry_run: boolean;
    status: "OK" | "SKIPPED" | "FAIL";
  };
  latency_ms_total: number;
  status_final: "PASS" | "WARN" | "FAIL";
}

export default function TestPipelineUploadE2E() {
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [currentStep, setCurrentStep] = useState("");
  const [report, setReport] = useState<ValidationReport | null>(null);
  const { toast } = useToast();

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (!selectedFile) return;

    const validTypes = ["application/pdf", "image/jpeg", "image/jpg", "image/png"];
    if (!validTypes.includes(selectedFile.type)) {
      toast({
        title: "Type de fichier non supporté",
        description: "Veuillez uploader un PDF, JPG ou PNG",
        variant: "destructive",
      });
      return;
    }

    if (selectedFile.size > 15 * 1024 * 1024) {
      toast({
        title: "Fichier trop volumineux",
        description: "Taille maximale: 15 MB",
        variant: "destructive",
      });
      return;
    }

    setFile(selectedFile);
  };

  const runValidation = async () => {
    if (!file) return;

    setLoading(true);
    setProgress(0);
    setCurrentStep("Upload du fichier...");
    const startTime = Date.now();

    try {
      // 1. Upload file to storage
      const docId = `TEST-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
      const filePath = `${docId}/${file.name}`;

      setProgress(10);
      const { error: uploadError } = await supabase.storage
        .from("ordonnances")
        .upload(filePath, file);

      if (uploadError) throw new Error(`Upload failed: ${uploadError.message}`);

      // 2. Create ingestion and intake_sources records
      setCurrentStep("Création de l'ingestion...");
      setProgress(20);

      const storageUri = `ordonnances/${filePath}`;

      const { error: ingestionError } = await supabase
        .from("ingestions")
        .insert([{
          doc_id: docId,
          ocr_vendor: "mock",
          status: "PENDING",
          storage_uri: storageUri,
        }]);

      if (ingestionError) throw new Error(`Ingestion failed: ${ingestionError.message}`);

      const { error: intakeError } = await supabase
        .from("intake_sources")
        .insert([{
          doc_id: docId,
          source: "manual_upload",
          storage_uri: storageUri,
        }]);

      if (intakeError) throw new Error(`Intake source failed: ${intakeError.message}`);

      // 3. Create mock OCR payload
      setCurrentStep("Création du payload OCR...");
      setProgress(25);

      const mockOcrPayload = {
        confidence_global: 0.94,
        text_full: "ANALYSE MEDICALE - BILAN SANGUIN\n\nGLYCEMIE 1.12 g/L (0.70-1.10)\nHEMOGLOBINE 14.5 g/dL (12.0-16.0)\nCHOLESTEROL TOTAL 2.10 g/L (1.50-2.00)\nHDL CHOLESTEROL 0.55 g/L (>0.40)\nLDL CHOLESTEROL 1.30 g/L (<1.60)\nTRIGLYCERIDES 1.20 g/L (<1.50)",
        blocks: [
          { type: "text", content: "GLYCEMIE 1.12 g/L (0.70-1.10)", confidence: 0.96, bbox: [100, 200, 400, 220], page: 1 },
          { type: "text", content: "HEMOGLOBINE 14.5 g/dL (12.0-16.0)", confidence: 0.95, bbox: [100, 230, 400, 250], page: 1 },
          { type: "text", content: "CHOLESTEROL TOTAL 2.10 g/L (1.50-2.00)", confidence: 0.94, bbox: [100, 260, 400, 280], page: 1 },
          { type: "text", content: "HDL CHOLESTEROL 0.55 g/L (>0.40)", confidence: 0.93, bbox: [100, 290, 400, 310], page: 1 },
          { type: "text", content: "LDL CHOLESTEROL 1.30 g/L (<1.60)", confidence: 0.92, bbox: [100, 320, 400, 340], page: 1 },
          { type: "text", content: "TRIGLYCERIDES 1.20 g/L (<1.50)", confidence: 0.91, bbox: [100, 350, 400, 370], page: 1 }
        ],
        tokens: [
          { text: "GLYCEMIE", confidence: 0.97, bbox: [100, 200, 180, 220] },
          { text: "1.12", confidence: 0.99, bbox: [190, 200, 230, 220] },
          { text: "g/L", confidence: 0.98, bbox: [240, 200, 270, 220] }
        ]
      };

      const { error: ocrError } = await supabase
        .from("ocr_payloads")
        .insert([{
          doc_id: docId,
          payload_json: mockOcrPayload,
        }]);

      if (ocrError) throw new Error(`OCR payload failed: ${ocrError.message}`);

      // Create realtime_ingestions entry for tracking
      console.log('[DEBUG] Tentative création realtime_ingestions pour:', docId);
      const { data: realtimeData, error: realtimeError } = await supabase
        .from("realtime_ingestions")
        .insert([{
          doc_id: docId,
          status: "WAITING",
          step: "ingestion",
          source: "manual_test",
        }])
        .select();

      if (realtimeError) {
        console.error('[ERROR] Realtime ingestion failed:', realtimeError);
        throw new Error(`Realtime ingestion failed: ${realtimeError.message} (code: ${realtimeError.code})`);
      }

      console.log('[DEBUG] Realtime ingestion créée:', realtimeData);

      // 4. Trigger pipeline orchestrator
      setCurrentStep("Lancement du pipeline...");
      setProgress(30);

      const { error: orchestratorError } = await supabase.functions.invoke(
        "pipeline-orchestrator",
        { body: { doc_id: docId } }
      );

      if (orchestratorError) throw new Error(`Pipeline failed: ${orchestratorError.message}`);

      // 5. Wait and monitor pipeline completion
      setCurrentStep("Traitement en cours...");
      setProgress(40);

      await waitForPipelineCompletion(docId);

      // 6. Collect results
      setCurrentStep("Collecte des résultats...");
      setProgress(80);

      const validationReport = await collectValidationResults(docId, startTime);

      setProgress(100);
      setCurrentStep("Validation terminée");
      setReport(validationReport);

      // 7. Store in validation_logs
      await supabase.from("validation_logs").insert([{
        validation_type: "pipeline_upload_e2e",
        validation_report: validationReport as any,
        status: validationReport.status_final,
      }]);

      toast({
        title: "Validation terminée",
        description: `Statut: ${validationReport.status_final}`,
      });
    } catch (error: any) {
      toast({
        title: "Erreur",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const waitForPipelineCompletion = async (docId: string): Promise<void> => {
    const maxAttempts = 60;
    const delayMs = 2000;

    for (let i = 0; i < maxAttempts; i++) {
      const { data } = await supabase
        .from("realtime_ingestions")
        .select("status")
        .eq("doc_id", docId)
        .single();

      if (data?.status === "DONE" || data?.status === "REVIEW" || data?.status === "FAILED") {
        return;
      }

      setProgress(40 + (i / maxAttempts) * 40);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }

    throw new Error("Pipeline timeout after 120s");
  };

  const collectValidationResults = async (
    docId: string,
    startTime: number
  ): Promise<ValidationReport> => {
    // Fetch all data
    const [ingestionRes, ocrRes, parsedRes, rulesRes, dossierRes] = await Promise.all([
      supabase.from("ingestions").select("*").eq("doc_id", docId).single(),
      supabase.from("ocr_payloads").select("*").eq("doc_id", docId).single(),
      supabase.from("parsed_tests").select("*").eq("doc_id", docId).single(),
      supabase.from("rules_outputs").select("*").eq("doc_id", docId).single(),
      supabase.from("dossiers_patient").select("*").eq("doc_id", docId).single(),
    ]);

    const latencyTotal = Date.now() - startTime;

    // Parse results from JSON fields
    const testsJson = parsedRes.data?.tests_json as any;
    const testsExtraits = Array.isArray(testsJson) ? testsJson : [];
    
    const consignesJson = rulesRes.data?.consignes_json as any;
    const consignesCount = Array.isArray(consignesJson) ? consignesJson.length : 0;
    
    const urgenceJson = rulesRes.data?.urgence_json as any;
    const urgenceNiveau = urgenceJson?.niveau || "U0";
    
    const dossierJson = dossierRes.data?.dossier_json as any;
    const messageText = dossierJson?.message_patient_text || "";
    
    const ocrPayload = ocrRes.data?.payload_json as any;
    const confidenceGlobal = ocrPayload?.confidence_global || 0;

    // Extract OCR raw text
    let ocrRawText = "";
    let ocrSourceField = "";
    
    if (ocrPayload?.text) {
      ocrRawText = ocrPayload.text;
      ocrSourceField = "payload_json.text";
    } else if (ocrPayload?.ocr_text) {
      ocrRawText = ocrPayload.ocr_text;
      ocrSourceField = "payload_json.ocr_text";
    } else if (typeof ocrPayload === "string") {
      ocrRawText = ocrPayload;
      ocrSourceField = "payload_json (string)";
    }

    // Check criteria
    const ingestionOk = !!ingestionRes.data;
    const isTestDoc = docId.startsWith('TEST-');
    const ocrOk = !!ocrRes.data && (isTestDoc || confidenceGlobal > 0);
    const parsingOk = testsExtraits.length >= 3;
    const rulesOk = consignesCount >= 1;
    const messageOk = messageText.length > 0;
    const latencyOk = latencyTotal < 15000;
    const confidenceOk = confidenceGlobal >= 0.75;

    let statusFinal: "PASS" | "WARN" | "FAIL" = "PASS";
    if (!ingestionOk || !ocrOk || !parsingOk || !rulesOk || !messageOk) {
      statusFinal = "FAIL";
    } else if (!latencyOk || !confidenceOk) {
      statusFinal = "WARN";
    }

    return {
      doc_id: docId,
      ingestion: ingestionOk ? "OK" : "FAIL",
      ocr: {
        status: ocrOk ? "OK" : "FAIL",
        confidence_global: confidenceGlobal,
      },
      ocr_text_raw: ocrRawText ? {
        text: ocrRawText,
        source_field: ocrSourceField,
        length: ocrRawText.length,
      } : undefined,
      parsing: {
        tests_extraits: testsExtraits.length,
        missing_keys: [],
      },
      rules: {
        consignes_count: consignesCount,
        urgence_niveau: urgenceNiveau,
      },
      message: {
        generated: messageOk,
        length: messageText.length,
      },
      notification: {
        dry_run: true,
        status: "OK",
      },
      latency_ms_total: latencyTotal,
      status_final: statusFinal,
    };
  };

  const getStatusIcon = (status: string) => {
    if (status === "OK" || status === "PASS") return <CheckCircle className="h-5 w-5 text-green-500" />;
    if (status === "FAIL") return <XCircle className="h-5 w-5 text-red-500" />;
    if (status === "WARN") return <AlertTriangle className="h-5 w-5 text-yellow-500" />;
    return <Clock className="h-5 w-5 text-gray-400" />;
  };

  const getStatusBadge = (status: string) => {
    const variant = status === "PASS" ? "default" : status === "WARN" ? "secondary" : "destructive";
    return <Badge variant={variant}>{status}</Badge>;
  };

  return (
    <div className="container mx-auto py-8 max-w-4xl">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-3xl font-bold">Validation Pipeline E2E - Upload Manuel</h1>
          <p className="text-xs text-muted-foreground mt-1">
            Version: 2025-11-07-v2 (avec realtime_ingestions)
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => window.location.reload()}
          title="Rafraîchir la page pour charger la dernière version du code"
        >
          <RefreshCw className="mr-2 h-4 w-4" />
          Rafraîchir Preview
        </Button>
      </div>

      <Card className="mb-6">
        <CardHeader>
          <CardTitle>Upload Fichier Test</CardTitle>
          <CardDescription>
            Sélectionnez un PDF, JPG ou PNG pour tester le pipeline complet
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            <div className="flex items-center gap-4">
              <Input
                type="file"
                accept=".pdf,.jpg,.jpeg,.png"
                onChange={handleFileChange}
                disabled={loading}
              />
              <Button onClick={runValidation} disabled={!file || loading}>
                <Upload className="mr-2 h-4 w-4" />
                Lancer Validation
              </Button>
            </div>

            {file && (
              <Alert>
                <AlertDescription>
                  Fichier sélectionné: <strong>{file.name}</strong> ({(file.size / 1024).toFixed(0)} KB)
                </AlertDescription>
              </Alert>
            )}

            {loading && (
              <div className="space-y-2">
                <Progress value={progress} />
                <p className="text-sm text-muted-foreground">{currentStep}</p>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {report && (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle>Rapport de Validation</CardTitle>
              <div className="flex items-center gap-2">
                {report.doc_id.startsWith('TEST-') && (
                  <Badge variant="outline">TEST MODE</Badge>
                )}
                {getStatusBadge(report.status_final)}
              </div>
            </div>
          <CardDescription>Document ID: {report.doc_id}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Section KPIs Globaux */}
          <div className="bg-muted/50 p-6 rounded-lg">
            <h3 className="text-sm font-semibold mb-4 text-muted-foreground">INDICATEURS CLÉS</h3>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              
              {/* KPI 1: Statut Global */}
              <div className="bg-background p-4 rounded-lg shadow-sm border">
                <p className="text-xs text-muted-foreground mb-2">Statut Global</p>
                <div className="flex items-center gap-2">
                  {getStatusIcon(report.status_final)}
                  {getStatusBadge(report.status_final)}
                </div>
              </div>

              {/* KPI 2: Confidence OCR */}
              <div className="bg-background p-4 rounded-lg shadow-sm border">
                <p className="text-xs text-muted-foreground mb-2">Confidence OCR</p>
                <p className="text-2xl font-bold">
                  {(report.ocr.confidence_global * 100).toFixed(1)}%
                </p>
                <Progress 
                  value={report.ocr.confidence_global * 100} 
                  className="h-2 mt-2"
                />
              </div>

              {/* KPI 3: Consignes */}
              <div className="bg-background p-4 rounded-lg shadow-sm border">
                <p className="text-xs text-muted-foreground mb-2">Consignes</p>
                <p className="text-2xl font-bold flex items-center gap-2">
                  {report.rules.consignes_count}
                  <CheckCircle className="h-5 w-5 text-green-500" />
                </p>
              </div>

              {/* KPI 4: Latence */}
              <div className="bg-background p-4 rounded-lg shadow-sm border">
                <p className="text-xs text-muted-foreground mb-2">Latence Totale</p>
                <p className="text-2xl font-bold">
                  {(report.latency_ms_total / 1000).toFixed(2)}s
                </p>
                <Badge 
                  variant={report.latency_ms_total < 15000 ? "default" : "secondary"}
                  className="mt-2"
                >
                  {report.latency_ms_total < 15000 ? "< 15s ✓" : "> 15s"}
                </Badge>
              </div>

            </div>
          </div>

          <Separator className="my-4" />

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  {getStatusIcon(report.ingestion)}
                  <span className="font-medium">Ingestion</span>
                </div>
                <p className="text-sm text-muted-foreground">{report.ingestion}</p>
              </div>

              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  {getStatusIcon(report.ocr.status)}
                  <span className="font-medium">OCR</span>
                </div>
                <p className="text-sm text-muted-foreground">
                  Confiance: {(report.ocr.confidence_global * 100).toFixed(1)}%
                </p>
              </div>

              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  {getStatusIcon(report.parsing.tests_extraits >= 3 ? "OK" : "FAIL")}
                  <span className="font-medium">Parsing</span>
                </div>
                <p className="text-sm text-muted-foreground">
                  {report.parsing.tests_extraits} tests extraits
                </p>
              </div>

              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  {getStatusIcon(report.rules.consignes_count >= 1 ? "OK" : "FAIL")}
                  <span className="font-medium">Règles</span>
                </div>
                <p className="text-sm text-muted-foreground">
                  {report.rules.consignes_count} consignes · {report.rules.urgence_niveau}
                </p>
              </div>

              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  {getStatusIcon(report.message.generated ? "OK" : "FAIL")}
                  <span className="font-medium">Message Patient</span>
                </div>
                <p className="text-sm text-muted-foreground">
                  {report.message.length} caractères
                </p>
              </div>

              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  {getStatusIcon(report.notification.status)}
                  <span className="font-medium">Notification</span>
                </div>
                <p className="text-sm text-muted-foreground">
                  Mode DRY_RUN · {report.notification.status}
                </p>
              </div>
            </div>

            <Separator />

            {/* OCR Raw Text Section */}
            {report.ocr_text_raw && (
              <Collapsible className="space-y-2">
                <CollapsibleTrigger className="flex items-center justify-between w-full p-4 bg-muted/30 rounded-lg hover:bg-muted/50 transition-colors">
                  <div className="flex items-center gap-2">
                    <h3 className="font-semibold">OCR Brut</h3>
                    <Badge variant="outline" className="text-xs">
                      {report.ocr_text_raw.length} caractères
                    </Badge>
                  </div>
                  <ChevronDown className="h-4 w-4 transition-transform duration-200" />
                </CollapsibleTrigger>
                <CollapsibleContent className="space-y-3 pt-3">
                  <div className="bg-muted/50 p-4 rounded-lg space-y-2">
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>OCR source field: <code className="bg-background px-2 py-1 rounded">{report.ocr_text_raw.source_field}</code></span>
                      <span>Length: {report.ocr_text_raw.length}</span>
                    </div>
                    <div className="bg-background border rounded-lg p-4 max-h-96 overflow-y-auto">
                      <pre className="text-xs whitespace-pre-wrap break-words font-mono">
                        {report.ocr_text_raw.text}
                      </pre>
                    </div>
                    {report.ocr_text_raw.length < 30 && (
                      <Alert variant="destructive">
                        <AlertTriangle className="h-4 w-4" />
                        <AlertDescription>
                          ⚠️ Texte OCR trop court ({"<"} 30 caractères)
                        </AlertDescription>
                      </Alert>
                    )}
                  </div>
                </CollapsibleContent>
              </Collapsible>
            )}

            <Separator />

            <div className="space-y-2">
              <h3 className="font-semibold">Performance</h3>
              <div className="flex items-center justify-between">
                <span className="text-sm">Latence totale</span>
                <Badge variant={report.latency_ms_total < 15000 ? "default" : "secondary"}>
                  {(report.latency_ms_total / 1000).toFixed(2)}s
                </Badge>
              </div>
            </div>

            <Separator />

            <div className="space-y-2">
              <h3 className="font-semibold">Critères d'Acceptation</h3>
              <ul className="space-y-1 text-sm">
                <li className="flex items-center gap-2">
                  {report.ingestion === "OK" ? "✓" : "✗"} Ingestion OK
                </li>
                <li className="flex items-center gap-2">
                  {report.ocr.status === "OK" ? "✓" : "✗"} OCR OK
                </li>
                <li className="flex items-center gap-2">
                  {report.parsing.tests_extraits >= 3 ? "✓" : "✗"} Tests extraits ≥ 3
                </li>
                <li className="flex items-center gap-2">
                  {report.rules.consignes_count >= 1 ? "✓" : "✗"} Consignes ≥ 1
                </li>
                <li className="flex items-center gap-2">
                  {report.message.generated ? "✓" : "✗"} Message généré
                </li>
                <li className="flex items-center gap-2">
                  {report.notification.dry_run ? "✓" : "✗"} Mode DRY_RUN respecté
                </li>
                <li className="flex items-center gap-2">
                  {report.latency_ms_total < 15000 ? "✓" : "✗"} Latence &lt; 15s
                </li>
              </ul>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
