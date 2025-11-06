import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { useIncidents } from "@/hooks/useIncidents";
import { 
  AlertTriangle, RefreshCw, Loader2, CheckCircle2, XCircle, 
  Activity, Search, AlertOctagon, Info
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

export default function Incidents() {
  const {
    loading,
    error,
    incidents,
    loadIncidents,
    detectIncidents,
    resolveIncident,
    updateIncidentStatus,
  } = useIncidents();

  const { toast } = useToast();
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [filterStatus, setFilterStatus] = useState('ACTIVE');
  const [filterSeverity, setFilterSeverity] = useState('ALL');
  const [selectedIncident, setSelectedIncident] = useState<any>(null);
  const [resolutionNotes, setResolutionNotes] = useState('');

  const handleDetectIncidents = async () => {
    setActionLoading('detect');
    try {
      const result = await detectIncidents();
      toast({
        title: "Détection terminée",
        description: `${result.incidents_detected} nouveaux incidents détectés`
      });
    } catch (err: any) {
      toast({
        title: "Erreur",
        description: err.message,
        variant: "destructive"
      });
    } finally {
      setActionLoading(null);
    }
  };

  const handleResolveAction = async (incidentId: string, action: string) => {
    setActionLoading(incidentId);
    try {
      await resolveIncident(incidentId, action, resolutionNotes, 'operator');
      toast({
        title: "Action exécutée",
        description: `Action "${action}" appliquée avec succès`
      });
      setSelectedIncident(null);
      setResolutionNotes('');
    } catch (err: any) {
      toast({
        title: "Erreur",
        description: err.message,
        variant: "destructive"
      });
    } finally {
      setActionLoading(null);
    }
  };

  const handleMarkResolved = async (incidentId: string) => {
    if (!resolutionNotes.trim()) {
      toast({
        title: "Notes requises",
        description: "Veuillez ajouter des notes de résolution",
        variant: "destructive"
      });
      return;
    }

    setActionLoading(incidentId);
    try {
      await resolveIncident(incidentId, 'resolve', resolutionNotes, 'operator');
      toast({
        title: "Incident résolu",
        description: "L'incident a été marqué comme résolu"
      });
      setSelectedIncident(null);
      setResolutionNotes('');
    } catch (err: any) {
      toast({
        title: "Erreur",
        description: err.message,
        variant: "destructive"
      });
    } finally {
      setActionLoading(null);
    }
  };

  const getSeverityBadge = (severity: string) => {
    switch (severity) {
      case 'CRITICAL':
        return <Badge variant="destructive" className="flex items-center gap-1">
          <AlertOctagon className="h-3 w-3" />CRITIQUE
        </Badge>;
      case 'WARNING':
        return <Badge className="bg-yellow-500 flex items-center gap-1">
          <AlertTriangle className="h-3 w-3" />AVERTISSEMENT
        </Badge>;
      case 'INFO':
        return <Badge variant="outline" className="flex items-center gap-1">
          <Info className="h-3 w-3" />INFO
        </Badge>;
      default:
        return <Badge>{severity}</Badge>;
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'ACTIVE':
        return <Badge variant="destructive"><XCircle className="h-3 w-3 mr-1" />ACTIF</Badge>;
      case 'INVESTIGATING':
        return <Badge className="bg-blue-500"><Search className="h-3 w-3 mr-1" />EN COURS</Badge>;
      case 'RESOLVED':
        return <Badge className="bg-green-500"><CheckCircle2 className="h-3 w-3 mr-1" />RÉSOLU</Badge>;
      case 'ARCHIVED':
        return <Badge variant="outline">ARCHIVÉ</Badge>;
      default:
        return <Badge>{status}</Badge>;
    }
  };

  const getActionButtons = (incident: any) => {
    const actions = [];

    switch (incident.incident_type) {
      case 'OCR':
        actions.push(
          <Button 
            key="freeze" 
            size="sm" 
            variant="destructive"
            onClick={() => handleResolveAction(incident.incident_id, 'freeze_pipeline')}
            disabled={actionLoading === incident.incident_id}
          >
            Geler Pipeline
          </Button>,
          <Button 
            key="reset" 
            size="sm" 
            variant="outline"
            onClick={() => handleResolveAction(incident.incident_id, 'reset_provider')}
            disabled={actionLoading === incident.incident_id}
          >
            Reset Provider
          </Button>
        );
        break;

      case 'PARSING':
        actions.push(
          <Button 
            key="review" 
            size="sm" 
            variant="outline"
            onClick={() => handleResolveAction(incident.incident_id, 'force_review')}
            disabled={actionLoading === incident.incident_id}
          >
            Forcer Revue
          </Button>,
          <Button 
            key="dict" 
            size="sm" 
            variant="outline"
            onClick={() => handleResolveAction(incident.incident_id, 'check_dictionary')}
            disabled={actionLoading === incident.incident_id}
          >
            Vérifier Dico
          </Button>
        );
        break;

      case 'NOTIFICATIONS':
        actions.push(
          <Button 
            key="dry" 
            size="sm" 
            variant="outline"
            onClick={() => handleResolveAction(incident.incident_id, 'enable_dry_run')}
            disabled={actionLoading === incident.incident_id}
          >
            Mode DRY RUN
          </Button>,
          <Button 
            key="test" 
            size="sm" 
            variant="outline"
            onClick={() => handleResolveAction(incident.incident_id, 'test_resend')}
            disabled={actionLoading === incident.incident_id}
          >
            Test Resend
          </Button>
        );
        break;

      case 'RGPD':
        actions.push(
          <Button 
            key="purge" 
            size="sm" 
            variant="destructive"
            onClick={() => handleResolveAction(incident.incident_id, 'force_purge')}
            disabled={actionLoading === incident.incident_id}
          >
            Purge Immédiate
          </Button>,
          <Button 
            key="interrupt" 
            size="sm" 
            variant="outline"
            onClick={() => handleResolveAction(incident.incident_id, 'interrupt_pipeline')}
            disabled={actionLoading === incident.incident_id}
          >
            Interrompre Pipeline
          </Button>
        );
        break;
    }

    return actions;
  };

  const filteredIncidents = incidents;

  return (
    <div className="container mx-auto p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Incident Response</h1>
          <p className="text-muted-foreground mt-2">
            Détection, classification et résolution des incidents pipeline
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Button
            onClick={() => loadIncidents(filterStatus, filterSeverity)}
            disabled={loading}
            variant="outline"
            size="sm"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </Button>
          <Button
            onClick={handleDetectIncidents}
            disabled={actionLoading === 'detect'}
            size="sm"
          >
            {actionLoading === 'detect' ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
                Détection...
              </>
            ) : (
              <>
                <Activity className="h-4 w-4 mr-2" />
                Lancer Détection
              </>
            )}
          </Button>
        </div>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertTitle>Erreur</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {/* Filters */}
      <Card>
        <CardHeader>
          <CardTitle>Filtres</CardTitle>
        </CardHeader>
        <CardContent className="flex gap-4">
          <div className="flex-1">
            <label className="text-sm font-medium mb-2 block">Status</label>
            <Select value={filterStatus} onValueChange={(val) => {
              setFilterStatus(val);
              loadIncidents(val, filterSeverity);
            }}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">Tous</SelectItem>
                <SelectItem value="ACTIVE">Actifs</SelectItem>
                <SelectItem value="INVESTIGATING">En cours</SelectItem>
                <SelectItem value="RESOLVED">Résolus</SelectItem>
                <SelectItem value="ARCHIVED">Archivés</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex-1">
            <label className="text-sm font-medium mb-2 block">Sévérité</label>
            <Select value={filterSeverity} onValueChange={(val) => {
              setFilterSeverity(val);
              loadIncidents(filterStatus, val);
            }}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">Tous</SelectItem>
                <SelectItem value="CRITICAL">Critique</SelectItem>
                <SelectItem value="WARNING">Avertissement</SelectItem>
                <SelectItem value="INFO">Info</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* Incidents List */}
      <div className="space-y-4">
        {filteredIncidents.map((incident) => (
          <Card key={incident.incident_id} className={incident.status === 'ACTIVE' ? 'border-2 border-red-500' : ''}>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <Badge variant="outline">{incident.incident_type}</Badge>
                  {getSeverityBadge(incident.severity)}
                  {getStatusBadge(incident.status)}
                </div>
                <span className="text-sm text-muted-foreground">
                  {new Date(incident.detected_at_utc).toLocaleString()}
                </span>
              </div>
              <CardTitle className="mt-2">{incident.title}</CardTitle>
              <CardDescription>{incident.description}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Symptoms */}
              <div>
                <h4 className="font-semibold text-sm mb-2">Symptômes:</h4>
                <pre className="text-xs bg-muted p-2 rounded">
                  {JSON.stringify(incident.symptoms_json, null, 2)}
                </pre>
              </div>

              {/* Metrics */}
              {Object.keys(incident.metrics_json || {}).length > 0 && (
                <div>
                  <h4 className="font-semibold text-sm mb-2">Métriques:</h4>
                  <pre className="text-xs bg-muted p-2 rounded">
                    {JSON.stringify(incident.metrics_json, null, 2)}
                  </pre>
                </div>
              )}

              {/* Actions Taken */}
              {incident.actions_taken?.length > 0 && (
                <div>
                  <h4 className="font-semibold text-sm mb-2">Actions effectuées:</h4>
                  <div className="space-y-1">
                    {incident.actions_taken.map((action: any, idx: number) => (
                      <div key={idx} className="text-xs bg-muted p-2 rounded">
                        <strong>{action.action}</strong> - {new Date(action.timestamp).toLocaleString()}
                        {action.notes && <div className="text-muted-foreground">{action.notes}</div>}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Action Buttons */}
              {incident.status === 'ACTIVE' && (
                <div className="flex gap-2 flex-wrap">
                  {getActionButtons(incident)}
                  
                  <Dialog open={selectedIncident?.incident_id === incident.incident_id} onOpenChange={(open) => {
                    if (!open) {
                      setSelectedIncident(null);
                      setResolutionNotes('');
                    }
                  }}>
                    <DialogTrigger asChild>
                      <Button 
                        size="sm" 
                        variant="outline"
                        onClick={() => setSelectedIncident(incident)}
                      >
                        <Search className="h-4 w-4 mr-1" />
                        Enquêter
                      </Button>
                    </DialogTrigger>
                    <DialogContent>
                      <DialogHeader>
                        <DialogTitle>Enquête incident</DialogTitle>
                        <DialogDescription>
                          Ajouter des notes et marquer comme résolu
                        </DialogDescription>
                      </DialogHeader>
                      <div className="space-y-4">
                        <Textarea
                          placeholder="Notes de résolution..."
                          value={resolutionNotes}
                          onChange={(e) => setResolutionNotes(e.target.value)}
                          rows={6}
                        />
                        <div className="flex gap-2">
                          <Button
                            onClick={() => handleMarkResolved(incident.incident_id)}
                            disabled={actionLoading === incident.incident_id}
                            className="flex-1"
                          >
                            {actionLoading === incident.incident_id ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <>
                                <CheckCircle2 className="h-4 w-4 mr-2" />
                                Marquer résolu
                              </>
                            )}
                          </Button>
                          <Button
                            variant="outline"
                            onClick={() => {
                              updateIncidentStatus(incident.incident_id, 'INVESTIGATING');
                              setSelectedIncident(null);
                            }}
                          >
                            En cours
                          </Button>
                        </div>
                      </div>
                    </DialogContent>
                  </Dialog>
                </div>
              )}

              {/* Resolution Notes */}
              {incident.status === 'RESOLVED' && incident.resolution_notes && (
                <div>
                  <h4 className="font-semibold text-sm mb-2">Notes de résolution:</h4>
                  <p className="text-sm bg-green-50 dark:bg-green-950 p-3 rounded">
                    {incident.resolution_notes}
                  </p>
                  <p className="text-xs text-muted-foreground mt-1">
                    Résolu par {incident.resolved_by} le {new Date(incident.resolved_at_utc).toLocaleString()}
                  </p>
                </div>
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      {filteredIncidents.length === 0 && !loading && (
        <Card>
          <CardContent className="text-center py-12">
            <CheckCircle2 className="h-12 w-12 mx-auto text-green-500 mb-4" />
            <p className="text-lg font-medium">Aucun incident trouvé</p>
            <p className="text-sm text-muted-foreground">
              {filterStatus === 'ACTIVE' ? 'Tout fonctionne correctement !' : 'Aucun incident avec ces filtres'}
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
