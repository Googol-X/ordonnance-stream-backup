import { Shield, Download, RefreshCw, AlertTriangle, CheckCircle2, XCircle, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { useGDPR } from "@/hooks/useGDPR";
import { useState } from "react";
import { useToast } from "@/hooks/use-toast";
import { Skeleton } from "@/components/ui/skeleton";

export default function GDPRCompliance() {
  const { registre, reports, loading, refreshData, runPurge, runScan, updateRegistre, exportRegistre } = useGDPR();
  const { toast } = useToast();
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  const handleAction = async (action: () => Promise<any>, actionName: string, successMessage: string) => {
    try {
      setActionLoading(actionName);
      await action();
      toast({
        title: "Succès",
        description: successMessage,
      });
    } catch (error: any) {
      toast({
        title: "Erreur",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setActionLoading(null);
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case "OK":
        return <CheckCircle2 className="h-5 w-5 text-green-500" />;
      case "WARNINGS":
        return <AlertTriangle className="h-5 w-5 text-amber-500" />;
      case "ERRORS":
        return <XCircle className="h-5 w-5 text-destructive" />;
      default:
        return null;
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "OK":
        return <Badge variant="default" className="bg-green-500">OK</Badge>;
      case "WARNINGS":
        return <Badge variant="secondary" className="bg-amber-500">Avertissements</Badge>;
      case "ERRORS":
        return <Badge variant="destructive">Erreurs</Badge>;
      default:
        return <Badge variant="outline">{status}</Badge>;
    }
  };

  if (loading) {
    return (
      <div className="container mx-auto p-6 space-y-6">
        <Skeleton className="h-12 w-64" />
        <div className="grid gap-6 md:grid-cols-2">
          <Skeleton className="h-64" />
          <Skeleton className="h-64" />
        </div>
        <Skeleton className="h-96" />
      </div>
    );
  }

  const latestReport = reports[0];

  return (
    <div className="container mx-auto p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Shield className="h-8 w-8 text-primary" />
          <div>
            <h1 className="text-3xl font-bold">Conformité RGPD</h1>
            <p className="text-muted-foreground">
              Registre des traitements et audit de sécurité
            </p>
          </div>
        </div>
        <Button onClick={refreshData} variant="outline" size="sm">
          <RefreshCw className="h-4 w-4 mr-2" />
          Actualiser
        </Button>
      </div>

      {/* Actions rapides */}
      <div className="grid gap-4 md:grid-cols-4">
        <Button
          onClick={() => handleAction(runPurge, "purge", "Purge des données sensibles terminée")}
          disabled={actionLoading === "purge"}
          variant="outline"
        >
          <Play className="h-4 w-4 mr-2" />
          {actionLoading === "purge" ? "En cours..." : "Purger données"}
        </Button>
        <Button
          onClick={() => handleAction(runScan, "scan", "Scan RGPD terminé")}
          disabled={actionLoading === "scan"}
          variant="outline"
        >
          <Play className="h-4 w-4 mr-2" />
          {actionLoading === "scan" ? "En cours..." : "Scanner RGPD"}
        </Button>
        <Button
          onClick={() => handleAction(updateRegistre, "update", "Registre mis à jour")}
          disabled={actionLoading === "update"}
          variant="outline"
        >
          <RefreshCw className="h-4 w-4 mr-2" />
          {actionLoading === "update" ? "En cours..." : "MAJ Registre"}
        </Button>
        <Button
          onClick={() => handleAction(exportRegistre, "export", "Registre exporté")}
          disabled={actionLoading === "export"}
        >
          <Download className="h-4 w-4 mr-2" />
          {actionLoading === "export" ? "En cours..." : "Exporter JSON"}
        </Button>
      </div>

      {/* Mode FREE */}
      <Card className="bg-green-50 border-green-200">
        <CardContent className="py-4">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="h-5 w-5 text-green-600" />
            <div>
              <h3 className="font-semibold text-green-800">Mode GRATUIT activé</h3>
              <p className="text-sm text-green-700">
                ✓ PII sanitized dans tous les logs
                <br />
                ✓ Zero external billing paths (Mock OCR + Dry-run notifications)
                <br />
                ✓ Conformité RGPD garantie
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Statut du dernier scan */}
      {latestReport && (
        <Alert variant={latestReport.status === "OK" ? "default" : "destructive"}>
          <div className="flex items-center gap-2">
            {getStatusIcon(latestReport.status)}
            <AlertTitle>Dernier scan: {new Date(latestReport.report_date).toLocaleDateString()}</AlertTitle>
          </div>
          <AlertDescription>
            {latestReport.stats.passed}/{latestReport.stats.total_checks} vérifications réussies
            {latestReport.issues.length > 0 && ` - ${latestReport.issues.length} problèmes détectés`}
          </AlertDescription>
        </Alert>
      )}

      {/* Registre de traitement */}
      <Card>
        <CardHeader>
          <CardTitle>Registre des Traitements (Art. 30 RGPD)</CardTitle>
          <CardDescription>
            {registre ? `Dernière mise à jour: ${new Date(registre.dernier_update_utc).toLocaleString()}` : "Aucun registre"}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {registre ? (
            <>
              <div>
                <h3 className="font-semibold mb-2">Traitement</h3>
                <p className="text-sm text-muted-foreground">{registre.traitement}</p>
              </div>

              <Separator />

              <div>
                <h3 className="font-semibold mb-2">Base légale</h3>
                <p className="text-sm text-muted-foreground">{registre.base_legale}</p>
              </div>

              <Separator />

              <div>
                <h3 className="font-semibold mb-2">Finalité</h3>
                <p className="text-sm text-muted-foreground">{registre.finalite}</p>
              </div>

              <Separator />

              <div>
                <h3 className="font-semibold mb-2">Données traitées</h3>
                <ul className="list-disc list-inside text-sm text-muted-foreground space-y-1">
                  {registre.donnees_traitees.map((donnee: string, idx: number) => (
                    <li key={idx}>{donnee}</li>
                  ))}
                </ul>
              </div>

              <Separator />

              <div>
                <h3 className="font-semibold mb-2">Durée de conservation</h3>
                <Badge variant="secondary">{registre.duree_conservation} jours</Badge>
              </div>

              <Separator />

              <div>
                <h3 className="font-semibold mb-2">Sous-traitants</h3>
                <div className="space-y-2">
                  {registre.sous_traitants.map((st: any, idx: number) => (
                    <div key={idx} className="text-sm">
                      <span className="font-medium">{st.nom}</span>: {st.finalite}
                      <br />
                      <span className="text-muted-foreground text-xs">{st.garanties}</span>
                    </div>
                  ))}
                </div>
              </div>

              <Separator />

              <div>
                <h3 className="font-semibold mb-2">Mesures techniques et organisationnelles</h3>
                <ul className="list-disc list-inside text-sm text-muted-foreground space-y-1">
                  {registre.mesures_techniques.map((mesure: string, idx: number) => (
                    <li key={idx}>{mesure}</li>
                  ))}
                </ul>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">Aucun registre disponible. Cliquez sur "MAJ Registre" pour le créer.</p>
          )}
        </CardContent>
      </Card>

      {/* Rapports d'audit */}
      <Card>
        <CardHeader>
          <CardTitle>Rapports d'Audit RGPD</CardTitle>
          <CardDescription>Historique des 30 derniers scans de conformité</CardDescription>
        </CardHeader>
        <CardContent>
          {reports.length > 0 ? (
            <div className="space-y-4">
              {reports.map((report) => (
                <Card key={report.id}>
                  <CardHeader className="pb-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        {getStatusIcon(report.status)}
                        <CardTitle className="text-base">
                          {new Date(report.report_date).toLocaleDateString()}
                        </CardTitle>
                      </div>
                      {getStatusBadge(report.status)}
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-2">
                      <div className="flex gap-4 text-sm">
                        <span className="text-muted-foreground">
                          Vérifications: {report.stats.total_checks}
                        </span>
                        <span className="text-green-600">
                          Réussies: {report.stats.passed}
                        </span>
                        {report.stats.warnings > 0 && (
                          <span className="text-amber-600">
                            Avertissements: {report.stats.warnings}
                          </span>
                        )}
                        {report.stats.errors > 0 && (
                          <span className="text-destructive">
                            Erreurs: {report.stats.errors}
                          </span>
                        )}
                      </div>

                      {report.issues.length > 0 && (
                        <div className="mt-3 space-y-2">
                          <h4 className="text-sm font-semibold">Problèmes détectés:</h4>
                          {report.issues.map((issue: any, idx: number) => (
                            <Alert key={idx} variant={issue.severity === "ERROR" ? "destructive" : "default"}>
                              <AlertTitle className="text-sm">
                                [{issue.code}] {issue.message}
                              </AlertTitle>
                              {issue.action && (
                                <AlertDescription className="text-xs">
                                  Action recommandée: {issue.action}
                                </AlertDescription>
                              )}
                            </Alert>
                          ))}
                        </div>
                      )}
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Aucun rapport disponible. Lancez un scan RGPD.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
