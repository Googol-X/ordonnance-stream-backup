import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { useHDSRecovery } from "@/hooks/useHDSRecovery";
import { Shield, AlertTriangle, CheckCircle, RefreshCw, Unlock, Archive } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";

export default function HDSRecoveryMonitor() {
  const {
    loading,
    diagnostics,
    snapshots,
    activeRecovery,
    safeMode,
    fetchRecoveryData,
    triggerManualRecovery,
    deactivateSafeMode
  } = useHDSRecovery();

  if (loading && diagnostics.length === 0) {
    return (
      <div className="container mx-auto py-8 space-y-6">
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'COMPLETED': return 'bg-green-500';
      case 'IN_PROGRESS': return 'bg-blue-500';
      case 'MANUAL_INTERVENTION_REQUIRED': return 'bg-red-500';
      default: return 'bg-gray-500';
    }
  };

  const getStatusLabel = (status: string) => {
    switch (status) {
      case 'COMPLETED': return 'Terminé';
      case 'IN_PROGRESS': return 'En cours';
      case 'MANUAL_INTERVENTION_REQUIRED': return 'Intervention manuelle';
      default: return status;
    }
  };

  return (
    <div className="container mx-auto py-8 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold flex items-center gap-2">
            <Shield className="h-8 w-8 text-primary" />
            Mode Recovery HDS
          </h1>
          <p className="text-muted-foreground mt-2">
            Surveillance et gestion du mode de secours automatique
          </p>
        </div>
        <Button onClick={fetchRecoveryData} variant="outline" size="sm">
          <RefreshCw className="h-4 w-4 mr-2" />
          Actualiser
        </Button>
      </div>

      {/* Safe Mode Status */}
      {safeMode && (
        <Alert variant="destructive">
          <AlertTriangle className="h-5 w-5" />
          <AlertDescription className="flex items-center justify-between">
            <span className="font-semibold">
              🔒 Mode Sécurisé Activé - Ingestion suspendue
            </span>
            <Button 
              onClick={deactivateSafeMode} 
              variant="outline" 
              size="sm"
              className="ml-4"
            >
              <Unlock className="h-4 w-4 mr-2" />
              Désactiver
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {/* Active Recovery */}
      {activeRecovery && (
        <Card className="border-2 border-primary">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-orange-500" />
              Recovery Actif
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div>
                <p className="text-sm text-muted-foreground">Score Précédent</p>
                <p className="text-2xl font-bold text-red-500">
                  {activeRecovery.previous_score}%
                </p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Score Restauré</p>
                <p className="text-2xl font-bold text-green-500">
                  {activeRecovery.restored_score || '-'}%
                </p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Durée</p>
                <p className="text-2xl font-bold">
                  {activeRecovery.recovery_duration_minutes || '-'} min
                </p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Statut</p>
                <Badge className={getStatusColor(activeRecovery.status)}>
                  {getStatusLabel(activeRecovery.status)}
                </Badge>
              </div>
            </div>

            <div>
              <h4 className="font-semibold mb-2">Causes Identifiées ({activeRecovery.causes_identified.length})</h4>
              <div className="space-y-2">
                {activeRecovery.causes_identified.map((cause: any, idx: number) => (
                  <div key={idx} className="flex items-center gap-2 p-2 bg-muted rounded">
                    <Badge variant={cause.severity === 'critical' ? 'destructive' : 'secondary'}>
                      {cause.severity}
                    </Badge>
                    <span className="text-sm">{cause.description}</span>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <h4 className="font-semibold mb-2">Actions Correctives ({activeRecovery.corrective_actions.length})</h4>
              <div className="space-y-2">
                {activeRecovery.corrective_actions.map((action: any, idx: number) => (
                  <div key={idx} className="flex items-center justify-between p-2 bg-muted rounded">
                    <span className="text-sm">{action.action}</span>
                    <Badge variant={action.status === 'completed' ? 'default' : 'secondary'}>
                      {action.status}
                    </Badge>
                  </div>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Manual Trigger */}
      <Card>
        <CardHeader>
          <CardTitle>Déclenchement Manuel</CardTitle>
          <CardDescription>
            Activer le mode recovery manuellement si nécessaire
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button 
            onClick={triggerManualRecovery} 
            disabled={loading || !!activeRecovery}
            variant="destructive"
          >
            <AlertTriangle className="h-4 w-4 mr-2" />
            Déclencher Recovery
          </Button>
        </CardContent>
      </Card>

      {/* Recovery History */}
      <Card>
        <CardHeader>
          <CardTitle>Historique des Recovery</CardTitle>
          <CardDescription>
            Dernières interventions du mode de secours automatique
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            {diagnostics.length === 0 ? (
              <p className="text-center text-muted-foreground py-8">
                Aucun recovery enregistré
              </p>
            ) : (
              diagnostics.map((diag) => (
                <div
                  key={diag.id}
                  className="flex items-center justify-between p-4 border rounded-lg hover:bg-muted/50 transition-colors"
                >
                  <div className="flex-1">
                    <div className="flex items-center gap-3 mb-2">
                      {diag.status === 'COMPLETED' ? (
                        <CheckCircle className="h-5 w-5 text-green-500" />
                      ) : (
                        <AlertTriangle className="h-5 w-5 text-orange-500" />
                      )}
                      <span className="font-semibold">
                        {new Date(diag.triggered_at).toLocaleString('fr-FR')}
                      </span>
                      <Badge className={getStatusColor(diag.status)}>
                        {getStatusLabel(diag.status)}
                      </Badge>
                    </div>
                    <div className="grid grid-cols-4 gap-4 text-sm">
                      <div>
                        <span className="text-muted-foreground">Score initial:</span>
                        <span className="ml-2 font-semibold text-red-500">
                          {diag.previous_score}%
                        </span>
                      </div>
                      <div>
                        <span className="text-muted-foreground">Score final:</span>
                        <span className="ml-2 font-semibold text-green-500">
                          {diag.restored_score || '-'}%
                        </span>
                      </div>
                      <div>
                        <span className="text-muted-foreground">Durée:</span>
                        <span className="ml-2 font-semibold">
                          {diag.recovery_duration_minutes || '-'} min
                        </span>
                      </div>
                      <div>
                        <span className="text-muted-foreground">Causes:</span>
                        <span className="ml-2 font-semibold">
                          {diag.causes_identified.length}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </CardContent>
      </Card>

      {/* Snapshots */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Archive className="h-5 w-5" />
            Snapshots de Sécurité
          </CardTitle>
          <CardDescription>
            Sauvegardes d'état créées lors des recovery
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            {snapshots.length === 0 ? (
              <p className="text-center text-muted-foreground py-8">
                Aucun snapshot disponible
              </p>
            ) : (
              snapshots.map((snap) => (
                <div
                  key={snap.id}
                  className="flex items-center justify-between p-3 border rounded hover:bg-muted/50 transition-colors"
                >
                  <div className="flex-1">
                    <p className="font-mono text-sm">
                      {snap.checksum_sha256.substring(0, 16)}...
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {new Date(snap.snapshot_timestamp).toLocaleString('fr-FR')} • 
                      {snap.tables_included.length} tables
                    </p>
                  </div>
                  <Badge variant="outline">{snap.tables_included.length} tables</Badge>
                </div>
              ))
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
