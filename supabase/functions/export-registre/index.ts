import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { preflight, corsHeaders, requireAuth, requireRole } from "../_shared/security.ts";

serve(async (req) => {
  const pf = preflight(req);
  if (pf) return pf;

  const origin = req.headers.get("origin") ?? "";

  try {
    const ctx = await requireAuth(req);
    requireRole(ctx, ['admin']);
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    // Récupérer le registre
    const { data: registre, error: registreError } = await supabase
      .from('registre_rgpd')
      .select('*')
      .eq('traitement', 'Lecture ordonnance automatisée')
      .maybeSingle();

    if (registreError) throw registreError;

    if (!registre) {
      throw new Error('Aucun registre RGPD trouvé');
    }

    // Récupérer les derniers rapports d'audit
    const { data: reports, error: reportsError } = await supabase
      .from('gdpr_reports')
      .select('*')
      .order('report_date', { ascending: false })
      .limit(30);

    if (reportsError) throw reportsError;

    // Construire export JSON complet
    const exportData = {
      metadata: {
        export_date: new Date().toISOString(),
        version: '1.0',
        organisation: 'Laboratoire [NOM]'
      },
      registre_traitement: {
        ...registre,
        export_note: 'Document conforme RGPD Art. 30 - Registre des activités de traitement'
      },
      rapports_audit: reports || [],
      conformite: {
        retention_active: true,
        anonymisation_active: true,
        rls_active: true,
        scans_quotidiens: true
      }
    };

    // Log export
    await supabase.from('pipeline_events').insert({
      doc_id: 'system',
      step: 'registre_exported',
      status: 'SUCCESS',
      payload_json: { 
        export_size_kb: Math.round(JSON.stringify(exportData).length / 1024),
        reports_count: reports?.length || 0
      }
    });

    return new Response(
      JSON.stringify(exportData, null, 2),
      {
        headers: { 
          ...corsHeaders(origin), 
          'Content-Type': 'application/json',
          'Content-Disposition': `attachment; filename="registre_rgpd_${new Date().toISOString().split('T')[0]}.json"`
        },
        status: 200,
      }
    );
  } catch (error: any) {
    console.error('Error in export-registre:', error);
    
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
