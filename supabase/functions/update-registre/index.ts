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

    // Vérifier si une entrée existe déjà
    const { data: existing } = await supabase
      .from('registre_rgpd')
      .select('id')
      .eq('traitement', 'Lecture ordonnance automatisée')
      .maybeSingle();

    const registreData = {
      traitement: 'Lecture ordonnance automatisée',
      base_legale: 'Consentement patient (RGPD Art. 6.1.a)',
      finalite: 'Extraction automatique des tests biologiques et consignes pré-analytiques',
      donnees_traitees: [
        'Texte OCR ordonnance',
        'Résultats tests biologiques',
        'Valeurs et unités',
        'Références min/max',
        'Email patient (hashé dans logs)',
        'Téléphone patient (hashé dans logs)',
        'Niveau urgence',
        'Consignes pré-analytiques'
      ],
      duree_conservation: retentionDays,
      sous_traitants: [
        {
          nom: 'Resend',
          finalite: 'Envoi emails notifications',
          garanties: 'RGPD compliant, DPA signé'
        },
        {
          nom: 'Supabase',
          finalite: 'Hébergement base de données',
          garanties: 'AWS Europe, RGPD compliant'
        }
      ],
      mesures_techniques: [
        `Purge automatique après ${retentionDays} jours`,
        'Anonymisation forte irréversible (SHA-256 + pepper)',
        'RLS Postgres par rôle',
        'Chiffrement transit + repos',
        'Audit trail complet',
        'Email hashés dans logs',
        'Pas de PII dans KPIs',
        'Scans RGPD quotidiens'
      ],
      dernier_update_utc: new Date().toISOString()
    };

    if (existing) {
      // Update
      await supabase
        .from('registre_rgpd')
        .update(registreData)
        .eq('id', existing.id);
    } else {
      // Insert
      await supabase
        .from('registre_rgpd')
        .insert(registreData);
    }

    // Log dans pipeline_events
    await supabase.from('pipeline_events').insert({
      doc_id: 'system',
      step: 'registre_updated',
      status: 'SUCCESS',
      payload_json: { retention_days: retentionDays }
    });

    return new Response(
      JSON.stringify({ success: true, data: registreData }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200,
      }
    );
  } catch (error: any) {
    console.error('Error in update-registre:', error);
    return new Response(
      JSON.stringify({ error: error.message }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 500,
      }
    );
  }
});
