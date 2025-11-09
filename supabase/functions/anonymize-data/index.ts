import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { crypto } from "https://deno.land/std@0.168.0/crypto/mod.ts";
import { preflight, corsHeaders, requireAuth, requireRole } from "../_shared/security.ts";

async function hashWithPepper(value: string, pepper: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(value + pepper);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

serve(async (req) => {
  const pf = preflight(req);
  if (pf) return pf;

  const origin = req.headers.get("origin") ?? "";

  try {
    const ctx = await requireAuth(req);
    requireRole(ctx, ['admin']);
    const { doc_ids } = await req.json();
    
    if (!doc_ids || !Array.isArray(doc_ids)) {
      throw new Error('doc_ids array required');
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    const pepper = Deno.env.get('ANONYMIZATION_PEPPER') || 'default-pepper-change-me';
    const startTime = Date.now();
    const stats = { anonymized: 0, errors: 0 };

    for (const docId of doc_ids) {
      try {
        const hashedDocId = await hashWithPepper(docId, pepper);

        // Anonymiser ingestions
        const { data: ingestion } = await supabase
          .from('ingestions')
          .select('*')
          .eq('doc_id', docId)
          .eq('retention_state', 'LIVE')
          .single();

        if (ingestion) {
          await supabase
            .from('ingestions')
            .update({
              doc_id: hashedDocId,
              storage_uri: '***',
              reviewed_by: '***',
              rejection_reason: null,
              error_message: null,
              retention_state: 'ANONYMIZED',
              purged_at_utc: new Date().toISOString()
            })
            .eq('doc_id', docId);
        }

        // Anonymiser parsed_tests
        await supabase
          .from('parsed_tests')
          .update({
            doc_id: hashedDocId,
            tests_json: [],
            retention_state: 'ANONYMIZED',
            purged_at_utc: new Date().toISOString()
          })
          .eq('doc_id', docId);

        // Anonymiser rules_outputs
        const { data: rulesOutput } = await supabase
          .from('rules_outputs')
          .select('urgence_json, consignes_json')
          .eq('doc_id', docId)
          .single();

        if (rulesOutput) {
          await supabase
            .from('rules_outputs')
            .update({
              doc_id: hashedDocId,
              message_patient: '***',
              flags_json: [],
              retention_state: 'ANONYMIZED',
              purged_at_utc: new Date().toISOString()
            })
            .eq('doc_id', docId);
        }

        // Supprimer OCR payloads
        await supabase
          .from('ocr_payloads')
          .delete()
          .eq('doc_id', docId);

        // Anonymiser dossiers_patient
        const { data: dossier } = await supabase
          .from('dossiers_patient')
          .select('dossier_json')
          .eq('doc_id', docId)
          .single();

        if (dossier) {
          const anonymizedDossier = {
            urgence_niveau: dossier.dossier_json?.urgence?.niveau || 'U0',
            nb_tests: dossier.dossier_json?.tests?.length || 0,
            confidence: dossier.dossier_json?.confidence || 0
          };

          await supabase
            .from('dossiers_patient')
            .update({
              doc_id: hashedDocId,
              dossier_json: anonymizedDossier,
              retention_state: 'ANONYMIZED',
              purged_at_utc: new Date().toISOString()
            })
            .eq('doc_id', docId);
        }

        stats.anonymized++;
      } catch (err: any) {
        console.error(`Error anonymizing ${docId}:`, err);
        stats.errors++;
      }
    }

    // Log completion
    await supabase.from('pipeline_events').insert({
      doc_id: 'system',
      step: 'anonymization_completed',
      status: stats.errors === 0 ? 'SUCCESS' : 'PARTIAL',
      runtime_ms: Date.now() - startTime,
      payload_json: { stats, doc_count: doc_ids.length }
    });

    return new Response(
      JSON.stringify({ success: true, stats }),
      {
        headers: { 'Content-Type': 'application/json', ...corsHeaders(origin) },
        status: 200,
      }
    );
  } catch (error: any) {
    console.error('Error in anonymize-data:', error);
    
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
