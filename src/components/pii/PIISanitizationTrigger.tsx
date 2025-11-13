import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { ShieldAlert, Play, TestTube2, CheckCircle2, XCircle, AlertTriangle, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

interface TableReport {
  table: string;
  total_rows: number;
  rows_with_pii: number;
  rows_sanitized: number;
  fields_affected: string[];
  errors: number;
}

interface SanitizationResult {
  success: boolean;
  dry_run: boolean;
  summary: {
    tables_processed: number;
    total_rows_scanned: number;
    rows_with_pii_detected: number;
    rows_sanitized: number;
    total_errors: number;
  };
  tables: TableReport[];
  timestamp: string;
  duration_ms: number;
}

export function PIISanitizationTrigger() {
  const [loading, setLoading] = useState(false);
  const [showResults, setShowResults] = useState(false);
  const [results, setResults] = useState<SanitizationResult | null>(null);
  const [progress, setProgress] = useState(0);

  const handleSanitization = async (dryRun: boolean) => {
    try {
      setLoading(true);
      setProgress(10);
      
      const mode = dryRun ? "Analyse" : "Sanitisation d'urgence";
      toast.info(`🔍 ${mode} en cours...`);

      // Get the current session for authentication
      const { data: { session } } = await supabase.auth.getSession();
      
      if (!session) {
        throw new Error("Vous devez être connecté pour effectuer cette opération");
      }

      setProgress(30);

      const { data, error } = await supabase.functions.invoke('pii-emergency-sanitization', {
        body: { 
          dry_run: dryRun,
          tables: ["notifications_log", "patients", "dossiers_patient", "pipeline_events", "audit_logs"]
        },
        headers: {
          Authorization: `Bearer ${session.access_token}`
        }
      });

      setProgress(80);

      if (error) throw error;

      setProgress(100);
      setResults(data);
      setShowResults(true);

      if (dryRun) {
        toast.success(`🔍 Analyse terminée: ${data.summary.rows_with_pii_detected} lignes avec PII détectées`);
      } else {
        toast.success(`✅ Sanitisation réussie: ${data.summary.rows_sanitized} lignes sanitisées`);
      }
    } catch (err: any) {
      console.error('Sanitization error:', err);
      toast.error(`Erreur: ${err.message || "Une erreur est survenue"}`);
    } finally {
      setLoading(false);
      setTimeout(() => setProgress(0), 500);
    }
  };

  const getSeverityColor = (percentage: number) => {
    if (percentage === 0) return "text-green-600";
    if (percentage < 5) return "text-yellow-600";
    if (percentage < 15) return "text-orange-600";
    return "text-destructive";
  };

  return (
    <>
      <Card className="border-amber-200 bg-amber-50/50 dark:bg-amber-950/10">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldAlert className="h-5 w-5 text-amber-600" />
            Sanitisation PII d'urgence
          </CardTitle>
          <CardDescription>
            Détecte et sanitise les données PII exposées dans les logs et tables système
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {loading && (
            <div className="space-y-2">
              <Progress value={progress} className="h-2" />
              <p className="text-sm text-muted-foreground text-center">
                Traitement en cours... {progress}%
              </p>
            </div>
          )}

          <Alert>
            <AlertTriangle className="h-4 w-4" />
            <AlertTitle>Mode de test recommandé</AlertTitle>
            <AlertDescription>
              Effectuez d'abord une analyse à blanc pour identifier les fuites PII sans modifier les données.
            </AlertDescription>
          </Alert>

          <div className="flex gap-3">
            <Button
              onClick={() => handleSanitization(true)}
              disabled={loading}
              variant="outline"
              className="flex-1"
            >
              {loading ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <TestTube2 className="mr-2 h-4 w-4" />
              )}
              Analyse à blanc
            </Button>
            
            <Button
              onClick={() => handleSanitization(false)}
              disabled={loading}
              variant="destructive"
              className="flex-1"
            >
              {loading ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Play className="mr-2 h-4 w-4" />
              )}
              Sanitiser maintenant
            </Button>
          </div>
        </CardContent>
      </Card>

      <Dialog open={showResults} onOpenChange={setShowResults}>
        <DialogContent className="max-w-3xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {results?.dry_run ? (
                <>
                  <TestTube2 className="h-5 w-5" />
                  Résultats de l'analyse
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-5 w-5 text-green-600" />
                  Sanitisation terminée
                </>
              )}
            </DialogTitle>
            <DialogDescription>
              Exécuté le {results?.timestamp && new Date(results.timestamp).toLocaleString('fr-FR')}
              {' • '}Durée: {results?.duration_ms}ms
            </DialogDescription>
          </DialogHeader>

          {results && (
            <div className="space-y-6">
              {/* Summary */}
              <div className="grid grid-cols-2 gap-4">
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-sm font-medium">Tables scannées</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="text-2xl font-bold">{results.summary.tables_processed}</div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-sm font-medium">Lignes analysées</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="text-2xl font-bold">{results.summary.total_rows_scanned.toLocaleString()}</div>
                  </CardContent>
                </Card>

                <Card className={results.summary.rows_with_pii_detected > 0 ? "border-amber-200" : ""}>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-sm font-medium">PII détectées</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className={`text-2xl font-bold ${getSeverityColor(
                      (results.summary.rows_with_pii_detected / results.summary.total_rows_scanned) * 100
                    )}`}>
                      {results.summary.rows_with_pii_detected}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {((results.summary.rows_with_pii_detected / results.summary.total_rows_scanned) * 100).toFixed(2)}% des lignes
                    </p>
                  </CardContent>
                </Card>

                <Card className={results.summary.rows_sanitized > 0 ? "border-green-200" : ""}>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-sm font-medium">Lignes sanitisées</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="text-2xl font-bold text-green-600">{results.summary.rows_sanitized}</div>
                  </CardContent>
                </Card>
              </div>

              {/* Errors */}
              {results.summary.total_errors > 0 && (
                <Alert variant="destructive">
                  <XCircle className="h-4 w-4" />
                  <AlertTitle>Erreurs détectées</AlertTitle>
                  <AlertDescription>
                    {results.summary.total_errors} erreur(s) rencontrée(s) pendant le traitement
                  </AlertDescription>
                </Alert>
              )}

              {/* Table Details */}
              <div>
                <h3 className="font-semibold mb-3">Détails par table</h3>
                <Accordion type="single" collapsible className="w-full">
                  {results.tables.map((table, idx) => (
                    <AccordionItem key={idx} value={`table-${idx}`}>
                      <AccordionTrigger className="hover:no-underline">
                        <div className="flex items-center justify-between w-full pr-4">
                          <span className="font-mono text-sm">{table.table}</span>
                          <div className="flex items-center gap-2">
                            {table.rows_with_pii > 0 ? (
                              <Badge variant="destructive" className="ml-2">
                                {table.rows_with_pii} PII
                              </Badge>
                            ) : (
                              <Badge variant="outline" className="ml-2 bg-green-50">
                                <CheckCircle2 className="h-3 w-3 mr-1 text-green-600" />
                                Propre
                              </Badge>
                            )}
                          </div>
                        </div>
                      </AccordionTrigger>
                      <AccordionContent>
                        <div className="space-y-2 pt-2">
                          <div className="grid grid-cols-2 gap-4 text-sm">
                            <div>
                              <span className="text-muted-foreground">Total:</span>
                              <span className="ml-2 font-semibold">{table.total_rows}</span>
                            </div>
                            <div>
                              <span className="text-muted-foreground">Avec PII:</span>
                              <span className="ml-2 font-semibold text-amber-600">{table.rows_with_pii}</span>
                            </div>
                            <div>
                              <span className="text-muted-foreground">Sanitisées:</span>
                              <span className="ml-2 font-semibold text-green-600">{table.rows_sanitized}</span>
                            </div>
                            <div>
                              <span className="text-muted-foreground">Erreurs:</span>
                              <span className="ml-2 font-semibold text-destructive">{table.errors}</span>
                            </div>
                          </div>
                          
                          {table.fields_affected.length > 0 && (
                            <div className="mt-3">
                              <p className="text-sm text-muted-foreground mb-1">Champs affectés:</p>
                              <div className="flex flex-wrap gap-1">
                                {table.fields_affected.map((field, i) => (
                                  <Badge key={i} variant="outline" className="font-mono text-xs">
                                    {field}
                                  </Badge>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      </AccordionContent>
                    </AccordionItem>
                  ))}
                </Accordion>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
