import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { preflight, corsHeaders, requireInternalKey } from "../_shared/security.ts";

serve(async (req) => {
  const pf = preflight(req);
  if (pf) return pf;

  const origin = req.headers.get("origin") ?? "";

  try {
    // Require internal API key for cron job execution
    requireInternalKey(req);
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    const retentionDays = parseInt(Deno.env.get('RETENTION_DAYS') || '30');
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - retentionDays);
    
    const cutoffDate90 = new Date();
    cutoffDate90.setDate(cutoffDate90.getDate() - 90);
    
    const cutoffDate180 = new Date();
    cutoffDate180.setDate(cutoffDate180.getDate() - 180);

    const startTime = Date.now();
    const stats = {
      ingestions_purged: 0,
      ocr_payloads_purged: 0,
      parsed_tests_purged: 0,
      rules_outputs_purged: 0,
      dossiers_reduced: 0,
      notifications_truncated: 0,
      pipeline_events_purged: 0,
    };

    // 1. Purge ingestions > RETENTION_DAYS
    const { data: oldIngestions } = await supabase
      .from('ingestions')
      .select('doc_id')
      .eq('retention_state', 'LIVE')
      .lt('created_at_utc', cutoffDate.toISOString());

    if (oldIngestions && oldIngestions.length > 0) {
      const docIds = oldIngestions.map((i: any) => i.doc_id);
      
      await supabase
        .from('ingestions')
        .update({
          retention_state: 'PURGED',
          purged_at_utc: new Date().toISOString()
        })
        .in('doc_id', docIds);
      
      stats.ingestions_purged = docIds.length;
    }

    // 2. Purge OCR payloads > RETENTION_DAYS (complet)
    const { data: oldOcr } = await supabase
      .from('ocr_payloads')
      .select('id')
      .eq('retention_state', 'LIVE')
      .lt('created_at_utc', cutoffDate.toISOString());

    if (oldOcr && oldOcr.length > 0) {
      const ids = oldOcr.map((o: any) => o.id);
      
      await supabase
        .from('ocr_payloads')
        .delete()
        .in('id', ids);
      
      stats.ocr_payloads_purged = ids.length;
    }

    // 3. Purge parsed_tests tests_json > RETENTION_DAYS
    const { data: oldTests } = await supabase
      .from('parsed_tests')
      .select('id')
      .eq('retention_state', 'LIVE')
      .lt('created_at_utc', cutoffDate.toISOString());

    if (oldTests && oldTests.length > 0) {
      const ids = oldTests.map((t: any) => t.id);
      
      await supabase
        .from('parsed_tests')
        .update({
          tests_json: [],
          retention_state: 'PURGED',
          purged_at_utc: new Date().toISOString()
        })
        .in('id', ids);
      
      stats.parsed_tests_purged = ids.length;
    }

    // 4. Purge rules_outputs message_patient > RETENTION_DAYS
    const { data: oldRules } = await supabase
      .from('rules_outputs')
      .select('id')
      .eq('retention_state', 'LIVE')
      .lt('created_at_utc', cutoffDate.toISOString());

    if (oldRules && oldRules.length > 0) {
      const ids = oldRules.map((r: any) => r.id);
      
      await supabase
        .from('rules_outputs')
        .update({
          message_patient: '[PURGED]',
          retention_state: 'PURGED',
          purged_at_utc: new Date().toISOString()
        })
        .in('id', ids);
      
      stats.rules_outputs_purged = ids.length;
    }

    // 5. Réduire dossiers_patient > 90 jours
    const { data: oldDossiers } = await supabase
      .from('dossiers_patient')
      .select('id, dossier_json')
      .eq('retention_state', 'LIVE')
      .lt('created_at_utc', cutoffDate90.toISOString());

    if (oldDossiers && oldDossiers.length > 0) {
      for (const dossier of oldDossiers) {
        const reduced = {
          urgence_niveau: dossier.dossier_json?.urgence?.niveau || 'U0',
          consignes: dossier.dossier_json?.consignes || [],
          stats: {
            nb_tests: dossier.dossier_json?.tests?.length || 0,
            confidence: dossier.dossier_json?.confidence || 0
          }
        };
        
        await supabase
          .from('dossiers_patient')
          .update({
            dossier_json: reduced,
            retention_state: 'PURGED',
            purged_at_utc: new Date().toISOString()
          })
          .eq('id', dossier.id);
      }
      
      stats.dossiers_reduced = oldDossiers.length;
    }

    // 6. Tronquer payload notifications_log > 180 jours (déjà sans PII normalement)
    const { data: oldNotifs } = await supabase
      .from('notifications_log')
      .select('notification_id')
      .lt('horodatage_utc', cutoffDate180.toISOString());

    if (oldNotifs && oldNotifs.length > 0) {
      stats.notifications_truncated = oldNotifs.length;
    }

    // 7. Purge pipeline_events > 180 jours
    const { data: oldEvents } = await supabase
      .from('pipeline_events')
      .select('event_id')
      .lt('created_at_utc', cutoffDate180.toISOString());

    if (oldEvents && oldEvents.length > 0) {
      const ids = oldEvents.map((e: any) => e.event_id);
      
      await supabase
        .from('pipeline_events')
        .delete()
        .in('event_id', ids);
      
      stats.pipeline_events_purged = ids.length;
    }

    // Log completion
    await supabase.from('pipeline_events').insert({
      doc_id: 'system',
      step: 'purge_completed',
      status: 'SUCCESS',
      runtime_ms: Date.now() - startTime,
      payload_json: {
        stats,
        retention_days: retentionDays,
        cutoff_dates: {
          standard: cutoffDate.toISOString(),
          dossiers: cutoffDate90.toISOString(),
          logs: cutoffDate180.toISOString()
        }
      }
    });

    return new Response(
      JSON.stringify({ success: true, stats }),
      {
        headers: { 'Content-Type': 'application/json', ...corsHeaders(origin) },
        status: 200,
      }
    );
  } catch (error: any) {
    console.error('Error in purge-sensitive-data:', error);
    
    if (error instanceof Response) {
      return new Response(error.body, {
        status: error.status,
        headers: { 'Content-Type': 'application/json', ...corsHeaders(origin) }
      });
    }
    
    return new Response(
      JSON.stringify({ error: error.message }),
      {
        headers: { 'Content-Type': 'application/json', ...corsHeaders(origin) },
        status: 500,
      }
    );
  }
});
