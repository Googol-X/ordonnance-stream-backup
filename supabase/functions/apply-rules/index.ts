import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.80.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface ParsedTest {
  test_key: string;
  canonical_name: string;
  raw_label: string;
  confidence: number;
  panel_id: string | null;
}

interface UrgenceResult {
  niveau: string;
  deadline_hours: number | null;
  reason: string;
}

interface CategorizedConsignes {
  jeun: string[];
  restrictions: string[];
  timing: string[];
  transport: string[];
  autres: string[];
}

function normalizeText(text: string): string {
  return text
    .toUpperCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

function detectUrgence(textFull: string): UrgenceResult {
  const normalized = normalizeText(textFull);
  
  const urgentKeywords = ['URGENT', 'STAT', 'EN URGENCE', 'URGENCE VITALE'];
  const isUrgent = urgentKeywords.some(kw => normalized.includes(kw));
  
  if (isUrgent) {
    return {
      niveau: 'U1',
      deadline_hours: 2,
      reason: 'Mot-clé URGENT détecté dans l\'ordonnance'
    };
  }
  
  return {
    niveau: 'U0',
    deadline_hours: null,
    reason: 'Bilan standard'
  };
}

function categorizeConsignes(consignes: string[]): CategorizedConsignes {
  const categorized: CategorizedConsignes = {
    jeun: [],
    restrictions: [],
    timing: [],
    transport: [],
    autres: []
  };
  
  for (const consigne of consignes) {
    const normalized = normalizeText(consigne);
    
    if (normalized.includes('JEUN') || normalized.includes('A JEUN')) {
      categorized.jeun.push(consigne);
    } else if (normalized.includes('ALCOOL') || normalized.includes('EFFORT') || 
               normalized.includes('SPORT') || normalized.includes('PAS DE') ||
               normalized.includes('EVITER')) {
      categorized.restrictions.push(consigne);
    } else if (normalized.includes('MATIN') || normalized.includes('HEURE') || 
               normalized.includes('REPOS')) {
      categorized.timing.push(consigne);
    } else if (normalized.includes('GLACE') || normalized.includes('TRANSPORT') ||
               normalized.includes('CONSERVER')) {
      categorized.transport.push(consigne);
    } else {
      categorized.autres.push(consigne);
    }
  }
  
  return categorized;
}

function generatePatientMessage(
  tests: ParsedTest[],
  categorized: CategorizedConsignes,
  urgence: UrgenceResult,
  docId: string
): string {
  let message = '';
  
  // En-tête selon urgence
  if (urgence.niveau === 'U1') {
    message += '⚠️ URGENCE VITALE\n\n';
    message += '🚨 Rendez-vous immédiatement au laboratoire ou aux urgences.\n';
    message += `⏰ Délai maximum : ${urgence.deadline_hours}h\n\n`;
  } else {
    message += '📋 PRÉPARATION POUR VOS ANALYSES\n\n';
  }
  
  // Tests détectés
  message += `Tests détectés : ${tests.length}\n`;
  tests.slice(0, 10).forEach(t => {
    message += `• ${t.canonical_name}\n`;
  });
  if (tests.length > 10) {
    message += `... et ${tests.length - 10} autres tests\n`;
  }
  message += '\n';
  
  // Consignes par catégorie
  const hasConsignes = Object.values(categorized).some(arr => arr.length > 0);
  
  if (hasConsignes) {
    message += '⚠️ CONSIGNES À RESPECTER :\n\n';
    
    if (categorized.jeun.length > 0) {
      message += '🍽️ JEÛNE\n';
      categorized.jeun.forEach(c => message += `• ${c}\n`);
      message += '\n';
    }
    
    if (categorized.restrictions.length > 0) {
      message += '🚫 RESTRICTIONS\n';
      categorized.restrictions.forEach(c => message += `• ${c}\n`);
      message += '\n';
    }
    
    if (categorized.timing.length > 0) {
      message += '⏰ TIMING\n';
      categorized.timing.forEach(c => message += `• ${c}\n`);
      message += '\n';
    }
    
    if (categorized.transport.length > 0) {
      message += '📦 TRANSPORT/CONSERVATION\n';
      categorized.transport.forEach(c => message += `• ${c}\n`);
      message += '\n';
    }
    
    if (categorized.autres.length > 0) {
      message += '📝 AUTRES CONSIGNES\n';
      categorized.autres.forEach(c => message += `• ${c}\n`);
      message += '\n';
    }
  } else {
    message += '✅ Aucune consigne particulière\n\n';
  }
  
  message += '📞 Pour toute question, contactez le laboratoire.\n\n';
  message += `🔖 Référence : ${docId}\n`;
  
  return message;
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { doc_id } = await req.json();

    if (!doc_id) {
      return new Response(
        JSON.stringify({ error: "doc_id requis" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    console.log(`[apply-rules] Traitement doc_id=${doc_id}`);

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    // 1. Charger les données nécessaires
    console.log(`[apply-rules] Chargement des données...`);
    
    const [parsedResult, ocrResult, preanaResult] = await Promise.all([
      supabase.from("parsed_tests").select("tests_json").eq("doc_id", doc_id).maybeSingle(),
      supabase.from("ocr_payloads").select("payload_json").eq("doc_id", doc_id).maybeSingle(),
      supabase.from("dictionnaire_preanalytiques").select("*")
    ]);

    if (!parsedResult.data || !ocrResult.data) {
      throw new Error("Données parsed_tests ou ocr_payloads introuvables");
    }

    const testsExtraits = parsedResult.data.tests_json as ParsedTest[];
    const textFull = (ocrResult.data.payload_json as any)?.text_full || "";
    
    console.log(`[apply-rules] ${testsExtraits.length} tests extraits`);

    // 2. Agréger les consignes pré-analytiques
    console.log(`[apply-rules] Agrégation des consignes...`);
    const consignesSet = new Set<string>();
    
    for (const test of testsExtraits) {
      const preana = preanaResult.data?.find((p: any) => p.test_key === test.test_key);
      if (preana) {
        preana.consignes.forEach((c: string) => consignesSet.add(c));
      }
    }
    
    const consignes = Array.from(consignesSet);
    console.log(`[apply-rules] ${consignes.length} consignes uniques agrégées`);

    // 3. Détection d'urgence simplifiée
    console.log(`[apply-rules] Détection d'urgence...`);
    const urgence = detectUrgence(textFull);
    console.log(`[apply-rules] Niveau d'urgence: ${urgence.niveau} - ${urgence.reason}`);

    // 4. Catégoriser les consignes
    const categorized = categorizeConsignes(consignes);
    console.log(`[apply-rules] Consignes catégorisées: jeun=${categorized.jeun.length}, restrictions=${categorized.restrictions.length}, timing=${categorized.timing.length}`);

    // 5. Générer le message patient
    const messagePatient = generatePatientMessage(testsExtraits, categorized, urgence, doc_id);

    // 6. Flags simplifiés
    const flags: string[] = [];
    if (urgence.niveau !== 'U0') flags.push('urgence_detectee');
    if (testsExtraits.length === 0) flags.push('aucun_test');
    if (consignes.length === 0) flags.push('aucune_consigne');

    // 7. Enregistrer les résultats
    console.log(`[apply-rules] Enregistrement dans rules_outputs...`);
    const { error: insertError } = await supabase.from("rules_outputs").insert({
      doc_id,
      urgence_json: urgence,
      consignes_json: consignes,
      message_patient: messagePatient,
      flags_json: flags
    });

    if (insertError) {
      throw insertError;
    }

    console.log(`[apply-rules] ✅ Terminé avec succès`);

    return new Response(
      JSON.stringify({
        success: true,
        doc_id,
        urgence,
        nb_consignes: consignes.length,
        nb_tests: testsExtraits.length,
        flags,
        message_preview: messagePatient.substring(0, 200) + "..."
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );

  } catch (error) {
    console.error("[apply-rules] Erreur:", error);
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : "Erreur inconnue" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
