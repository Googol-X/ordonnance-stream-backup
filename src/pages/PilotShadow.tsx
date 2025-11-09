import { useState, useEffect, useCallback } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";
import { usePilotShadow, BatchDoc, OracleData } from "@/hooks/usePilotShadow";
import Papa from "papaparse";
import {
  Upload,
  PlayCircle,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Loader2,
  Download,
  Activity,
  Camera,
  Mail,
  MessageSquare,
  TrendingUp,
  Clock,
  Target,
  Shield,
  FileText
} from "lucide-react";

export default function PilotShadow() {
  const { toast } = useToast();
  const {
    loading,
    currentRun,
    recentRuns,
    error,
    startPilot,
    subscribeToRun,
    exportReport
  } = usePilotShadow();

  const [batchFiles, setBatchFiles] = useState<File[]>([]);
  const [oracleFile, setOracleFile] = useState<File | null>(null);
  const [oracleData, setOracleData] = useState<OracleData[] | null>(null);
  const [pilotName, setPilotName] = useState(`Pilot-${new Date().toISOString().split('T')[0]}`);

  // Subscribe to realtime updates when run starts
  useEffect(() => {
    if (currentRun && currentRun.final_status === 'RUNNING') {
      return subscribeToRun(currentRun.run_id);
    }
  }, [currentRun?.run_id, currentRun?.final_status]);

  // Handle batch file upload
  const handleBatchFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length > 50) {
      toast({
        title: "⚠️ Limite dépassée",
        description: "Maximum 50 fichiers par batch",
        variant: "destructive"
      });
      return;
    }
    setBatchFiles(files);
    toast({
      title: "✅ Fichiers chargés",
      description: `${files.length} fichier(s) prêt(s) pour le pilote`
    });
  };

  // Handle Oracle CSV upload
  const handleOracleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setOracleFile(file);

    try {
      const text = await file.text();
      
      // Parse CSV avec Papa Parse (gère les virgules dans les champs JSON)
      const parseResult = Papa.parse(text, {
        header: true,
        skipEmptyLines: true,
        quoteChar: '"',
        escapeChar: '"',
        dynamicTyping: false,
      });

      if (parseResult.errors.length > 0) {
        throw new Error(`Erreur parsing CSV: ${parseResult.errors[0].message}`);
      }

      const parsed: OracleData[] = [];
      const errors: string[] = [];

      // Traiter chaque ligne
      for (let i = 0; i < parseResult.data.length; i++) {
        const row: any = parseResult.data[i];
        const lineNum = i + 2; // +2 car header = ligne 1

        try {
          // 1. Valider doc_id
          const doc_id = row.doc_id?.trim();
          if (!doc_id) {
            errors.push(`Ligne ${lineNum}: doc_id manquant`);
            continue;
          }

          // 2. Parser tests_attendus
          let expected_tests: string[];
          try {
            expected_tests = tryJson(row.tests_attendus);
            if (!Array.isArray(expected_tests) || expected_tests.length === 0) {
              throw new Error("Doit être un tableau non-vide");
            }
          } catch (e: any) {
            errors.push(`Ligne ${lineNum} (${doc_id}): tests_attendus invalide - ${e.message}`);
            continue;
          }

          // 3. Parser consignes_attendues
          let expected_consignes: string[];
          try {
            expected_consignes = tryJson(row.consignes_attendues);
            if (!Array.isArray(expected_consignes) || expected_consignes.length === 0) {
              throw new Error("Doit être un tableau non-vide");
            }
          } catch (e: any) {
            errors.push(`Ligne ${lineNum} (${doc_id}): consignes_attendues invalide - ${e.message}`);
            continue;
          }

          // 4. Valider urgence_attendue (optionnel)
          const urgence = (row.urgence_attendue || "").trim().toUpperCase();
          const validUrgences = ["U0", "U1", "U2", "U3", ""];
          if (!validUrgences.includes(urgence)) {
            errors.push(`Ligne ${lineNum} (${doc_id}): urgence_attendue invalide "${urgence}"`);
            continue;
          }

          // 5. Ajouter à la liste
          parsed.push({
            doc_id,
            expected_tests,
            expected_consignes,
            expected_urgence: urgence || undefined,
          });

        } catch (error: any) {
          errors.push(`Ligne ${lineNum}: erreur inattendue - ${error.message}`);
        }
      }

      // Afficher les erreurs s'il y en a
      if (errors.length > 0) {
        toast({
          title: "⚠️ Erreurs de validation",
          description: errors.slice(0, 3).join("\n") + (errors.length > 3 ? `\n... et ${errors.length - 3} autres` : ""),
          variant: "destructive",
        });
      }

      // Si au moins un oracle valide
      if (parsed.length > 0) {
        setOracleData(parsed);
        toast({
          title: "✅ Oracle chargé",
          description: `${parsed.length} document(s) de référence${errors.length > 0 ? ` (${errors.length} erreur(s))` : ""}`,
        });
      } else if (errors.length > 0) {
        throw new Error("Aucun oracle valide dans le CSV");
      }

    } catch (err: any) {
      console.error('Error parsing Oracle CSV:', err);
      toast({
        title: "❌ Erreur",
        description: err.message || "Impossible de parser le CSV Oracle",
        variant: "destructive"
      });
    }
  };

  // Start pilot
  const handleStartPilot = async () => {
    if (batchFiles.length === 0) {
      toast({
        title: "⚠️ Aucun fichier",
        description: "Veuillez charger des fichiers pour le batch",
        variant: "destructive"
      });
      return;
    }

    try {
      // Assign sources evenly across channels
      const sources = ['camera', 'upload', 'email', 'whatsapp'];
      const batchDocs: BatchDoc[] = batchFiles.map((file, idx) => ({
        doc_id: `PILOT-${Date.now()}-${idx}`,
        source: sources[idx % sources.length],
        file
      }));

      await startPilot(batchDocs, oracleData || undefined, pilotName);

      toast({
        title: "🚀 Pilote lancé",
        description: "Exécution en cours avec suivi temps réel"
      });
    } catch (err: any) {
      toast({
        title: "❌ Erreur",
        description: err.message,
        variant: "destructive"
      });
    }
  };

  // Get status badge
  const getStatusBadge = (status?: string) => {
    if (status === 'PASS') {
      return <Badge className="bg-green-500"><CheckCircle2 className="h-3 w-3 mr-1" /> PASS</Badge>;
    }
    if (status === 'WARN') {
      return <Badge className="bg-orange-500"><AlertCircle className="h-3 w-3 mr-1" /> WARN</Badge>;
    }
    if (status === 'FAIL') {
      return <Badge variant="destructive"><XCircle className="h-3 w-3 mr-1" /> FAIL</Badge>;
    }
    if (status === 'RUNNING') {
      return <Badge variant="secondary"><Loader2 className="h-3 w-3 mr-1 animate-spin" /> RUNNING</Badge>;
    }
    return null;
  };

  // Channel icons
  // Utility function to parse JSON arrays from CSV
  function tryJson(v: any): string[] {
    if (Array.isArray(v)) return v;
    if (typeof v !== "string") throw new Error("Champ JSON vide ou invalide");
    const s = v.trim();
    if (s === "") throw new Error("Champ JSON vide");
    return JSON.parse(s);
  }

  const channelIcons = {
    camera: <Camera className="h-5 w-5" />,
    upload: <Upload className="h-5 w-5" />,
    email: <Mail className="h-5 w-5" />,
    whatsapp: <MessageSquare className="h-5 w-5" />
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-secondary to-background p-8">
      <div className="max-w-7xl mx-auto space-y-6">
        
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <Activity className="h-10 w-10 text-primary" />
            <div>
              <h1 className="text-3xl font-bold">🎯 Pilote Shadow Mode</h1>
              <p className="text-muted-foreground">
                Validation E2E batch avec comparaison Oracle métier (MOCK_OCR + DRY_RUN)
              </p>
            </div>
          </div>
          {currentRun && (
            <div className="flex items-center gap-2">
              {getStatusBadge(currentRun.final_status)}
              {currentRun.final_status !== 'RUNNING' && (
                <Button
                  onClick={() => exportReport(currentRun, 'json')}
                  variant="outline"
                  size="sm"
                >
                  <Download className="h-4 w-4 mr-2" />
                  Export JSON
                </Button>
              )}
            </div>
          )}
        </div>

        <Tabs defaultValue="setup" className="w-full">
          <TabsList className="grid w-full grid-cols-4">
            <TabsTrigger value="setup">📦 Setup</TabsTrigger>
            <TabsTrigger value="monitoring" disabled={!currentRun}>📊 Monitoring</TabsTrigger>
            <TabsTrigger value="kpis" disabled={!currentRun}>📈 KPIs</TabsTrigger>
            <TabsTrigger value="report" disabled={!currentRun || currentRun.final_status === 'RUNNING'}>
              📄 Rapport
            </TabsTrigger>
          </TabsList>

          {/* SETUP TAB */}
          <TabsContent value="setup" className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Configuration du pilote</CardTitle>
                <CardDescription>
                  Upload batch de documents (max 50) + Oracle CSV optionnel
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="space-y-2">
                  <Label htmlFor="pilot-name">Nom du pilote</Label>
                  <Input
                    id="pilot-name"
                    value={pilotName}
                    onChange={(e) => setPilotName(e.target.value)}
                    placeholder="Pilot-2025-01-15"
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="batch-files">📦 Batch Documents (PDF/JPG)</Label>
                  <Input
                    id="batch-files"
                    type="file"
                    multiple
                    accept=".pdf,.jpg,.jpeg,.png"
                    onChange={handleBatchFiles}
                  />
                  {batchFiles.length > 0 && (
                    <div className="text-sm text-muted-foreground mt-2">
                      ✅ {batchFiles.length} fichier(s) chargé(s)
                      <ul className="list-disc list-inside ml-4 mt-1">
                        {batchFiles.slice(0, 5).map((f, idx) => (
                          <li key={idx}>{f.name}</li>
                        ))}
                        {batchFiles.length > 5 && <li>... et {batchFiles.length - 5} autres</li>}
                      </ul>
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="oracle-csv">📊 Oracle CSV (optionnel)</Label>
                    <Button
                      variant="outline"
                      size="sm"
                      asChild
                    >
                      <a href="/oracles-test.csv" download="oracles-test.csv">
                        <Download className="h-4 w-4 mr-2" />
                        Télécharger exemple
                      </a>
                    </Button>
                  </div>
                  <Input
                    id="oracle-csv"
                    type="file"
                    accept=".csv"
                    onChange={handleOracleFile}
                  />
                  <p className="text-xs text-muted-foreground">
                    Format: doc_id, tests_attendus (JSON array), consignes_attendues (JSON array), urgence_attendue (U0/U1/U2/U3)
                  </p>
                  {oracleData && (
                    <div className="text-sm text-muted-foreground mt-2">
                      ✅ {oracleData.length} documents de référence Oracle
                    </div>
                  )}
                </div>

                {/* Oracle Preview Table */}
                {oracleData && oracleData.length > 0 && (
                  <Card className="mt-4">
                    <CardHeader>
                      <CardTitle className="text-lg">Aperçu des données Oracle</CardTitle>
                      <CardDescription>
                        {oracleData.length} document(s) de référence chargé(s)
                      </CardDescription>
                    </CardHeader>
                    <CardContent>
                      <div className="rounded-md border">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>Doc ID</TableHead>
                              <TableHead>Tests attendus</TableHead>
                              <TableHead>Consignes attendues</TableHead>
                              <TableHead>Urgence</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {oracleData.map((oracle, idx) => (
                              <TableRow key={idx}>
                                <TableCell className="font-medium">
                                  {oracle.doc_id}
                                </TableCell>
                                <TableCell>
                                  <div className="flex flex-wrap gap-1">
                                    {oracle.expected_tests.map((test, i) => (
                                      <Badge key={i} variant="secondary" className="text-xs">
                                        {test}
                                      </Badge>
                                    ))}
                                  </div>
                                </TableCell>
                                <TableCell>
                                  <ul className="text-sm space-y-1">
                                    {oracle.expected_consignes.map((consigne, i) => (
                                      <li key={i} className="text-muted-foreground">
                                        • {consigne}
                                      </li>
                                    ))}
                                  </ul>
                                </TableCell>
                                <TableCell>
                                  {oracle.expected_urgence ? (
                                    <Badge 
                                      variant={
                                        oracle.expected_urgence === 'U1' ? 'destructive' :
                                        oracle.expected_urgence === 'U2' ? 'default' :
                                        'secondary'
                                      }
                                    >
                                      {oracle.expected_urgence}
                                    </Badge>
                                  ) : (
                                    <span className="text-muted-foreground text-sm">-</span>
                                  )}
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                    </CardContent>
                  </Card>
                )}

                <Alert>
                  <Shield className="h-4 w-4" />
                  <AlertTitle>🔒 Mode Shadow</AlertTitle>
                  <AlertDescription>
                    <ul className="list-disc list-inside space-y-1 text-sm mt-2">
                      <li>MOCK_OCR activé (aucun coût Google Vision)</li>
                      <li>NOTIF_DRY_RUN (aucun SMS/Email réel)</li>
                      <li>Configs figées (DICT_v1.0, RULES_v1.0, SANITIZATION_v1.0)</li>
                      <li>Répartition automatique sur 4 canaux (camera/upload/email/whatsapp)</li>
                    </ul>
                  </AlertDescription>
                </Alert>

                <Button
                  onClick={handleStartPilot}
                  disabled={loading || batchFiles.length === 0}
                  className="w-full"
                  size="lg"
                >
                  {loading ? (
                    <>
                      <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                      Lancement en cours...
                    </>
                  ) : (
                    <>
                      <PlayCircle className="mr-2 h-5 w-5" />
                      Lancer le pilote shadow
                    </>
                  )}
                </Button>
              </CardContent>
            </Card>

            {/* Recent runs */}
            {recentRuns.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle>Runs récents</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-2">
                    {recentRuns.map((run) => (
                      <div
                        key={run.run_id}
                        className="flex items-center justify-between p-3 border rounded-lg hover:bg-accent/50 transition-colors"
                      >
                        <div className="flex-1">
                          <p className="font-semibold">{run.pilot_name}</p>
                          <p className="text-sm text-muted-foreground">
                            {new Date(run.started_at).toLocaleString('fr-FR')} • {run.batch_size} docs
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          {getStatusBadge(run.final_status)}
                          {run.pass_rate !== null && (
                            <Badge variant="outline">
                              {((run.pass_rate || 0) * 100).toFixed(0)}% pass
                            </Badge>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            )}
          </TabsContent>

          {/* MONITORING TAB */}
          <TabsContent value="monitoring" className="space-y-6">
            {currentRun && (
              <>
                {/* Progress */}
                <Card>
                  <CardHeader>
                    <CardTitle>Progression globale</CardTitle>
                    <CardDescription>
                      {currentRun.progress_pct}% • {currentRun.docs_processing.filter(d => d.status === 'DONE' || d.status === 'FAILED').length} / {currentRun.batch_size} documents traités
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <Progress value={currentRun.progress_pct} className="h-4" />
                  </CardContent>
                </Card>

                {/* Channel breakdown */}
                <div className="grid grid-cols-4 gap-4">
                  {['camera', 'upload', 'email', 'whatsapp'].map((channel) => {
                    const channelDocs = currentRun.docs_processing.filter(d => d.source === channel);
                    const doneDocs = channelDocs.filter(d => d.status === 'DONE' || d.status === 'REVIEW');
                    const failedDocs = channelDocs.filter(d => d.status === 'FAILED');
                    const processingDocs = channelDocs.filter(d => d.status === 'PROCESSING');

                    return (
                      <Card key={channel}>
                        <CardHeader className="pb-3">
                          <div className="flex items-center gap-2">
                            {channelIcons[channel as keyof typeof channelIcons]}
                            <CardTitle className="text-lg capitalize">{channel}</CardTitle>
                          </div>
                        </CardHeader>
                        <CardContent className="space-y-2">
                          <div className="flex justify-between text-sm">
                            <span className="text-muted-foreground">Total</span>
                            <span className="font-medium">{channelDocs.length}</span>
                          </div>
                          <div className="flex justify-between text-sm">
                            <span className="text-green-600">✓ Done</span>
                            <span className="font-medium">{doneDocs.length}</span>
                          </div>
                          <div className="flex justify-between text-sm">
                            <span className="text-red-600">✗ Failed</span>
                            <span className="font-medium">{failedDocs.length}</span>
                          </div>
                          <div className="flex justify-between text-sm">
                            <span className="text-blue-600">⟳ Processing</span>
                            <span className="font-medium">{processingDocs.length}</span>
                          </div>
                          <Progress 
                            value={(doneDocs.length / Math.max(channelDocs.length, 1)) * 100} 
                            className="h-2 mt-2"
                          />
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>

                {/* Document details */}
                <Card>
                  <CardHeader>
                    <CardTitle>Détails des documents</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-2 max-h-96 overflow-y-auto">
                      {currentRun.docs_processing.map((doc) => (
                        <div
                          key={doc.doc_id}
                          className="flex items-center justify-between p-3 border rounded-lg text-sm"
                        >
                          <div className="flex items-center gap-3 flex-1">
                            {channelIcons[doc.source as keyof typeof channelIcons]}
                            <span className="font-mono text-xs">{doc.doc_id}</span>
                          </div>
                          <div className="flex items-center gap-2">
                            {doc.status === 'DONE' && <Badge className="bg-green-500">Done</Badge>}
                            {doc.status === 'REVIEW' && <Badge className="bg-blue-500">Review</Badge>}
                            {doc.status === 'FAILED' && <Badge variant="destructive">Failed</Badge>}
                            {doc.status === 'PROCESSING' && (
                              <Badge variant="secondary">
                                <Loader2 className="h-3 w-3 mr-1 animate-spin" /> Processing
                              </Badge>
                            )}
                            {doc.status === 'PENDING' && <Badge variant="outline">Pending</Badge>}
                          </div>
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              </>
            )}
          </TabsContent>

          {/* KPIs TAB */}
          <TabsContent value="kpis" className="space-y-6">
            {currentRun && (
              <>
                <div className="grid grid-cols-3 gap-4">
                  <Card>
                    <CardHeader className="pb-3">
                      <div className="flex items-center gap-2">
                        <Target className="h-5 w-5 text-green-500" />
                        <CardTitle className="text-base">Pass Rate</CardTitle>
                      </div>
                    </CardHeader>
                    <CardContent>
                      <p className="text-3xl font-bold">
                        {currentRun.pass_rate !== null
                          ? `${((currentRun.pass_rate || 0) * 100).toFixed(1)}%`
                          : '—'}
                      </p>
                      <p className="text-xs text-muted-foreground mt-1">
                        Requis: 100% (4/4 canaux)
                      </p>
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader className="pb-3">
                      <div className="flex items-center gap-2">
                        <Clock className="h-5 w-5 text-blue-500" />
                        <CardTitle className="text-base">Latency P95</CardTitle>
                      </div>
                    </CardHeader>
                    <CardContent>
                      <p className="text-3xl font-bold">
                        {currentRun.latency_p95_ms !== null
                          ? `${(currentRun.latency_p95_ms / 1000).toFixed(1)}s`
                          : '—'}
                      </p>
                      <p className="text-xs text-muted-foreground mt-1">
                        Requis: &lt; 15s
                      </p>
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader className="pb-3">
                      <div className="flex items-center gap-2">
                        <TrendingUp className="h-5 w-5 text-purple-500" />
                        <CardTitle className="text-base">Avg Confidence</CardTitle>
                      </div>
                    </CardHeader>
                    <CardContent>
                      <p className="text-3xl font-bold">
                        {currentRun.avg_confidence !== null
                          ? `${((currentRun.avg_confidence || 0) * 100).toFixed(1)}%`
                          : '—'}
                      </p>
                      <p className="text-xs text-muted-foreground mt-1">
                        Requis: ≥ 75%
                      </p>
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader className="pb-3">
                      <div className="flex items-center gap-2">
                        <FileText className="h-5 w-5 text-orange-500" />
                        <CardTitle className="text-base">Consignes Count</CardTitle>
                      </div>
                    </CardHeader>
                    <CardContent>
                      <p className="text-3xl font-bold">
                        {currentRun.consignes_count_avg !== null
                          ? currentRun.consignes_count_avg.toFixed(1)
                          : '—'}
                      </p>
                      <p className="text-xs text-muted-foreground mt-1">
                        Requis: ≥ 2
                      </p>
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader className="pb-3">
                      <div className="flex items-center gap-2">
                        <Shield className="h-5 w-5 text-red-500" />
                        <CardTitle className="text-base">No PII Leaks</CardTitle>
                      </div>
                    </CardHeader>
                    <CardContent>
                      <p className="text-3xl font-bold">
                        {currentRun.no_pii_in_logs ? '✅' : '❌'}
                      </p>
                      <p className="text-xs text-muted-foreground mt-1">
                        Requis: true
                      </p>
                    </CardContent>
                  </Card>

                  {currentRun.oracle_provided && (
                    <Card>
                      <CardHeader className="pb-3">
                        <div className="flex items-center gap-2">
                          <Activity className="h-5 w-5 text-cyan-500" />
                          <CardTitle className="text-base">Oracle Accuracy</CardTitle>
                        </div>
                      </CardHeader>
                      <CardContent>
                        <p className="text-3xl font-bold">
                          {currentRun.oracle_accuracy_tests !== null && currentRun.oracle_accuracy_consignes !== null
                            ? `${(Math.min(currentRun.oracle_accuracy_tests, currentRun.oracle_accuracy_consignes) * 100).toFixed(1)}%`
                            : '—'}
                        </p>
                        <p className="text-xs text-muted-foreground mt-1">
                          Requis: ≥ 95% (écart ≤ 5%)
                        </p>
                      </CardContent>
                    </Card>
                  )}
                </div>

                {/* Oracle comparison */}
                {currentRun.oracle_provided && currentRun.oracle_details && (
                  <Card>
                    <CardHeader>
                      <CardTitle>Comparaison Oracle</CardTitle>
                      <CardDescription>
                        Écarts entre résultats détectés et attendus
                      </CardDescription>
                    </CardHeader>
                    <CardContent>
                      <div className="space-y-2 max-h-96 overflow-y-auto">
                        {currentRun.oracle_details.map((detail: any, idx: number) => (
                          <div key={idx} className="p-3 border rounded-lg">
                            <div className="flex items-center justify-between mb-2">
                              <span className="font-mono text-xs">{detail.doc_id}</span>
                              <div className="flex gap-2">
                                <Badge variant={detail.tests_accuracy >= 0.95 ? "default" : "destructive"}>
                                  Tests: {(detail.tests_accuracy * 100).toFixed(0)}%
                                </Badge>
                                <Badge variant={detail.consignes_accuracy >= 0.95 ? "default" : "destructive"}>
                                  Consignes: {(detail.consignes_accuracy * 100).toFixed(0)}%
                                </Badge>
                              </div>
                            </div>
                            <div className="grid grid-cols-2 gap-2 text-sm">
                              <div>
                                <p className="text-muted-foreground">Tests attendus: {detail.tests_expected}</p>
                                <p className="text-muted-foreground">Tests trouvés: {detail.tests_found}</p>
                                <p className="font-medium">Matchés: {detail.tests_matched}</p>
                              </div>
                              <div>
                                <p className="text-muted-foreground">Consignes attendues: {detail.consignes_expected}</p>
                                <p className="text-muted-foreground">Consignes trouvées: {detail.consignes_found}</p>
                                <p className="font-medium">Matchées: {detail.consignes_matched}</p>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </CardContent>
                  </Card>
                )}
              </>
            )}
          </TabsContent>

          {/* REPORT TAB */}
          <TabsContent value="report" className="space-y-6">
            {currentRun && currentRun.final_status !== 'RUNNING' && (
              <>
                {/* Go/No-Go Decision */}
                <Card>
                  <CardHeader>
                    <CardTitle>Décision Go/No-Go</CardTitle>
                    <CardDescription>
                      Évaluation automatique selon les critères de validation
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="flex items-center justify-center p-6 border-2 rounded-lg">
                      <div className="text-center">
                        {getStatusBadge(currentRun.final_status)}
                        <p className="text-2xl font-bold mt-2">{currentRun.final_status}</p>
                      </div>
                    </div>

                    {/* Criteria checklist */}
                    {currentRun.go_no_go_criteria && (
                      <div className="space-y-2">
                        <h3 className="font-semibold mb-3">Critères de validation:</h3>
                        {currentRun.go_no_go_criteria.map((criterion, idx) => (
                          <div
                            key={idx}
                            className="flex items-center justify-between p-3 border rounded-lg"
                          >
                            <div className="flex items-center gap-3">
                              {criterion.passed ? (
                                <CheckCircle2 className="h-5 w-5 text-green-500" />
                              ) : (
                                <XCircle className="h-5 w-5 text-red-500" />
                              )}
                              <span className="font-medium">{criterion.name}</span>
                            </div>
                            <div className="text-right text-sm">
                              <p className="font-medium">{criterion.actual_value}</p>
                              <p className="text-muted-foreground">Requis: {criterion.required_value}</p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Failure reasons */}
                    {currentRun.failure_reasons && currentRun.failure_reasons.length > 0 && (
                      <Alert variant="destructive">
                        <AlertCircle className="h-4 w-4" />
                        <AlertTitle>Motifs d'échec</AlertTitle>
                        <AlertDescription>
                          <ul className="list-disc list-inside space-y-1 mt-2">
                            {currentRun.failure_reasons.map((reason, idx) => (
                              <li key={idx}>{reason}</li>
                            ))}
                          </ul>
                        </AlertDescription>
                      </Alert>
                    )}
                  </CardContent>
                </Card>

                {/* Export */}
                <Card>
                  <CardHeader>
                    <CardTitle>Export du rapport</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <Button
                      onClick={() => exportReport(currentRun, 'json')}
                      className="w-full"
                    >
                      <Download className="mr-2 h-4 w-4" />
                      Télécharger rapport JSON complet
                    </Button>

                    <Alert>
                      <AlertDescription>
                        Le rapport JSON contient:
                        <ul className="list-disc list-inside mt-2 text-sm">
                          <li>Configs figées utilisées (DICT_v1.0, RULES_v1.0, SANITIZATION_v1.0)</li>
                          <li>KPIs globaux et par canal</li>
                          <li>Détails de comparaison Oracle (si fourni)</li>
                          <li>Critères Go/No-Go avec justifications</li>
                          <li>Résultats détaillés par document</li>
                        </ul>
                      </AlertDescription>
                    </Alert>
                  </CardContent>
                </Card>
              </>
            )}
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
