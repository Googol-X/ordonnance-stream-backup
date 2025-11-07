import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    // Générer un doc_id unique pour le test
    const timestamp = new Date().getTime();
    const docId = `TEST-U1-${timestamp}`;

    console.log(`🧪 Création d'un document de test U1: ${docId}`);

    // 1. Créer l'ingestion
    const { error: ingestionError } = await supabase
      .from('ingestions')
      .insert({
        doc_id: docId,
        status: 'SUCCESS',
        ocr_vendor: 'test',
        storage_uri: `test://ordonnances/${docId}.pdf`,
        confidence_global: 0.95,
        pages: 1,
        runtime_ms: 1000,
        ocr_version: 'test-v1',
      });

    if (ingestionError) {
      console.error('Erreur insertion ingestion:', ingestionError);
      throw ingestionError;
    }

    // 2. Créer les tests parsés avec des valeurs critiques U1
    const testsCritiques = [
      {
        test_name: "Troponine I",
        valeur: "2.5",
        unite: "ng/mL",
        interpretation: "CRITIQUE - Infarctus du myocarde",
        confidence: 0.95
      },
      {
        test_name: "D-dimères",
        valeur: "8500",
        unite: "ng/mL",
        interpretation: "CRITIQUE - Embolie pulmonaire suspectée",
        confidence: 0.92
      },
      {
        test_name: "Potassium",
        valeur: "6.8",
        unite: "mmol/L",
        interpretation: "CRITIQUE - Hyperkaliémie sévère",
        confidence: 0.98
      }
    ];

    const { error: parsedError } = await supabase
      .from('parsed_tests')
      .insert({
        doc_id: docId,
        tests_json: testsCritiques,
        stats_json: {
          nb_tests_valides: 3,
          nb_low_confidence: 0,
          avg_confidence: 0.95
        }
      });

    if (parsedError) {
      console.error('Erreur insertion parsed_tests:', parsedError);
      throw parsedError;
    }

    // 3. Créer le rules_output avec urgence U1
    const urgenceU1 = {
      niveau: "U1",
      raison: "⚠️ URGENCE VITALE DÉTECTÉE (TEST)",
      delai_heures: 1,
      tests_critiques: [
        "Troponine I: 2.5 ng/mL - Infarctus du myocarde",
        "D-dimères: 8500 ng/mL - Embolie pulmonaire",
        "Potassium: 6.8 mmol/L - Hyperkaliémie sévère"
      ]
    };

    const consignes = [
      {
        test: "Troponine I",
        consigne: "Transport immédiat en USIC. ECG en urgence. Appel cardiologue de garde.",
        priorite: "URGENCE_VITALE"
      },
      {
        test: "D-dimères",
        consigne: "Angioscanner thoracique en urgence. Traitement anticoagulant à débuter.",
        priorite: "URGENCE_VITALE"
      },
      {
        test: "Potassium",
        consigne: "Monitoring cardiaque continu. Gluconate de calcium IV. Insuline + glucose.",
        priorite: "URGENCE_VITALE"
      }
    ];

    const messagePatient = `🚨 ALERTE URGENCE VITALE (TEST)

Bonjour,

Ceci est un MESSAGE DE TEST pour vérifier le système de notifications d'urgence.

Les résultats de vos analyses montrent des valeurs CRITIQUES nécessitant une prise en charge IMMÉDIATE :

⚠️ Troponine élevée - Suspicion d'infarctus
⚠️ D-dimères très élevés - Risque d'embolie pulmonaire  
⚠️ Potassium critique - Risque cardiaque

🏥 RENDEZ-VOUS IMMÉDIATEMENT AUX URGENCES

Ce test permet de vérifier que les alertes sont bien envoyées aux équipes médicales.

---
Ceci est un test automatique - Document: ${docId}`;

    const { error: rulesError } = await supabase
      .from('rules_outputs')
      .insert({
        doc_id: docId,
        urgence_json: urgenceU1,
        consignes_json: consignes,
        message_patient: messagePatient,
        flags_json: ['TEST', 'U1', 'URGENCE_VITALE']
      });

    if (rulesError) {
      console.error('Erreur insertion rules_outputs:', rulesError);
      throw rulesError;
    }

    // 4. Appeler l'edge function notify-urgency pour envoyer les notifications
    console.log('📧 Appel de notify-urgency pour envoi des notifications...');
    
    const { data: notifData, error: notifError } = await supabase.functions.invoke('notify-urgency', {
      body: {
        doc_id: docId,
        urgence_niveau: "U1",
        raison: urgenceU1.raison,
        delai_heures: 1,
        nb_tests_critiques: 3,
      }
    });

    if (notifError) {
      console.error('Erreur notify-urgency:', notifError);
      throw notifError;
    }

    console.log('✅ Notifications envoyées:', notifData);

    return new Response(
      JSON.stringify({
        success: true,
        doc_id: docId,
        message: "Document de test U1 créé avec succès et notifications envoyées",
        urgence: urgenceU1,
        notifications: notifData
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200,
      }
    );

  } catch (error: any) {
    console.error('❌ Erreur dans test-u1-notification:', error);
    return new Response(
      JSON.stringify({
        success: false,
        error: error.message,
        details: error.toString()
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 500,
      }
    );
  }
});
