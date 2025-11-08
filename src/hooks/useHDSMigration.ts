import { useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';

interface MigrationPhase {
  id: string;
  phase: string;
  title: string;
  status: 'pending' | 'in_progress' | 'completed' | 'blocked';
  progress: number;
  tasks: MigrationTask[];
}

interface MigrationTask {
  id: string;
  title: string;
  description: string;
  status: 'pending' | 'completed';
  critical: boolean;
}

interface AuditResult {
  category: string;
  status: 'PASS' | 'WARN' | 'FAIL';
  details: string;
  recommendations?: string[];
}

export const useHDSMigration = () => {
  const [loading, setLoading] = useState(false);
  const [phases, setPhases] = useState<MigrationPhase[]>([
    {
      id: 'phase-1',
      phase: 'Phase 1',
      title: 'Audit et Cartographie',
      status: 'pending',
      progress: 0,
      tasks: [
        {
          id: 'audit-sensitive-data',
          title: 'Inventaire des données sensibles',
          description: 'Identifier et catégoriser toutes les données de santé',
          status: 'pending',
          critical: true,
        },
        {
          id: 'audit-gdpr',
          title: 'Vérification conformité RGPD',
          description: 'Exécuter audit RGPD et résoudre tous les warnings',
          status: 'pending',
          critical: true,
        },
        {
          id: 'select-hds-host',
          title: 'Sélection hébergeur HDS',
          description: 'Choisir et valider l\'hébergeur HDS certifié',
          status: 'pending',
          critical: true,
        },
      ],
    },
    {
      id: 'phase-2',
      phase: 'Phase 2',
      title: 'Préparation Infrastructure HDS',
      status: 'pending',
      progress: 0,
      tasks: [
        {
          id: 'provision-db',
          title: 'Provisionner base de données HDS',
          description: 'PostgreSQL 15+ avec pg_cron et extensions',
          status: 'pending',
          critical: true,
        },
        {
          id: 'provision-storage',
          title: 'Configurer storage HDS',
          description: 'Bucket S3-compatible chiffré avec lifecycle policy',
          status: 'pending',
          critical: true,
        },
        {
          id: 'config-encryption',
          title: 'Configuration du chiffrement',
          description: 'Créer nouveaux peppers, configurer TLS 1.3, HSM',
          status: 'pending',
          critical: true,
        },
      ],
    },
    {
      id: 'phase-3',
      phase: 'Phase 3',
      title: 'Migration des Données',
      status: 'pending',
      progress: 0,
      tasks: [
        {
          id: 'export-schema',
          title: 'Export du schéma',
          description: 'pg_dump --schema-only',
          status: 'pending',
          critical: true,
        },
        {
          id: 'export-data',
          title: 'Export des données',
          description: 'Export par table avec vérification retention_state',
          status: 'pending',
          critical: true,
        },
        {
          id: 'import-hds',
          title: 'Import dans environnement HDS',
          description: 'Importer schéma et données avec validation',
          status: 'pending',
          critical: true,
        },
      ],
    },
    {
      id: 'phase-4',
      phase: 'Phase 4',
      title: 'Migration Edge Functions',
      status: 'pending',
      progress: 0,
      tasks: [
        {
          id: 'adapt-code',
          title: 'Adaptation du code',
          description: 'Mettre à jour URLs et chemins de storage',
          status: 'pending',
          critical: true,
        },
        {
          id: 'deploy-functions',
          title: 'Déploiement des fonctions',
          description: 'Deno Deploy ou conteneurisation sur infra HDS',
          status: 'pending',
          critical: true,
        },
        {
          id: 'config-secrets',
          title: 'Configuration des secrets',
          description: 'Créer les 14 secrets dans le vault HDS',
          status: 'pending',
          critical: true,
        },
      ],
    },
    {
      id: 'phase-5',
      phase: 'Phase 5',
      title: 'Configuration Jobs Automatisés',
      status: 'pending',
      progress: 0,
      tasks: [
        {
          id: 'setup-pgcron',
          title: 'Configurer pg_cron',
          description: 'Créer les jobs quotidiens et hebdomadaires',
          status: 'pending',
          critical: true,
        },
        {
          id: 'setup-monitoring',
          title: 'Configurer le monitoring',
          description: 'Alertes et dashboard de production',
          status: 'pending',
          critical: false,
        },
      ],
    },
    {
      id: 'phase-6',
      phase: 'Phase 6',
      title: 'Tests et Validation',
      status: 'pending',
      progress: 0,
      tasks: [
        {
          id: 'test-e2e',
          title: 'Tests E2E complets',
          description: 'Exécuter test runner sur environnement HDS',
          status: 'pending',
          critical: true,
        },
        {
          id: 'test-security',
          title: 'Tests de sécurité',
          description: 'Scan vulnérabilités, chiffrement, RLS',
          status: 'pending',
          critical: true,
        },
        {
          id: 'test-performance',
          title: 'Tests de performance',
          description: 'Load testing et validation P95 < 15s',
          status: 'pending',
          critical: true,
        },
      ],
    },
    {
      id: 'phase-7',
      phase: 'Phase 7',
      title: 'Bascule en Production',
      status: 'pending',
      progress: 0,
      tasks: [
        {
          id: 'plan-cutover',
          title: 'Planification de la bascule',
          description: 'Choisir fenêtre de maintenance et communiquer',
          status: 'pending',
          critical: true,
        },
        {
          id: 'execute-cutover',
          title: 'Exécution de la bascule',
          description: 'Export final, switch DNS, activation PROD',
          status: 'pending',
          critical: true,
        },
        {
          id: 'validate-cutover',
          title: 'Validation post-bascule',
          description: 'Tests E2E et monitoring initial',
          status: 'pending',
          critical: true,
        },
      ],
    },
    {
      id: 'phase-8',
      phase: 'Phase 8',
      title: 'Post-Migration',
      status: 'pending',
      progress: 0,
      tasks: [
        {
          id: 'monitoring-j7',
          title: 'Monitoring renforcé J+7',
          description: 'Surveillance quotidienne des métriques',
          status: 'pending',
          critical: true,
        },
        {
          id: 'audit-hds',
          title: 'Audit de conformité HDS',
          description: 'Générer rapport de conformité et DIA',
          status: 'pending',
          critical: true,
        },
        {
          id: 'documentation',
          title: 'Documentation finale',
          description: 'Runbook, procédures, formation équipes',
          status: 'pending',
          critical: false,
        },
      ],
    },
  ]);
  const { toast } = useToast();

  const runDataInventory = async () => {
    setLoading(true);
    try {
      // Count sensitive data across tables
      const inventory = {
        category1_patients: 0,
        category2_health_data: 0,
        category3_metadata: 0,
        total_documents: 0,
        retention_state: {} as Record<string, number>,
      };

      // Category 1: Patients (identity + health)
      const { count: patientsCount } = await supabase
        .from('patients')
        .select('*', { count: 'exact', head: true });
      inventory.category1_patients = patientsCount || 0;

      // Category 2: Health data
      const { count: ingestionsCount } = await supabase
        .from('ingestions')
        .select('*', { count: 'exact', head: true });
      inventory.category2_health_data = ingestionsCount || 0;
      inventory.total_documents = ingestionsCount || 0;

      // Check retention states
      const { data: retentionData } = await supabase
        .from('ingestions')
        .select('retention_state');
      
      if (retentionData) {
        retentionData.forEach((row: any) => {
          const state = row.retention_state || 'LIVE';
          inventory.retention_state[state] = (inventory.retention_state[state] || 0) + 1;
        });
      }

      // Category 3: Metadata
      const { count: eventsCount } = await supabase
        .from('pipeline_events')
        .select('*', { count: 'exact', head: true });
      inventory.category3_metadata = eventsCount || 0;

      toast({
        title: 'Inventaire des données complété',
        description: `${inventory.total_documents} documents, ${inventory.category1_patients} patients`,
      });

      return inventory;
    } catch (error: any) {
      toast({
        title: 'Erreur lors de l\'inventaire',
        description: error.message,
        variant: 'destructive',
      });
      throw error;
    } finally {
      setLoading(false);
    }
  };

  const runGDPRAudit = async (): Promise<AuditResult[]> => {
    setLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('gdpr-scan');
      
      if (error) throw error;

      const results: AuditResult[] = [];

      if (data.issues && data.issues.length > 0) {
        data.issues.forEach((issue: any) => {
          results.push({
            category: issue.type,
            status: issue.severity === 'CRITICAL' ? 'FAIL' : 'WARN',
            details: issue.description,
            recommendations: issue.action ? [issue.action] : [],
          });
        });
      } else {
        results.push({
          category: 'GDPR Compliance',
          status: 'PASS',
          details: 'Aucun problème détecté',
        });
      }

      toast({
        title: 'Audit RGPD complété',
        description: `${results.length} résultats trouvés`,
      });

      return results;
    } catch (error: any) {
      toast({
        title: 'Erreur lors de l\'audit RGPD',
        description: error.message,
        variant: 'destructive',
      });
      throw error;
    } finally {
      setLoading(false);
    }
  };

  const runSecurityAudit = async (): Promise<AuditResult[]> => {
    setLoading(true);
    try {
      // Run Supabase linter
      const { data, error } = await supabase.functions.invoke('check-pii-pepper');
      
      if (error) throw error;

      const results: AuditResult[] = [
        {
          category: 'PII_PEPPER Configuration',
          status: data.data.secret_exists ? 'PASS' : 'FAIL',
          details: data.message,
        },
      ];

      // Check TLS configuration
      results.push({
        category: 'TLS/SSL Configuration',
        status: 'WARN',
        details: 'Vérification manuelle requise sur l\'infrastructure HDS',
        recommendations: ['Valider TLS 1.3 minimum', 'Désactiver TLS 1.0/1.1/1.2'],
      });

      // Check encryption at rest
      results.push({
        category: 'Chiffrement au repos',
        status: 'WARN',
        details: 'Configuration à valider sur l\'hébergeur HDS',
        recommendations: ['Activer AES-256', 'Configurer HSM pour les clés'],
      });

      toast({
        title: 'Audit de sécurité complété',
        description: `${results.length} vérifications effectuées`,
      });

      return results;
    } catch (error: any) {
      toast({
        title: 'Erreur lors de l\'audit de sécurité',
        description: error.message,
        variant: 'destructive',
      });
      throw error;
    } finally {
      setLoading(false);
    }
  };

  const exportSchema = async () => {
    setLoading(true);
    try {
      toast({
        title: 'Export du schéma',
        description: 'Utilisez: pg_dump --schema-only --no-owner --no-privileges $SUPABASE_DB_URL > schema_prod.sql',
      });

      // Generate SQL documentation
      const tables = [
        'ingestions', 'parsed_tests', 'rules_outputs', 'dossiers_patient',
        'patients', 'ocr_payloads', 'pipeline_events', 'notifications_log',
        'dictionnaire_tests', 'dictionnaire_preanalytiques', 'dictionnaire_urgences',
        'system_config', 'circuit_breaker_state', 'production_alerts',
      ];

      const exportDoc = {
        timestamp: new Date().toISOString(),
        tables_count: tables.length,
        tables: tables,
        instructions: 'Exécuter pg_dump pour obtenir le schéma complet',
      };

      return exportDoc;
    } catch (error: any) {
      toast({
        title: 'Erreur lors de l\'export',
        description: error.message,
        variant: 'destructive',
      });
      throw error;
    } finally {
      setLoading(false);
    }
  };

  const exportDataPreview = async () => {
    setLoading(true);
    try {
      const preview = {
        timestamp: new Date().toISOString(),
        retention_filter: 'retention_state = LIVE',
        commands: [] as string[],
      };

      // Generate COPY commands for each table
      const tables = [
        'ingestions',
        'parsed_tests',
        'rules_outputs',
        'dossiers_patient',
        'ocr_payloads',
        'pipeline_events',
        'notifications_log',
      ];

      tables.forEach((table) => {
        preview.commands.push(
          `COPY (SELECT * FROM ${table} WHERE retention_state = 'LIVE') TO '/tmp/${table}.csv' WITH CSV HEADER;`
        );
      });

      toast({
        title: 'Commandes d\'export générées',
        description: `${preview.commands.length} commandes SQL prêtes`,
      });

      return preview;
    } catch (error: any) {
      toast({
        title: 'Erreur lors de la génération',
        description: error.message,
        variant: 'destructive',
      });
      throw error;
    } finally {
      setLoading(false);
    }
  };

  const generateHDSCompliancePDF = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('generate-hds-compliance-report');
      
      if (error) throw error;

      if (data.success && data.pdf_base64) {
        // Trigger download
        const link = document.createElement('a');
        link.href = `data:application/pdf;base64,${data.pdf_base64}`;
        link.download = data.download_filename;
        link.click();

        toast({
          title: 'Rapport PDF généré',
          description: `Score de conformité: ${data.compliance_score}%`,
        });

        return data;
      } else {
        throw new Error('Failed to generate PDF');
      }
    } catch (error: any) {
      toast({
        title: 'Erreur lors de la génération du PDF',
        description: error.message,
        variant: 'destructive',
      });
      throw error;
    } finally {
      setLoading(false);
    }
  };

  const generateMigrationReport = async () => {
    setLoading(true);
    try {
      const report = {
        generated_at: new Date().toISOString(),
        migration_status: 'NOT_STARTED',
        phases: phases,
        overall_progress: Math.round(
          phases.reduce((acc, p) => acc + p.progress, 0) / phases.length
        ),
        critical_tasks_pending: phases.reduce(
          (acc, p) => acc + p.tasks.filter((t) => t.critical && t.status === 'pending').length,
          0
        ),
        recommendations: [
          'Commencer par l\'audit complet (Phase 1)',
          'Sélectionner l\'hébergeur HDS certifié',
          'Prévoir une fenêtre de maintenance de 4h',
          'Conserver Lovable Cloud actif pendant 7 jours pour rollback',
        ],
        estimated_duration: '6-8 semaines',
        estimated_budget: '650-1750€/mois',
      };

      // Save report to pipeline_events
      await supabase.from('pipeline_events').insert([{
        doc_id: 'HDS_MIGRATION',
        step: 'migration_report',
        status: 'SUCCESS',
        payload_json: report as any,
      }]);

      toast({
        title: 'Rapport de migration généré',
        description: 'Rapport sauvegardé dans pipeline_events',
      });

      return report;
    } catch (error: any) {
      toast({
        title: 'Erreur lors de la génération du rapport',
        description: error.message,
        variant: 'destructive',
      });
      throw error;
    } finally {
      setLoading(false);
    }
  };

  const updateTaskStatus = (phaseId: string, taskId: string, status: 'pending' | 'completed') => {
    setPhases((prevPhases) =>
      prevPhases.map((phase) => {
        if (phase.id === phaseId) {
          const updatedTasks = phase.tasks.map((task) =>
            task.id === taskId ? { ...task, status } : task
          );
          const completedTasks = updatedTasks.filter((t) => t.status === 'completed').length;
          const progress = Math.round((completedTasks / updatedTasks.length) * 100);
          
          let phaseStatus: 'pending' | 'in_progress' | 'completed' | 'blocked' = 'pending';
          if (progress === 100) phaseStatus = 'completed';
          else if (progress > 0) phaseStatus = 'in_progress';

          return { ...phase, tasks: updatedTasks, progress, status: phaseStatus };
        }
        return phase;
      })
    );
  };

  return {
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
  };
};
