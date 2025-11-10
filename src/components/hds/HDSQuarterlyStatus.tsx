import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Calendar, Play, AlertTriangle, CheckCircle2, XCircle, FileJson } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { useState } from "react";
import { AuditMetricsChart } from "./AuditMetricsChart";
import { Separator } from "@/components/ui/separator";

interface AuditResult {
  success: boolean;
  period: string;
  score: number;
  status: string;
  report_id: string;
  archive_path: string;
  alert_created: boolean;
  message: string;
  metrics?: {
    pii_rate: number;
    archivage_active: boolean;
    cron_rate: number;
    critical_alerts: number;
    error_rate: number;
  };
}

export const HDSQuarterlyStatus = () => {
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<AuditResult | null>(null);
  const [showResults, setShowResults] = useState(false);
  const { toast } = useToast();

  const runQuarterlyCheck = async () => {
    setRunning(true);
    setResult(null);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      
      const { data, error } = await supabase.functions.invoke("audit-hds-quarterly-check", {
        body: { triggered_by: "manual" },
      });

      if (error) throw error;

      setResult(data as AuditResult);
      setShowResults(true);

      // Record manual run
      await supabase.from("hds_audit_manual_runs").insert({
        executed_by: user?.id,
        score: data.score,
        status: data.status,
        report_id: data.report_id,
        archive_path: data.archive_path,
        pii_rate: data.metrics?.pii_rate || null,
        cron_rate: data.metrics?.cron_rate || null,
        alert_count: data.metrics?.critical_alerts || 0,
        error_rate: data.metrics?.error_rate || null,
      });

      toast({
        title: "Audit trimestriel complété",
        description: `Score: ${data.score}/100 - Status: ${data.status}`,
      });
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Erreur lors de l'audit",
        description: error.message,
      });
    } finally {
      setRunning(false);
    }
  };

  const getStatusColor = (status: string) => {
    if (status === "HDS_COMPLIANT") return "bg-green-500/10 text-green-500 border-green-500/20";
    if (status === "HDS_WARNING") return "bg-yellow-500/10 text-yellow-500 border-yellow-500/20";
    return "bg-red-500/10 text-red-500 border-red-500/20";
  };

  const getScoreColor = (score: number) => {
    if (score >= 90) return "text-green-500";
    if (score >= 70) return "text-yellow-500";
    return "text-red-500";
  };

  const getNextQuarterDate = () => {
    const now = new Date();
    const month = now.getMonth();
    const year = now.getFullYear();
    
    let nextQuarter;
    if (month < 3) nextQuarter = new Date(year, 3, 1);
    else if (month < 6) nextQuarter = new Date(year, 6, 1);
    else if (month < 9) nextQuarter = new Date(year, 9, 1);
    else nextQuarter = new Date(year + 1, 0, 1);

    return nextQuarter.toLocaleDateString("fr-FR", {
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Calendar className="h-5 w-5" />
          Audit Trimestriel Automatique
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-start gap-3 p-4 bg-muted/30 rounded-lg border">
          <CheckCircle2 className="h-5 w-5 text-green-500 mt-0.5" />
          <div className="flex-1">
            <p className="font-semibold">Cron Job Actif</p>
            <p className="text-sm text-muted-foreground">
              Planifié tous les trimestres (1er janvier, avril, juillet, octobre à 03h00 UTC)
            </p>
          </div>
          <Badge className="bg-green-500/10 text-green-500 border-green-500/20">
            Actif
          </Badge>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">Prochaine exécution</span>
            <span className="font-semibold">{getNextQuarterDate()}</span>
          </div>
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">Fréquence</span>
            <span className="font-semibold">Tous les 90 jours</span>
          </div>
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">Archive</span>
            <span className="font-semibold">hds-archive/YYYY/QX/</span>
          </div>
        </div>

        <div className="pt-4 border-t space-y-3">
          <h4 className="text-sm font-semibold">Critères de conformité</h4>
          <div className="grid gap-2">
            <div className="flex items-center gap-2 text-sm">
              <CheckCircle2 className="h-4 w-4 text-green-500" />
              <span>PII sanitized ≥ 99%</span>
            </div>
            <div className="flex items-center gap-2 text-sm">
              <CheckCircle2 className="h-4 w-4 text-green-500" />
              <span>Archivage actif</span>
            </div>
            <div className="flex items-center gap-2 text-sm">
              <CheckCircle2 className="h-4 w-4 text-green-500" />
              <span>Cron success rate ≥ 95%</span>
            </div>
            <div className="flex items-center gap-2 text-sm">
              <CheckCircle2 className="h-4 w-4 text-green-500" />
              <span>Alertes critiques = 0</span>
            </div>
            <div className="flex items-center gap-2 text-sm">
              <CheckCircle2 className="h-4 w-4 text-green-500" />
              <span>Audit errors ≤ 1%</span>
            </div>
          </div>
        </div>

        <div className="pt-4 border-t">
          <div className="flex items-start gap-2 p-3 bg-yellow-500/10 rounded-lg border border-yellow-500/20 mb-3">
            <AlertTriangle className="h-4 w-4 text-yellow-500 mt-0.5" />
            <p className="text-xs text-yellow-600 dark:text-yellow-400">
              Alerte automatique créée si score &lt; 90
            </p>
          </div>
          
          <Button 
            onClick={runQuarterlyCheck} 
            disabled={running}
            className="w-full"
          >
            <Play className="h-4 w-4 mr-2" />
            {running ? "Exécution en cours..." : "Exécuter l'audit maintenant"}
          </Button>
          <p className="text-xs text-muted-foreground text-center mt-2">
            Test manuel de l'audit trimestriel
          </p>
        </div>
      </CardContent>

      {/* Results Dialog */}
      <Dialog open={showResults} onOpenChange={setShowResults}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {result && result.score >= 90 ? (
                <CheckCircle2 className="h-6 w-6 text-green-500" />
              ) : (
                <XCircle className="h-6 w-6 text-red-500" />
              )}
              Résultats de l'audit trimestriel
            </DialogTitle>
            <DialogDescription>
              {result?.message}
            </DialogDescription>
          </DialogHeader>

          {result && (
            <div className="space-y-4">
              {/* Metrics Chart */}
              {result.metrics && (
                <>
                  <AuditMetricsChart metrics={result.metrics} />
                  <Separator />
                </>
              )}

              {/* Score Summary */}
              <div className="grid gap-4 md:grid-cols-3">
                <div className="p-4 bg-muted/30 rounded-lg border">
                  <p className="text-sm text-muted-foreground mb-1">Score</p>
                  <p className={`text-3xl font-bold ${getScoreColor(result.score)}`}>
                    {result.score}/100
                  </p>
                </div>
                <div className="p-4 bg-muted/30 rounded-lg border">
                  <p className="text-sm text-muted-foreground mb-1">Statut</p>
                  <Badge className={getStatusColor(result.status)}>
                    {result.status}
                  </Badge>
                </div>
                <div className="p-4 bg-muted/30 rounded-lg border">
                  <p className="text-sm text-muted-foreground mb-1">Période</p>
                  <p className="text-xl font-semibold">{result.period}</p>
                </div>
              </div>

              {/* Alert Status */}
              {result.alert_created && (
                <div className="flex items-start gap-3 p-4 bg-red-500/10 rounded-lg border border-red-500/20">
                  <AlertTriangle className="h-5 w-5 text-red-500 mt-0.5" />
                  <div>
                    <p className="font-semibold text-red-600 dark:text-red-400">
                      Alerte créée
                    </p>
                    <p className="text-sm text-red-600 dark:text-red-400">
                      Le score est inférieur au seuil de conformité (90). Une alerte a été créée dans le système.
                    </p>
                  </div>
                </div>
              )}

              {/* Report Details */}
              <div className="space-y-2">
                <h4 className="font-semibold">Détails du rapport</h4>
                <div className="grid gap-2 text-sm">
                  <div className="flex items-center justify-between p-2 bg-muted/20 rounded">
                    <span className="text-muted-foreground">ID du rapport</span>
                    <code className="text-xs bg-muted px-2 py-1 rounded">{result.report_id}</code>
                  </div>
                  <div className="flex items-center justify-between p-2 bg-muted/20 rounded">
                    <span className="text-muted-foreground">Archive</span>
                    <div className="flex items-center gap-2">
                      <FileJson className="h-4 w-4" />
                      <code className="text-xs">{result.archive_path}</code>
                    </div>
                  </div>
                </div>
              </div>

              {/* Actions */}
              <div className="flex gap-2 pt-4 border-t">
                <Button
                  variant="outline"
                  className="flex-1"
                  onClick={() => setShowResults(false)}
                >
                  Fermer
                </Button>
                <Button
                  variant="default"
                  className="flex-1"
                  onClick={() => window.location.reload()}
                >
                  Actualiser la page
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </Card>
  );
};
