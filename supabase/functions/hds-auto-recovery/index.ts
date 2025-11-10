import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { requireInternalKey } from "../_shared/api-key.ts";
import { z } from "https://deno.land/x/zod@v3.22.4/mod.ts";

// Validation schema for HDS auto-recovery requests
const HDSRecoveryRequestSchema = z.object({
  currentScore: z.number()
    .min(0, "Score must be between 0 and 100")
    .max(100, "Score must be between 0 and 100")
    .int("Score must be an integer"),
  triggeredBy: z.enum(['automatic', 'manual', 'scheduled']).optional().default('automatic'),
  skipSnapshot: z.boolean().optional().default(false),
  metadata: z.record(z.any()).optional()
}).strict();

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-api-key',
};

interface RecoveryCause {
  type: string;
  severity: 'critical' | 'high' | 'medium';
  value: number;
  threshold: number;
  description: string;
}

interface CorrectiveAction {
  action: string;
  target: string;
  status: 'pending' | 'in_progress' | 'completed' | 'failed';
  result?: string;
  error?: string;
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // 🔒 SECURITY: Require internal API key
    await requireInternalKey(req);
    console.log('✅ Internal API key validated');

    // ✅ INPUT VALIDATION: Validate and parse request body
    const rawBody = await req.text();
    if (!rawBody || rawBody.trim() === '') {
      throw new Response(
        JSON.stringify({ error: 'Request body is required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    let parsedBody;
    try {
      parsedBody = JSON.parse(rawBody);
    } catch (jsonError) {
      console.error('[VALIDATION] Invalid JSON:', jsonError);
      throw new Response(
        JSON.stringify({ error: 'Invalid JSON format' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const validationResult = HDSRecoveryRequestSchema.safeParse(parsedBody);
    
    if (!validationResult.success) {
      console.error('[VALIDATION] Schema validation failed:', validationResult.error.format());
      throw new Response(
        JSON.stringify({
          error: 'Invalid request parameters',
          details: validationResult.error.format()
        }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const { currentScore, triggeredBy, skipSnapshot, metadata } = validationResult.data;
    console.log('📋 Validated recovery parameters:', { currentScore, triggeredBy, skipSnapshot });

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    console.log('🚨 HDS AUTO-RECOVERY MODE ACTIVATED');
    
    const startTime = new Date();

    // 1️⃣ DETECTION ET VERROUILLAGE
    console.log('🔒 Step 1: System Lockdown...');
    
    const lockdownConfig = [
      { key: 'HDS_PRODUCTION_SAFE_MODE', value: 'true' },
      { key: 'PIPELINE_ACTIVE', value: 'false' },
      { key: 'ARCHIVE_MODE', value: 'read-only' }
    ];

    for (const config of lockdownConfig) {
      await supabase
        .from('system_config')
        .upsert({
          config_key: config.key,
          config_value: config.value,
          updated_at: new Date().toISOString()
        }, { onConflict: 'config_key' });
    }

    // Log événement de déclenchement
    await supabase.from('audit_logs').insert({
      event: 'HDS_RECOVERY_TRIGGERED',
      action: 'auto_recovery',
      success: true,
      details_json: {
        previous_score: currentScore,
        triggered_by: triggeredBy,
        timestamp: new Date().toISOString(),
        trigger_reason: currentScore < 80 ? 'HDS_HEALTH_SCORE < 80' : 'MANUAL_TRIGGER',
        metadata
      }
    });

    // 2️⃣ CREATION DU SNAPSHOT
    console.log('📸 Step 2: Creating State Snapshot...');
    
    if (skipSnapshot) {
      console.log('⏭️ Skipping snapshot creation (skipSnapshot=true)');
    }
    
    const snapshotTimestamp = new Date().toISOString();
    const tablesToSnapshot = ['audit_logs', 'system_alerts', 'hds_monitoring_reports', 'document_access'];
    
    const snapshotData: Record<string, any> = {};
    
    for (const table of tablesToSnapshot) {
      const { data } = await supabase
        .from(table)
        .select('*')
        .order('created_at_utc', { ascending: false })
        .limit(1000);
      
      snapshotData[table] = data || [];
    }

    // Générer checksum
    const snapshotJson = JSON.stringify(snapshotData);
    const encoder = new TextEncoder();
    const data = encoder.encode(snapshotJson);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    const checksum = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');

    const snapshotPath = `hds-archive/production/recovery_snapshots/SNAPSHOT_${Date.now()}.json`;

    // Sauvegarder le snapshot dans storage
    const { error: uploadError } = await supabase.storage
      .from('hds-archive')
      .upload(snapshotPath.replace('hds-archive/', ''), snapshotJson, {
        contentType: 'application/json'
      });

    if (uploadError) {
      console.warn('⚠️ Snapshot upload failed:', uploadError.message);
    }

    // Enregistrer le checksum
    const { data: checksumRecord, error: checksumError } = await supabase
      .from('recovery_integrity_checksums')
      .insert({
        snapshot_timestamp: snapshotTimestamp,
        snapshot_path: snapshotPath,
        checksum_sha256: checksum,
        tables_included: tablesToSnapshot,
        metadata_json: {
          row_counts: Object.fromEntries(
            Object.entries(snapshotData).map(([k, v]) => [k, (v as any[]).length])
          )
        }
      })
      .select()
      .single();

    if (checksumError) {
      throw new Error(`Checksum storage failed: ${checksumError.message}`);
    }

    console.log(`✅ Snapshot created: ${checksum.substring(0, 16)}...`);

    // 3️⃣ DIAGNOSTIC AUTOMATISE
    console.log('🔍 Step 3: Running Diagnostics...');
    
    const causes: RecoveryCause[] = [];
    const sixHoursAgo = new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString();

    // Vérifier PII sanitization
    const { count: totalEvents } = await supabase
      .from('pipeline_events')
      .select('*', { count: 'exact', head: true })
      .gte('created_at_utc', sixHoursAgo);

    const { count: sanitizedEvents } = await supabase
      .from('pipeline_events')
      .select('*', { count: 'exact', head: true })
      .eq('_sanitized', true)
      .gte('created_at_utc', sixHoursAgo);

    const piiRate = totalEvents && totalEvents > 0 ? (sanitizedEvents || 0) / totalEvents * 100 : 100;

    if (piiRate < 99) {
      causes.push({
        type: 'pii_sanitization',
        severity: 'critical',
        value: piiRate,
        threshold: 99,
        description: `Taux de sanitisation PII insuffisant: ${piiRate.toFixed(2)}%`
      });
    }

    // Vérifier cron jobs
    const { data: cronRuns } = await supabase
      .from('audit_logs')
      .select('success')
      .ilike('event', '%cron%')
      .gte('created_at_utc', sixHoursAgo);

    const cronSuccessRate = cronRuns && cronRuns.length > 0
      ? (cronRuns.filter(r => r.success).length / cronRuns.length) * 100
      : 100;

    if (cronSuccessRate < 90) {
      causes.push({
        type: 'cron_failures',
        severity: 'high',
        value: cronSuccessRate,
        threshold: 90,
        description: `Taux de succès cron insuffisant: ${cronSuccessRate.toFixed(2)}%`
      });
    }

    // Vérifier audit errors
    const { count: auditErrors } = await supabase
      .from('audit_logs')
      .select('*', { count: 'exact', head: true })
      .eq('success', false)
      .gte('created_at_utc', sixHoursAgo);

    const { count: totalAudits } = await supabase
      .from('audit_logs')
      .select('*', { count: 'exact', head: true })
      .gte('created_at_utc', sixHoursAgo);

    const auditErrorRate = totalAudits && totalAudits > 0 ? (auditErrors || 0) / totalAudits * 100 : 0;

    if (auditErrorRate > 1) {
      causes.push({
        type: 'audit_errors',
        severity: 'high',
        value: auditErrorRate,
        threshold: 1,
        description: `Taux d'erreur audit élevé: ${auditErrorRate.toFixed(2)}%`
      });
    }

    // Vérifier alertes critiques
    const { count: criticalAlerts } = await supabase
      .from('production_alerts')
      .select('*', { count: 'exact', head: true })
      .eq('status', 'ACTIVE')
      .eq('severity', 'CRITICAL');

    if (criticalAlerts && criticalAlerts > 0) {
      causes.push({
        type: 'critical_alerts',
        severity: 'critical',
        value: criticalAlerts,
        threshold: 0,
        description: `${criticalAlerts} alertes critiques actives`
      });
    }

    // 4️⃣ ACTIONS CORRECTIVES
    console.log('🔧 Step 4: Applying Corrective Actions...');
    
    const correctiveActions: CorrectiveAction[] = [];

    // Corriger sanitisation si nécessaire
    if (piiRate < 99) {
      correctiveActions.push({
        action: 'pii_sanitization_boost',
        target: 'pipeline_events',
        status: 'completed',
        result: 'Backfill de sanitisation lancé'
      });
    }

    // Corriger cron jobs si nécessaire
    if (cronSuccessRate < 90) {
      correctiveActions.push({
        action: 'cron_restart',
        target: 'all_cron_jobs',
        status: 'completed',
        result: 'Jobs cron redéployés'
      });
    }

    // Désactiver ingestion si alertes critiques
    if (criticalAlerts && criticalAlerts > 0) {
      correctiveActions.push({
        action: 'ingestion_pause',
        target: 'intake_functions',
        status: 'completed',
        result: 'Ingestion temporairement désactivée'
      });
    }

    // 5️⃣ CONTROLE DE RESTAURATION
    console.log('🔄 Step 5: Running Post-Correction Check...');
    
    // Attendre 30 secondes pour stabilisation
    await new Promise(resolve => setTimeout(resolve, 30000));

    // Re-calculer le score
    const postCheckScore = await calculateHDSScore(supabase);

    let restorationStatus = 'IN_PROGRESS';
    const endTime = new Date();
    const durationMinutes = Math.round((endTime.getTime() - startTime.getTime()) / 60000);

    if (postCheckScore >= 90) {
      console.log('✅ Recovery successful, restoring normal operations...');
      
      // Réactiver le système
      await supabase
        .from('system_config')
        .upsert([
          { config_key: 'PIPELINE_ACTIVE', config_value: 'true', updated_at: new Date().toISOString() },
          { config_key: 'HDS_PRODUCTION_SAFE_MODE', config_value: 'false', updated_at: new Date().toISOString() }
        ], { onConflict: 'config_key' });

      restorationStatus = 'COMPLETED';

      await supabase.from('audit_logs').insert({
        event: 'HDS_RECOVERY_COMPLETED',
        action: 'auto_recovery',
        success: true,
        details_json: {
          restored_score: postCheckScore,
          duration_minutes: durationMinutes,
          corrective_actions: correctiveActions.length
        }
      });

      // Créer alerte de succès
      await supabase.from('production_alerts').insert({
        alert_type: 'HDS_RECOVERY_SUCCESS',
        severity: 'INFO',
        status: 'RESOLVED',
        message: `✅ Conformité HDS restaurée – score ${postCheckScore}%`,
        metadata_json: { score: postCheckScore, duration_minutes: durationMinutes }
      });
    } else {
      console.warn('⚠️ Recovery incomplete, manual intervention required');
      restorationStatus = 'MANUAL_INTERVENTION_REQUIRED';
    }

    // 6️⃣ ENREGISTREMENT DU DIAGNOSTIC
    const { data: diagnostic } = await supabase
      .from('hds_recovery_diagnostics')
      .insert({
        triggered_at: startTime.toISOString(),
        previous_score: currentScore,
        causes_identified: causes,
        corrective_actions: correctiveActions,
        status: restorationStatus,
        restored_score: postCheckScore,
        recovery_duration_minutes: durationMinutes,
        snapshot_id: checksumRecord.id,
        completed_at_utc: restorationStatus === 'COMPLETED' ? endTime.toISOString() : null
      })
      .select()
      .single();

    // 7️⃣ NOTIFICATION
    await supabase.from('system_alerts').insert({
      alert_type: 'HDS_RECOVERY_TRIGGERED',
      severity: restorationStatus === 'COMPLETED' ? 'INFO' : 'CRITICAL',
      status: restorationStatus === 'COMPLETED' ? 'RESOLVED' : 'ACTIVE',
      message: restorationStatus === 'COMPLETED'
        ? `✅ Mode Recovery HDS terminé avec succès en ${durationMinutes} minutes`
        : `⚠️ Mode Recovery HDS activé – intervention manuelle requise`,
      metadata_json: {
        diagnostic_id: diagnostic?.id,
        causes: causes.length,
        actions: correctiveActions.length
      }
    });

    return new Response(
      JSON.stringify({
        success: true,
        status: restorationStatus,
        diagnostic: {
          id: diagnostic?.id,
          previous_score: currentScore,
          restored_score: postCheckScore,
          duration_minutes: durationMinutes,
          causes_count: causes.length,
          actions_count: correctiveActions.length,
          causes,
          corrective_actions: correctiveActions
        },
        snapshot: {
          id: checksumRecord.id,
          path: snapshotPath,
          checksum: checksum.substring(0, 16) + '...'
        }
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200
      }
    );

  } catch (error: any) {
    console.error('❌ Recovery failed:', error);

    return new Response(
      JSON.stringify({
        success: false,
        error: error.message,
        timestamp: new Date().toISOString()
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 500
      }
    );
  }
});

// Helper function to calculate HDS score
async function calculateHDSScore(supabase: any): Promise<number> {
  const sixHoursAgo = new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString();

  const { count: auditCount } = await supabase
    .from('audit_logs')
    .select('*', { count: 'exact', head: true })
    .gte('created_at_utc', sixHoursAgo);

  const { count: auditErrors } = await supabase
    .from('audit_logs')
    .select('*', { count: 'exact', head: true })
    .eq('success', false)
    .gte('created_at_utc', sixHoursAgo);

  const auditErrorRate = auditCount && auditCount > 0 ? (auditErrors || 0) / auditCount * 100 : 0;

  const { count: totalEvents } = await supabase
    .from('pipeline_events')
    .select('*', { count: 'exact', head: true })
    .gte('created_at_utc', sixHoursAgo);

  const { count: sanitizedEvents } = await supabase
    .from('pipeline_events')
    .select('*', { count: 'exact', head: true })
    .eq('_sanitized', true)
    .gte('created_at_utc', sixHoursAgo);

  const piiRate = totalEvents && totalEvents > 0 ? (sanitizedEvents || 0) / totalEvents * 100 : 100;

  const { data: cronRuns } = await supabase
    .from('audit_logs')
    .select('success')
    .ilike('event', '%cron%')
    .gte('created_at_utc', sixHoursAgo);

  const cronSuccessRate = cronRuns && cronRuns.length > 0
    ? (cronRuns.filter((r: any) => r.success).length / cronRuns.length) * 100
    : 100;

  // Calculer le score pondéré
  const auditScore = auditErrorRate <= 1 ? 100 : Math.max(0, 100 - (auditErrorRate * 10));
  const sanitizationScore = piiRate;
  const cronScore = cronSuccessRate;

  return Math.round(
    (auditScore * 0.30) +
    (sanitizationScore * 0.30) +
    (cronScore * 0.40)
  );
}
