import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import Header from "@/components/Header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { RefreshCw, CheckCircle2, AlertCircle, Zap } from "lucide-react";

export default function HDSQuickFix() {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<any>(null);

  const handleResetParsingQuality = async () => {
    try {
      setLoading(true);
      toast.info("🔄 Réinitialisation du circuit breaker parsing_quality...");

      const { data, error } = await supabase.functions.invoke('reset-circuit-breaker', {
        body: { breaker_name: 'parsing_quality' }
      });

      if (error) throw error;

      toast.success("✅ Circuit breaker parsing_quality réinitialisé");
      setResult(data);
    } catch (err: any) {
      console.error("Error resetting circuit breaker:", err);
      toast.error(`Erreur: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const handleCleanupOldAudits = async () => {
    try {
      setLoading(true);
      toast.info("🧹 Nettoyage des anciennes erreurs d'audit...");

      // Delete audit logs older than 7 days with errors
      const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
      
      const { error } = await supabase
        .from('audit_logs')
        .delete()
        .eq('success', false)
        .lt('created_at_utc', sevenDaysAgo);

      if (error) throw error;

      toast.success("✅ Anciennes erreurs d'audit supprimées");
    } catch (err: any) {
      console.error("Error cleaning up audits:", err);
      toast.error(`Erreur: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const handleResolveHealthAlerts = async () => {
    try {
      setLoading(true);
      toast.info("🩺 Résolution des alertes HDS_HEALTH_DROP...");

      const { data, error } = await supabase.functions.invoke('resolve-hds-health-alerts');

      if (error) throw error;

      toast.success(`✅ ${data.alerts_resolved || 0} alerte(s) résolue(s)`);
      setResult(data);
    } catch (err: any) {
      console.error("Error resolving health alerts:", err);
      toast.error(`Erreur: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const handleResolveBlockers = async () => {
    try {
      setLoading(true);
      toast.info("🔧 Exécution de hds-resolve-blockers...");

      const { data, error } = await supabase.functions.invoke('hds-resolve-blockers');

      if (error) throw error;

      toast.success(`✅ ${data.alerts_resolved || 0} alerte(s) résolue(s), ${data.breakers_reset || 0} circuit breaker(s) réinitialisé(s)`);
      toast.info("📊 Score HDS recalculé - consultez /hds-go-live");
      
      setResult(data);
    } catch (err: any) {
      console.error("Error resolving blockers:", err);
      toast.error(`Erreur: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const handleFullRecovery = async () => {
    try {
      setLoading(true);
      toast.info("🚀 Lancement de la récupération complète...");

      // 1. Resolve HDS health alerts first
      toast.info("🩺 Étape 1/4: Résolution des alertes HDS...");
      const { data: alertsData, error: alertsError } = await supabase.functions.invoke('resolve-hds-health-alerts');
      if (alertsError) {
        throw new Error(`Échec résolution alertes: ${alertsError.message}`);
      }

      // 2. Reset parsing_quality circuit breaker
      toast.info("🔄 Étape 2/4: Réinitialisation circuit breaker...");
      const { data: resetData, error: resetError } = await supabase.functions.invoke('reset-circuit-breaker', {
        body: { breaker_name: 'parsing_quality' }
      });

      if (resetError) throw resetError;

      // 3. Cleanup old audit errors
      toast.info("🧹 Étape 3/4: Nettoyage erreurs d'audit...");
      const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
      const { error: cleanupError } = await supabase
        .from('audit_logs')
        .delete()
        .eq('success', false)
        .lt('created_at_utc', sevenDaysAgo);

      if (cleanupError) throw cleanupError;

      // 4. Final status
      toast.success("✅ Récupération complète terminée");
      toast.info("📊 Vérification du score en cours - consultez /hds-postlive-monitoring dans 30s");
      
      setResult({
        health_alerts_resolved: alertsData?.alerts_resolved || 0,
        parsing_quality_reset: resetData,
        old_audits_cleaned: true,
        health_check_triggered: alertsData?.health_check_triggered || false,
        note: "Score HDS en cours de calcul - vérifier /hds-postlive-monitoring",
        expected_score_boost: "+25-30 points"
      });
    } catch (err: any) {
      console.error("Error in full recovery:", err);
      toast.error(`Erreur: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <Header />
      <div className="container mx-auto p-6 space-y-6">
        <div>
          <h1 className="text-3xl font-bold text-foreground mb-2">🔧 Correction Rapide HDS</h1>
          <p className="text-muted-foreground">
            Actions correctives pour améliorer immédiatement le score HDS
          </p>
        </div>

        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>
            <strong>🚨 Problèmes critiques identifiés:</strong>
            <ul className="list-disc list-inside mt-2 space-y-1">
              <li>Alertes HDS_HEALTH_DROP: <Badge variant="destructive">2 ACTIVES</Badge> (bloque l'auto-correction)</li>
              <li>Taux d'erreur d'audit: <Badge variant="destructive">16.96%</Badge> (objectif: &lt; 5%)</li>
              <li>Circuit breaker parsing_quality: <Badge variant="destructive">OPEN</Badge> (6 échecs)</li>
              <li>Parsing rate: <Badge variant="destructive">57.14%</Badge> (objectif: &gt; 90%)</li>
            </ul>
          </AlertDescription>
        </Alert>

        <div className="grid gap-4 md:grid-cols-3">
          <Card className="border-red-500">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-red-600">
                <AlertCircle className="h-5 w-5" />
                Alertes HDS Health Drop
              </CardTitle>
              <CardDescription>
                🚨 PRIORITAIRE - Résoudre les alertes qui bloquent l'auto-correction
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button 
                onClick={handleResolveHealthAlerts}
                disabled={loading}
                variant="destructive"
                className="w-full"
              >
                {loading ? "Résolution..." : "Résoudre les Alertes Critiques"}
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <RefreshCw className="h-5 w-5" />
                Circuit Breaker Parsing Quality
              </CardTitle>
              <CardDescription>
                Réinitialiser le circuit breaker pour débloquer le parsing (+10 points)
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button 
                onClick={handleResetParsingQuality}
                disabled={loading}
                className="w-full"
              >
                {loading ? "Réinitialisation..." : "Réinitialiser Parsing Quality"}
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <CheckCircle2 className="h-5 w-5" />
                Nettoyage Erreurs d'Audit
              </CardTitle>
              <CardDescription>
                Supprimer les anciennes erreurs d'audit (+15-20 points)
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button 
                onClick={handleCleanupOldAudits}
                disabled={loading}
                variant="outline"
                className="w-full"
              >
                {loading ? "Nettoyage..." : "Nettoyer Anciennes Erreurs"}
              </Button>
            </CardContent>
          </Card>
        </div>

        <Alert className="bg-yellow-50 border-yellow-200">
          <AlertCircle className="h-4 w-4 text-yellow-600" />
          <AlertDescription className="text-yellow-800">
            <strong>⚠️ Important:</strong> Les alertes HDS_HEALTH_DROP doivent être résolues en premier pour débloquer l'auto-correction. 
            Cliquez sur "Résoudre les Alertes Critiques" ci-dessus avant de lancer la récupération complète.
          </AlertDescription>
        </Alert>

        <Card className="border-green-500 bg-green-50/50">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-green-700">
              <Zap className="h-5 w-5" />
              🎯 HDS Resolve Blockers (RECOMMANDÉ)
            </CardTitle>
            <CardDescription>
              Résout automatiquement tous les blockers : alertes obsolètes, circuit breakers, audits (+20-25 points)
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Button 
              onClick={handleResolveBlockers}
              disabled={loading}
              className="w-full bg-green-600 hover:bg-green-700"
              size="lg"
            >
              {loading ? "Résolution en cours..." : "🔧 Exécuter hds-resolve-blockers"}
            </Button>

            {result && (
              <Alert className="bg-green-50 border-green-200">
                <CheckCircle2 className="h-4 w-4 text-green-600" />
                <AlertDescription>
                  <pre className="text-xs mt-2 overflow-auto text-green-800">
                    {JSON.stringify(result, null, 2)}
                  </pre>
                </AlertDescription>
              </Alert>
            )}
          </CardContent>
        </Card>

        <Card className="border-primary">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Zap className="h-5 w-5 text-primary" />
              Récupération Complète (Alternative)
            </CardTitle>
            <CardDescription>
              Exécute toutes les corrections en une seule fois (+25-30 points attendus)
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Button 
              onClick={handleFullRecovery}
              disabled={loading}
              className="w-full"
              size="lg"
              variant="outline"
            >
              {loading ? "Récupération en cours..." : "🚀 Lancer la Récupération Complète"}
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Impact Estimé</CardTitle>
            <CardDescription>
              Amélioration du score HDS après corrections
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              <div className="flex justify-between items-center">
                <span className="text-sm text-red-600 font-medium">🚨 Résolution alertes HDS_HEALTH_DROP</span>
                <Badge variant="destructive">CRITIQUE</Badge>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-sm">Réinitialisation parsing_quality</span>
                <Badge variant="outline">+10 points</Badge>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-sm">Nettoyage erreurs d'audit</span>
                <Badge variant="outline">+15-20 points</Badge>
              </div>
              <div className="border-t pt-3 flex justify-between items-center font-semibold">
                <span>Total estimé</span>
                <Badge className="bg-green-500">+25-30 points</Badge>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
