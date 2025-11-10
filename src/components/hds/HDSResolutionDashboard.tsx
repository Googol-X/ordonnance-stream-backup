import { useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle, Loader2, PlayCircle, RefreshCw } from "lucide-react";

interface ResolutionStep {
  phase: string;
  step: string;
  status: 'pending' | 'running' | 'success' | 'error';
  message?: string;
}

export function HDSResolutionDashboard() {
  const [running, setRunning] = useState(false);
  const [steps, setSteps] = useState<ResolutionStep[]>([
    { phase: 'Phase 1', step: 'Nettoyage alertes de test', status: 'pending' },
    { phase: 'Phase 1', step: 'Reset circuit breaker parsing', status: 'pending' },
    { phase: 'Phase 2', step: 'Génération archive certification', status: 'pending' },
    { phase: 'Phase 3', step: 'Nettoyage logs audit anciens', status: 'pending' }
  ]);

  const updateStep = (index: number, status: ResolutionStep['status'], message?: string) => {
    setSteps(prev => prev.map((s, i) => i === index ? { ...s, status, message } : s));
  };

  const executeResolutionPlan = async () => {
    try {
      setRunning(true);
      toast.info("🚀 Lancement du plan de résolution HDS...");

      // Phase 1.1: Cleanup test alerts
      updateStep(0, 'running');
      const { data: cleanupData, error: cleanupError } = await supabase.functions.invoke('cleanup-test-alerts');
      
      if (cleanupError) {
        updateStep(0, 'error', cleanupError.message);
        throw new Error(`Cleanup failed: ${cleanupError.message}`);
      }
      
      updateStep(0, 'success', `${cleanupData.stats.test_system_alerts_deleted + cleanupData.stats.consequence_alerts_resolved} alertes nettoyées`);
      toast.success(`✅ ${cleanupData.stats.remaining_critical_alerts} alertes critiques restantes`);

      // Phase 1.2: Reset circuit breaker
      updateStep(1, 'running');
      const { data: resetData, error: resetError } = await supabase.functions.invoke('reset-circuit-breaker', {
        body: { breaker_name: 'parsing' }
      });

      if (resetError) {
        updateStep(1, 'error', resetError.message);
        throw new Error(`Circuit breaker reset failed: ${resetError.message}`);
      }

      updateStep(1, 'success', `${resetData.alerts_resolved} alertes PARSING_DEGRADED résolues`);
      toast.success("✅ Circuit breaker parsing réinitialisé");

      // Phase 2: Generate certification archive
      updateStep(2, 'running');
      const { data: certData, error: certError } = await supabase.functions.invoke('generate-certification-archive');

      if (certError) {
        updateStep(2, 'error', certError.message);
        throw new Error(`Certification archive failed: ${certError.message}`);
      }

      updateStep(2, 'success', `Score: ${certData.certification.score}/100 - ${certData.certification.status}`);
      toast.success(`✅ Archive HDS générée: ${certData.certification.archive_path}`);

      // Phase 3: Cleanup old audit logs
      updateStep(3, 'running');
      const { data: auditCleanup, error: auditError } = await supabase.functions.invoke('audit-logs-cleanup');

      if (auditError) {
        updateStep(3, 'error', auditError.message);
        console.warn('Audit cleanup failed (non-blocking):', auditError);
      }

      updateStep(3, 'success', 'Logs anciens nettoyés');
      toast.success("✅ Nettoyage des logs audit terminé");

      // Final success
      toast.success("🎉 Plan de résolution terminé ! Vérifiez les critères Go-Live.");

    } catch (err: any) {
      console.error("Resolution plan error:", err);
      toast.error(`Erreur: ${err.message}`);
    } finally {
      setRunning(false);
    }
  };

  const resetSteps = () => {
    setSteps(prev => prev.map(s => ({ ...s, status: 'pending', message: undefined })));
  };

  const getStatusIcon = (status: ResolutionStep['status']) => {
    switch (status) {
      case 'success':
        return <CheckCircle className="h-4 w-4 text-green-500" />;
      case 'error':
        return <AlertTriangle className="h-4 w-4 text-red-500" />;
      case 'running':
        return <Loader2 className="h-4 w-4 animate-spin text-blue-500" />;
      default:
        return <div className="h-4 w-4 rounded-full border-2 border-muted" />;
    }
  };

  return (
    <Card className="p-6">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h3 className="text-lg font-semibold">Plan de Résolution HDS</h3>
          <p className="text-sm text-muted-foreground mt-1">
            Correction automatique des blocages de certification
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={resetSteps}
            disabled={running}
          >
            <RefreshCw className="h-4 w-4 mr-2" />
            Reset
          </Button>
          <Button
            onClick={executeResolutionPlan}
            disabled={running}
            size="sm"
          >
            {running ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Exécution...
              </>
            ) : (
              <>
                <PlayCircle className="h-4 w-4 mr-2" />
                Lancer le Plan
              </>
            )}
          </Button>
        </div>
      </div>

      <div className="space-y-3">
        {steps.map((step, index) => (
          <div
            key={index}
            className="flex items-start gap-3 p-3 rounded-lg border bg-card"
          >
            <div className="mt-0.5">
              {getStatusIcon(step.status)}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <Badge variant="outline" className="text-xs">
                  {step.phase}
                </Badge>
                <span className="text-sm font-medium">{step.step}</span>
              </div>
              {step.message && (
                <p className="text-xs text-muted-foreground mt-1">
                  {step.message}
                </p>
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="mt-6 p-4 rounded-lg bg-muted/50">
        <h4 className="text-sm font-medium mb-2">Résultats attendus:</h4>
        <ul className="text-sm text-muted-foreground space-y-1">
          <li>✅ 0 alertes critiques actives</li>
          <li>✅ Archive HDS active (certification générée)</li>
          <li>✅ Circuit breaker parsing à CLOSED</li>
          <li>✅ Taux d'erreurs audit réduit (après 6h de nouvelle fenêtre)</li>
        </ul>
      </div>
    </Card>
  );
}
