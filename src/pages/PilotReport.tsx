import { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { CheckCircle2, XCircle, AlertTriangle, Download, FileText, TrendingUp } from "lucide-react";
import { usePilotShadow } from "@/hooks/usePilotShadow";
import { usePilotDashboard } from "@/hooks/usePilotDashboard";
import { useToast } from "@/hooks/use-toast";

export default function PilotReport() {
  const { recentRuns, loadRecentRuns } = usePilotShadow();
  const { dailyKPIs, loadDailyKPIs } = usePilotDashboard();
  const [selectedRun, setSelectedRun] = useState<string>("");
  const [goNoGo, setGoNoGo] = useState<any>(null);
  const { toast } = useToast();

  useEffect(() => {
    loadRecentRuns();
  }, []);

  useEffect(() => {
    if (selectedRun) {
      loadDailyKPIs(selectedRun);
    }
  }, [selectedRun]);

  useEffect(() => {
    if (dailyKPIs.length > 0) {
      computeGoNoGo();
    }
  }, [dailyKPIs]);

  const currentRun = recentRuns.find((r) => r.run_id === selectedRun);

  const computeGoNoGo = () => {
    if (dailyKPIs.length === 0) return;

    const avgPassRate = dailyKPIs.reduce((sum, k) => sum + (k.pass_rate || 0), 0) / dailyKPIs.length;
    const avgConfidence = dailyKPIs.reduce((sum, k) => sum + (k.avg_confidence || 0), 0) / dailyKPIs.length;
    const avgConsignes = dailyKPIs.reduce((sum, k) => sum + (k.consignes_count_avg || 0), 0) / dailyKPIs.length;
    const maxLatencyP95 = Math.max(...dailyKPIs.map((k) => k.latency_p95_ms || 0));
    const allPIISafe = dailyKPIs.every((k) => k.no_pii_in_logs);
    
    const urgenceRates = dailyKPIs
      .map((k) => k.urgence_match_rate)
      .filter((r) => r != null) as number[];
    const avgUrgenceMatch = urgenceRates.length > 0
      ? urgenceRates.reduce((sum, r) => sum + r, 0) / urgenceRates.length
      : null;

    const criteria = {
      pass_rate: { value: avgPassRate.toFixed(2), threshold: 90, pass: avgPassRate >= 90 },
      confidence: { value: avgConfidence.toFixed(3), threshold: 0.85, pass: avgConfidence >= 0.85 },
      consignes: { value: avgConsignes.toFixed(2), threshold: 2.5, pass: avgConsignes >= 2.5 },
      latency: { value: maxLatencyP95, threshold: 15000, pass: maxLatencyP95 < 15000 },
      pii_safe: { value: allPIISafe, threshold: true, pass: allPIISafe },
      urgence_match: {
        value: avgUrgenceMatch?.toFixed(1) || "N/A",
        threshold: 95,
        pass: avgUrgenceMatch ? avgUrgenceMatch >= 95 : true,
      },
    };

    const failureReasons: string[] = [];
    if (!criteria.pass_rate.pass) failureReasons.push(`Pass rate ${criteria.pass_rate.value}% < 90%`);
    if (!criteria.confidence.pass) failureReasons.push(`Confidence ${criteria.confidence.value} < 0.85`);
    if (!criteria.consignes.pass) failureReasons.push(`Consignes avg ${criteria.consignes.value} < 2.5`);
    if (!criteria.latency.pass) failureReasons.push(`Latence P95 ${criteria.latency.value}ms > 15s`);
    if (!criteria.pii_safe.pass) failureReasons.push("Fuites PII détectées");
    if (!criteria.urgence_match.pass && avgUrgenceMatch) {
      failureReasons.push(`Match urgence ${criteria.urgence_match.value}% < 95%`);
    }

    const decision = failureReasons.length === 0 ? "GO" : failureReasons.length <= 1 ? "WARN" : "NO-GO";

    setGoNoGo({ criteria, failureReasons, decision });
  };

  const exportFullReport = () => {
    if (!currentRun || !goNoGo) return;

    const report = {
      pilot_name: currentRun.pilot_name,
      run_id: currentRun.run_id,
      period: {
        started_at: currentRun.started_at,
        finished_at: currentRun.finished_at,
      },
      batch_size: currentRun.batch_size,
      daily_kpis: dailyKPIs,
      go_no_go: goNoGo,
      generated_at: new Date().toISOString(),
    };

    const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `pilot-report-${currentRun.pilot_name}-${new Date().toISOString().split("T")[0]}.json`;
    a.click();
    URL.revokeObjectURL(url);

    toast({
      title: "✅ Export réussi",
      description: "Rapport complet téléchargé",
    });
  };

  return (
    <div className="container mx-auto p-6 space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Rapport Final Go/No-Go</h1>
          <p className="text-muted-foreground">
            Conclusion et critères de validation du pilote
          </p>
        </div>
        <div className="flex gap-2">
          <Select value={selectedRun} onValueChange={setSelectedRun}>
            <SelectTrigger className="w-64">
              <SelectValue placeholder="Sélectionner un pilote..." />
            </SelectTrigger>
            <SelectContent>
              {recentRuns.map((run) => (
                <SelectItem key={run.run_id} value={run.run_id}>
                  {run.pilot_name} ({run.batch_size} docs)
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {selectedRun && goNoGo && (
            <Button onClick={exportFullReport} variant="outline">
              <Download className="w-4 h-4 mr-2" />
              Export Complet (JSON)
            </Button>
          )}
        </div>
      </div>

      {!selectedRun && (
        <Card>
          <CardContent className="pt-6 text-center text-muted-foreground">
            Sélectionnez un pilote pour voir le rapport final
          </CardContent>
        </Card>
      )}

      {selectedRun && !goNoGo && (
        <Alert>
          <AlertTriangle className="h-4 w-4" />
          <AlertDescription>
            Aucun KPI quotidien trouvé. Lancez d'abord un "Check du Jour" depuis le Dashboard.
          </AlertDescription>
        </Alert>
      )}

      {selectedRun && goNoGo && (
        <>
          {/* Décision Go/No-Go */}
          <Card className={
            goNoGo.decision === "GO"
              ? "border-green-500 bg-green-50 dark:bg-green-950"
              : goNoGo.decision === "WARN"
              ? "border-yellow-500 bg-yellow-50 dark:bg-yellow-950"
              : "border-red-500 bg-red-50 dark:bg-red-950"
          }>
            <CardHeader>
              <CardTitle className="flex items-center gap-3 text-2xl">
                {goNoGo.decision === "GO" && <CheckCircle2 className="w-8 h-8 text-green-600" />}
                {goNoGo.decision === "WARN" && <AlertTriangle className="w-8 h-8 text-yellow-600" />}
                {goNoGo.decision === "NO-GO" && <XCircle className="w-8 h-8 text-red-600" />}
                Décision: {goNoGo.decision}
              </CardTitle>
              <CardDescription>
                {goNoGo.decision === "GO" && "✅ Tous les critères sont validés. Passage en PRODUCTION recommandé."}
                {goNoGo.decision === "WARN" && "⚠️ Certains critères non atteints. Revue recommandée avant PROD."}
                {goNoGo.decision === "NO-GO" && "❌ Critères critiques non validés. NE PAS passer en PRODUCTION."}
              </CardDescription>
            </CardHeader>
            {goNoGo.failureReasons.length > 0 && (
              <CardContent>
                <div className="space-y-2">
                  <h3 className="font-semibold text-foreground">Raisons d'échec:</h3>
                  <ul className="list-disc list-inside space-y-1">
                    {goNoGo.failureReasons.map((reason: string, idx: number) => (
                      <li key={idx} className="text-sm text-muted-foreground">{reason}</li>
                    ))}
                  </ul>
                </div>
              </CardContent>
            )}
          </Card>

          {/* Critères Détaillés */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <TrendingUp className="w-5 h-5" />
                Critères de Validation
              </CardTitle>
              <CardDescription>Évaluation automatisée selon les seuils définis</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {Object.entries(goNoGo.criteria).map(([key, criterion]: [string, any]) => (
                  <div
                    key={key}
                    className="flex items-center justify-between p-4 border border-border rounded-lg"
                  >
                    <div className="flex items-center gap-3">
                      {criterion.pass ? (
                        <CheckCircle2 className="w-6 h-6 text-green-500" />
                      ) : (
                        <XCircle className="w-6 h-6 text-red-500" />
                      )}
                      <div>
                        <div className="font-medium text-foreground capitalize">
                          {key.replace(/_/g, " ")}
                        </div>
                        <div className="text-sm text-muted-foreground">
                          Seuil: {typeof criterion.threshold === "boolean" ? "100%" : criterion.threshold}
                        </div>
                      </div>
                    </div>
                    <Badge variant={criterion.pass ? "default" : "destructive"} className="text-lg px-4 py-1">
                      {typeof criterion.value === "boolean"
                        ? criterion.value ? "✓" : "✗"
                        : criterion.value}
                    </Badge>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Résumé Exécutif */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <FileText className="w-5 h-5" />
                Résumé Exécutif
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <div className="text-sm text-muted-foreground">Nom du Pilote</div>
                  <div className="font-semibold text-foreground">{currentRun?.pilot_name}</div>
                </div>
                <div>
                  <div className="text-sm text-muted-foreground">Période</div>
                  <div className="font-semibold text-foreground">
                    {currentRun?.started_at && new Date(currentRun.started_at).toLocaleDateString()} -{" "}
                    {currentRun?.finished_at
                      ? new Date(currentRun.finished_at).toLocaleDateString()
                      : "En cours"}
                  </div>
                </div>
                <div>
                  <div className="text-sm text-muted-foreground">Documents Traités</div>
                  <div className="font-semibold text-foreground">{currentRun?.batch_size || 0}</div>
                </div>
                <div>
                  <div className="text-sm text-muted-foreground">Snapshots Quotidiens</div>
                  <div className="font-semibold text-foreground">{dailyKPIs.length}</div>
                </div>
              </div>

              <Alert>
                <FileText className="h-4 w-4" />
                <AlertDescription>
                  Ce rapport a été généré automatiquement le{" "}
                  {new Date().toLocaleDateString("fr-FR", {
                    day: "2-digit",
                    month: "long",
                    year: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </AlertDescription>
              </Alert>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
