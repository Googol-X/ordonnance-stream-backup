import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    const retentionDays = parseInt(Deno.env.get('RETENTION_DAYS') || '30');
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - retentionDays);

    const issues: any[] = [];
    const stats = {
      total_checks: 0,
      passed: 0,
      warnings: 0,
      errors: 0
    };

    // Check 1: Pas de PII dans realtime_kpis_v2
    stats.total_checks++;
    const { data: kpisData } = await supabase
      .from('realtime_kpis_v2')
      .select('*')
      .limit(1);

    if (kpisData && kpisData.length > 0) {
      const firstRow = kpisData[0];
      const hasPII = JSON.stringify(firstRow).match(/@|phone|tel|email/i);
      
      if (hasPII) {
        issues.push({
          severity: 'ERROR',
          code: 'PII_IN_KPIS',
          message: 'PII détectée dans realtime_kpis_v2'
        });
        stats.errors++;
      } else {
        stats.passed++;
      }
    } else {
      stats.passed++;
    }

    // Check 2: Pas d'email ou téléphone dans pipeline_events
    stats.total_checks++;
    const { data: eventsWithPII } = await supabase
      .from('pipeline_events')
      .select('event_id, payload_json')
      .or('payload_json->email.not.is.null,payload_json->telephone.not.is.null')
      .limit(10);

    if (eventsWithPII && eventsWithPII.length > 0) {
      issues.push({
        severity: 'ERROR',
        code: 'PII_IN_LOGS',
        message: `${eventsWithPII.length} pipeline_events contiennent email/téléphone`,
        details: eventsWithPII.map((e: any) => e.event_id)
      });
      stats.errors++;
    } else {
      stats.passed++;
    }

    // Check 3: Pas d'OCR tokens > RETENTION_DAYS
    stats.total_checks++;
    const { data: oldOcrPayloads } = await supabase
      .from('ocr_payloads')
      .select('id')
      .lt('created_at_utc', cutoffDate.toISOString())
      .limit(10);

    if (oldOcrPayloads && oldOcrPayloads.length > 0) {
      issues.push({
        severity: 'WARNING',
        code: 'OLD_OCR_DATA',
        message: `${oldOcrPayloads.length}+ OCR payloads dépassent ${retentionDays} jours`,
        action: 'Exécuter purge-sensitive-data'
      });
      stats.warnings++;
    } else {
      stats.passed++;
    }

    // Check 4: Rétention appliquée
    stats.total_checks++;
    const { data: liveIngestions } = await supabase
      .from('ingestions')
      .select('doc_id')
      .eq('retention_state', 'LIVE')
      .lt('created_at_utc', cutoffDate.toISOString())
      .limit(10);

    if (liveIngestions && liveIngestions.length > 0) {
      issues.push({
        severity: 'WARNING',
        code: 'RETENTION_NOT_APPLIED',
        message: `${liveIngestions.length}+ ingestions LIVE dépassent ${retentionDays} jours`,
        action: 'Exécuter purge-sensitive-data'
      });
      stats.warnings++;
    } else {
      stats.passed++;
    }

    // Check 5: Email hashés dans notifications_log
    stats.total_checks++;
    const { data: notifsWithEmail } = await supabase
      .from('notifications_log')
      .select('notification_id, payload_envoye')
      .eq('canal', 'email')
      .limit(5);

    let hasPlainEmail = false;
    if (notifsWithEmail && notifsWithEmail.length > 0) {
      for (const notif of notifsWithEmail) {
        const payload = notif.payload_envoye;
        if (payload && typeof payload === 'object' && payload.to) {
          // Check si c'est un hash (64 caractères hex) ou un email
          if (!payload.to.match(/^[a-f0-9]{64}$/i) && payload.to.includes('@')) {
            hasPlainEmail = true;
            break;
          }
        }
      }
    }

    if (hasPlainEmail) {
      issues.push({
        severity: 'ERROR',
        code: 'PLAIN_EMAIL_IN_LOGS',
        message: 'Email en clair trouvé dans notifications_log.payload_envoye'
      });
      stats.errors++;
    } else {
      stats.passed++;
    }

    // Déterminer le statut global
    const status = stats.errors > 0 ? 'ERRORS' : (stats.warnings > 0 ? 'WARNINGS' : 'OK');

    // Sauvegarder le rapport
    await supabase.from('gdpr_reports').insert({
      status,
      issues,
      stats
    });

    // Log dans pipeline_events
    await supabase.from('pipeline_events').insert({
      doc_id: 'system',
      step: 'gdpr_scan',
      status: status === 'OK' ? 'SUCCESS' : 'WARNING',
      payload_json: { status, stats, issues_count: issues.length }
    });

    return new Response(
      JSON.stringify({ status, stats, issues }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200,
      }
    );
  } catch (error: any) {
    console.error('Error in gdpr-scan:', error);
    return new Response(
      JSON.stringify({ error: error.message }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 500,
      }
    );
  }
});
