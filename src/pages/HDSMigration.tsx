import { useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Checkbox } from '@/components/ui/checkbox';
import { useHDSMigration } from '@/hooks/useHDSMigration';
import {
  AlertTriangle,
  CheckCircle2,
  Circle,
  Clock,
  Download,
  FileText,
  Shield,
  Database,
  Lock,
  Server,
  AlertCircle,
  PlayCircle,
  RefreshCw,
} from 'lucide-react';

const HDSMigration = () => {
  const {
    phases,
    loading,
    runDataInventory,
    runGDPRAudit,
    runSecurityAudit,
    exportSchema,
    exportDataPreview,
    generateMigrationReport,
    generateHDSCompliancePDF,
    updateTaskStatus,
  } = useHDSMigration();

  const [auditResults, setAuditResults] = useState<any[]>([]);
  const [inventoryData, setInventoryData] = useState<any>(null);
  const [exportCommands, setExportCommands] = useState<any>(null);

  const overallProgress = Math.round(
    phases.reduce((acc, p) => acc + p.progress, 0) / phases.length
  );

  const criticalTasksPending = phases.reduce(
    (acc, p) => acc + p.tasks.filter((t) => t.critical && t.status === 'pending').length,
    0
  );

  const getPhaseStatusIcon = (status: string) => {
    switch (status) {
      case 'completed':
        return <CheckCircle2 className="h-5 w-5 text-green-500" />;
      case 'in_progress':
        return <PlayCircle className="h-5 w-5 text-blue-500" />;
      case 'blocked':
        return <AlertTriangle className="h-5 w-5 text-red-500" />;
      default:
        return <Circle className="h-5 w-5 text-muted-foreground" />;
    }
  };

  const getPhaseStatusBadge = (status: string) => {
    const variants: Record<string, any> = {
      completed: 'default',
      in_progress: 'secondary',
      blocked: 'destructive',
      pending: 'outline',
    };
    return <Badge variant={variants[status]}>{status.toUpperCase()}</Badge>;
  };

  const handleRunInventory = async () => {
    const data = await runDataInventory();
    setInventoryData(data);
  };

  const handleRunGDPRAudit = async () => {
    const results = await runGDPRAudit();
    setAuditResults(results);
  };

  const handleRunSecurityAudit = async () => {
    const results = await runSecurityAudit();
    setAuditResults([...auditResults, ...results]);
  };

  const handleExportPreview = async () => {
    const commands = await exportDataPreview();
    setExportCommands(commands);
  };

  return (
    <div className="container mx-auto p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Migration HDS</h1>
          <p className="text-muted-foreground mt-1">
            Hébergeur de Données de Santé - Plan de migration PROD France
          </p>
        </div>
        <div className="flex gap-2">
          <Button onClick={generateMigrationReport} disabled={loading} variant="outline">
            <FileText className="mr-2 h-4 w-4" />
            Rapport JSON
          </Button>
          <Button onClick={generateHDSCompliancePDF} disabled={loading}>
            <Download className="mr-2 h-4 w-4" />
            Rapport PDF HDS
          </Button>
        </div>
      </div>

      <Alert>
        <Shield className="h-4 w-4" />
        <AlertTitle>Migration Critique - Certification HDS Obligatoire</AlertTitle>
        <AlertDescription>
          Cette migration nécessite un hébergeur certifié HDS en France. Durée estimée : 6-8 semaines.
          Budget : 650-1750€/mois.
        </AlertDescription>
      </Alert>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">Progression Globale</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              <Progress value={overallProgress} className="h-2" />
              <p className="text-2xl font-bold">{overallProgress}%</p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">Tâches Critiques</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-orange-500" />
              <p className="text-2xl font-bold">{criticalTasksPending}</p>
              <span className="text-sm text-muted-foreground">en attente</span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">Phases Complétées</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 text-green-500" />
              <p className="text-2xl font-bold">
                {phases.filter((p) => p.status === 'completed').length}/{phases.length}
              </p>
            </div>
          </CardContent>
        </Card>
      </div>

      <Tabs defaultValue="overview" className="space-y-4">
        <TabsList>
          <TabsTrigger value="overview">Vue d'ensemble</TabsTrigger>
          <TabsTrigger value="audit">Audit & Validation</TabsTrigger>
          <TabsTrigger value="export">Export de Données</TabsTrigger>
          <TabsTrigger value="documentation">Documentation</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-4">
          <ScrollArea className="h-[600px] pr-4">
            {phases.map((phase) => (
              <Card key={phase.id} className="mb-4">
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      {getPhaseStatusIcon(phase.status)}
                      <div>
                        <CardTitle className="text-lg">{phase.phase}: {phase.title}</CardTitle>
                        <CardDescription>
                          {phase.tasks.length} tâches - {phase.tasks.filter(t => t.critical).length} critiques
                        </CardDescription>
                      </div>
                    </div>
                    {getPhaseStatusBadge(phase.status)}
                  </div>
                  <Progress value={phase.progress} className="h-2 mt-4" />
                </CardHeader>
                <CardContent>
                  <div className="space-y-3">
                    {phase.tasks.map((task) => (
                      <div
                        key={task.id}
                        className="flex items-start gap-3 p-3 rounded-lg border bg-card"
                      >
                        <Checkbox
                          checked={task.status === 'completed'}
                          onCheckedChange={(checked) =>
                            updateTaskStatus(phase.id, task.id, checked ? 'completed' : 'pending')
                          }
                        />
                        <div className="flex-1">
                          <div className="flex items-center gap-2">
                            <p className="font-medium">{task.title}</p>
                            {task.critical && (
                              <Badge variant="destructive" className="text-xs">
                                CRITIQUE
                              </Badge>
                            )}
                          </div>
                          <p className="text-sm text-muted-foreground mt-1">
                            {task.description}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            ))}
          </ScrollArea>
        </TabsContent>

        <TabsContent value="audit" className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Database className="h-5 w-5" />
                  Inventaire des Données
                </CardTitle>
                <CardDescription>
                  Cartographie des données sensibles (3 catégories HDS)
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <Button onClick={handleRunInventory} disabled={loading} className="w-full">
                  {loading ? (
                    <RefreshCw className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <PlayCircle className="mr-2 h-4 w-4" />
                  )}
                  Exécuter Inventaire
                </Button>

                {inventoryData && (
                  <div className="space-y-2 p-4 bg-muted rounded-lg">
                    <div className="flex justify-between">
                      <span className="text-sm">Catégorie 1 (Patients):</span>
                      <span className="font-bold">{inventoryData.category1_patients}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-sm">Catégorie 2 (Données de santé):</span>
                      <span className="font-bold">{inventoryData.category2_health_data}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-sm">Catégorie 3 (Métadonnées):</span>
                      <span className="font-bold">{inventoryData.category3_metadata}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-sm font-medium">Total Documents:</span>
                      <span className="font-bold">{inventoryData.total_documents}</span>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Shield className="h-5 w-5" />
                  Audit RGPD
                </CardTitle>
                <CardDescription>
                  Vérification conformité et purge automatique
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <Button onClick={handleRunGDPRAudit} disabled={loading} className="w-full">
                  {loading ? (
                    <RefreshCw className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <PlayCircle className="mr-2 h-4 w-4" />
                  )}
                  Exécuter Audit RGPD
                </Button>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Lock className="h-5 w-5" />
                  Audit de Sécurité
                </CardTitle>
                <CardDescription>
                  Chiffrement, TLS, RLS et secrets
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <Button onClick={handleRunSecurityAudit} disabled={loading} className="w-full">
                  {loading ? (
                    <RefreshCw className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <PlayCircle className="mr-2 h-4 w-4" />
                  )}
                  Exécuter Audit Sécurité
                </Button>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Server className="h-5 w-5" />
                  Configuration Infrastructure
                </CardTitle>
                <CardDescription>
                  Vérifications pré-migration
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                <div className="flex items-center gap-2 text-sm">
                  <AlertCircle className="h-4 w-4" />
                  <span>PostgreSQL 15+ requis</span>
                </div>
                <div className="flex items-center gap-2 text-sm">
                  <AlertCircle className="h-4 w-4" />
                  <span>pg_cron + pgcrypto requis</span>
                </div>
                <div className="flex items-center gap-2 text-sm">
                  <AlertCircle className="h-4 w-4" />
                  <span>TLS 1.3 minimum</span>
                </div>
                <div className="flex items-center gap-2 text-sm">
                  <AlertCircle className="h-4 w-4" />
                  <span>Chiffrement AES-256 au repos</span>
                </div>
              </CardContent>
            </Card>
          </div>

          {auditResults.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Résultats des Audits</CardTitle>
              </CardHeader>
              <CardContent>
                <ScrollArea className="h-[300px]">
                  <div className="space-y-3">
                    {auditResults.map((result, idx) => (
                      <Alert key={idx} variant={result.status === 'FAIL' ? 'destructive' : 'default'}>
                        <div className="flex items-start gap-3">
                          {result.status === 'PASS' && <CheckCircle2 className="h-5 w-5 text-green-500" />}
                          {result.status === 'WARN' && <AlertTriangle className="h-5 w-5 text-orange-500" />}
                          {result.status === 'FAIL' && <AlertCircle className="h-5 w-5 text-red-500" />}
                          <div className="flex-1">
                            <AlertTitle>{result.category}</AlertTitle>
                            <AlertDescription>{result.details}</AlertDescription>
                            {result.recommendations && (
                              <ul className="mt-2 list-disc list-inside text-sm">
                                {result.recommendations.map((rec: string, i: number) => (
                                  <li key={i}>{rec}</li>
                                ))}
                              </ul>
                            )}
                          </div>
                        </div>
                      </Alert>
                    ))}
                  </div>
                </ScrollArea>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="export" className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Download className="h-5 w-5" />
                  Export du Schéma
                </CardTitle>
                <CardDescription>
                  pg_dump --schema-only pour migration HDS
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <Button onClick={exportSchema} disabled={loading} className="w-full">
                  <Download className="mr-2 h-4 w-4" />
                  Générer Commande Export
                </Button>
                <Alert>
                  <FileText className="h-4 w-4" />
                  <AlertTitle>Commande à exécuter</AlertTitle>
                  <AlertDescription className="mt-2">
                    <code className="text-xs bg-muted p-2 rounded block">
                      pg_dump --schema-only --no-owner --no-privileges $SUPABASE_DB_URL {'>'}
                      schema_prod.sql
                    </code>
                  </AlertDescription>
                </Alert>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Download className="h-5 w-5" />
                  Export des Données
                </CardTitle>
                <CardDescription>
                  COPY avec filtre retention_state = 'LIVE'
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <Button onClick={handleExportPreview} disabled={loading} className="w-full">
                  <Download className="mr-2 h-4 w-4" />
                  Générer Commandes COPY
                </Button>
                {exportCommands && (
                  <ScrollArea className="h-[200px]">
                    <div className="space-y-2">
                      {exportCommands.commands.map((cmd: string, idx: number) => (
                        <Alert key={idx}>
                          <AlertDescription>
                            <code className="text-xs block">{cmd}</code>
                          </AlertDescription>
                        </Alert>
                      ))}
                    </div>
                  </ScrollArea>
                )}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Checklist Pré-Migration</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                <Alert>
                  <AlertTriangle className="h-4 w-4" />
                  <AlertTitle>Purge RGPD Complète</AlertTitle>
                  <AlertDescription>
                    Exécuter purge-sensitive-data avant export pour ne migrer que les données LIVE
                  </AlertDescription>
                </Alert>
                <Alert>
                  <AlertTriangle className="h-4 w-4" />
                  <AlertTitle>Anonymisation Tests</AlertTitle>
                  <AlertDescription>
                    Anonymiser tous les doc_id commençant par TEST- avant export
                  </AlertDescription>
                </Alert>
                <Alert>
                  <AlertTriangle className="h-4 w-4" />
                  <AlertTitle>Validation RGPD</AlertTitle>
                  <AlertDescription>
                    Obtenir status PASS sur validate-rgpd-compliance avant migration
                  </AlertDescription>
                </Alert>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="documentation" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Documentation HDS</CardTitle>
              <CardDescription>
                Références et guides pour la migration
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-3">
                <div className="p-4 border rounded-lg">
                  <h3 className="font-semibold mb-2">Hébergeurs HDS Certifiés (France)</h3>
                  <ul className="list-disc list-inside space-y-1 text-sm text-muted-foreground">
                    <li>Scaleway Dedibox/Instances + Managed Database</li>
                    <li>OVHcloud Database + Bare Metal</li>
                    <li>Outscale (3DS) - Cloud souverain français</li>
                    <li>Supabase Self-Hosted sur infrastructure HDS dédiée</li>
                  </ul>
                </div>

                <div className="p-4 border rounded-lg">
                  <h3 className="font-semibold mb-2">Critères Obligatoires</h3>
                  <ul className="list-disc list-inside space-y-1 text-sm text-muted-foreground">
                    <li>Certification HDS valide et à jour</li>
                    <li>Data residency France (hébergement physique en France)</li>
                    <li>PostgreSQL 15+ compatible avec extensions</li>
                    <li>Chiffrement au repos (AES-256) avec HSM</li>
                    <li>Chiffrement en transit (TLS 1.3 minimum)</li>
                    <li>Sauvegarde quotidienne + rétention 30j</li>
                    <li>Logs d'audit traçables et immuables</li>
                  </ul>
                </div>

                <div className="p-4 border rounded-lg">
                  <h3 className="font-semibold mb-2">Timeline Estimée</h3>
                  <div className="space-y-2 text-sm">
                    <div className="flex justify-between">
                      <span>Phase 1 (Audit):</span>
                      <span className="font-medium">1 semaine</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Phase 2 (Préparation infra):</span>
                      <span className="font-medium">2 semaines</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Phase 3 (Migration données):</span>
                      <span className="font-medium">1 semaine</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Phase 4 (Migration fonctions):</span>
                      <span className="font-medium">2 semaines</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Phase 5-8 (Tests + bascule):</span>
                      <span className="font-medium">2 semaines</span>
                    </div>
                    <div className="flex justify-between font-bold border-t pt-2 mt-2">
                      <span>Total:</span>
                      <span>6-8 semaines</span>
                    </div>
                  </div>
                </div>

                <div className="p-4 border rounded-lg">
                  <h3 className="font-semibold mb-2">Budget Estimé (mensuel)</h3>
                  <div className="space-y-2 text-sm">
                    <div className="flex justify-between">
                      <span>Base de données PostgreSQL HDS:</span>
                      <span className="font-medium">300-800€</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Storage HDS chiffré:</span>
                      <span className="font-medium">50-150€</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Compute Edge Functions:</span>
                      <span className="font-medium">100-300€</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Support hébergeur:</span>
                      <span className="font-medium">200-500€</span>
                    </div>
                    <div className="flex justify-between font-bold border-t pt-2 mt-2">
                      <span>Total mensuel:</span>
                      <span>650-1750€</span>
                    </div>
                  </div>
                </div>

                <Alert>
                  <Clock className="h-4 w-4" />
                  <AlertTitle>Fenêtre de Maintenance Recommandée</AlertTitle>
                  <AlertDescription>
                    Dimanche 2h-6h UTC (4h de downtime estimé). Communication aux utilisateurs 7 jours
                    avant. Conserver Lovable Cloud actif pendant 7 jours pour rollback.
                  </AlertDescription>
                </Alert>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
};

export default HDSMigration;
