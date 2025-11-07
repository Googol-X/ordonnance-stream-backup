import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.80.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface DictionaryEntry {
  [key: string]: string; // test_key: consignes
}

// Extraction automatique de flags depuis les consignes
function extractFlags(consignes: string): string[] {
  const flags: string[] = [];
  const lower = consignes.toLowerCase();

  if (lower.includes("jeun") || lower.includes("à jeun")) {
    flags.push("contrainte_jeun");
  }
  if (lower.includes("alcool")) {
    flags.push("pas_alcool");
  }
  if (lower.includes("effort") || lower.includes("sport") || lower.includes("vélo")) {
    flags.push("pas_effort");
  }
  if (lower.includes("matin") || lower.includes("07h") || lower.includes("08h") || lower.includes("09h")) {
    flags.push("timing_matin");
  }
  if (lower.includes("repos")) {
    flags.push("repos_requis");
  }
  if (lower.includes("glace") || lower.includes("froid")) {
    flags.push("transport_glace");
  }
  if (lower.includes("éjaculation") || lower.includes("toilette") || lower.includes("milieu de jet")) {
    flags.push("preparation_speciale");
  }
  if (lower.includes("supplémentation") || lower.includes("arrêt") || lower.includes("arrêter")) {
    flags.push("arret_supplements");
  }

  return flags;
}

// Split consignes en phrases individuelles
function splitConsignes(consignes: string): string[] {
  if (consignes === "Aucune contrainte.") {
    return ["Aucune contrainte particulière"];
  }
  
  // Split par points ou virgules suivis d'espace
  return consignes
    .split(/\.\s+|\,\s+(?=[A-Z])/)
    .map(s => s.trim())
    .filter(s => s.length > 0)
    .map(s => s.endsWith(".") ? s : s + ".");
}

// Générer nom canonique depuis test_key
function generateCanonicalName(testKey: string): string {
  return testKey
    .split("_")
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

// Générer synonymes basiques
function generateSynonyms(testKey: string, canonicalName: string): string[] {
  const synonyms = [
    testKey.toUpperCase(),
    canonicalName.toUpperCase(),
    testKey.replace(/_/g, " ").toUpperCase(),
  ];

  // Cas particuliers courants
  const specialCases: { [key: string]: string[] } = {
    glycemie: ["GLU", "GLUCOSE", "GLYC"],
    hemoglobine: ["HB", "HGB", "HEMO"],
    leucocytes: ["WBC", "GB", "GLOBULES BLANCS"],
    plaquettes: ["PLT", "THROMBOCYTES"],
    creatinine: ["CREAT", "CREATININEMIE"],
    cholesterol_total: ["CHOL", "CHOLESTEROL"],
    triglycerides: ["TG", "TRIGL"],
    tsh: ["THYREOSTIMULINE"],
    vitamine_d: ["VIT D", "25-OH-D", "CHOLECALCIFEROL"],
    psa_total: ["PSA"],
  };

  if (specialCases[testKey]) {
    synonyms.push(...specialCases[testKey]);
  }

  return Array.from(new Set(synonyms));
}

// Assigner panel basé sur le test_key
function assignPanel(testKey: string): string | null {
  const panels: { [key: string]: string[] } = {
    hemato: ["hemoglobine", "hematocrite", "vcm", "ccmh", "tcmh", "leucocytes", "neutrophiles", "lymphocytes", "monocytes", "eosinophiles", "basophiles", "plaquettes"],
    glycemie: ["glycemie", "hba1c", "insuline", "c_peptide", "fructosamine", "ogtt_0h", "ogtt_1h", "ogtt_2h"],
    lipides: ["chol_total", "hdl", "ldl", "non_hdl", "triglycerides", "apo_a", "apo_b", "lp_a"],
    renal: ["creatinine", "uree", "acide_urique", "sodium", "potassium", "chlorures", "calcium", "phosphore", "magnesium"],
    hepatique: ["asat", "alat", "gamma_gt", "pal", "bilirubine_totale", "bilirubine_directe", "ldh"],
    thyroide: ["tsh", "t4_libre", "t3_libre", "thyroglobuline", "anti_tpo", "anti_tg"],
    vitamines: ["vitamine_d", "vitamine_b12", "folates", "vitamine_b6", "vitamine_b1"],
    hemostase: ["inr", "tp_prothrombine", "tca", "ddimeres", "fibrinogene"],
    marqueurs_tumoraux: ["psa_total", "psa_libre", "cea", "ca_125", "ca_15_3", "ca_19_9", "afp"],
  };

  for (const [panel, tests] of Object.entries(panels)) {
    if (tests.includes(testKey)) {
      return panel;
    }
  }

  return null;
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    // 🔒 VERROUILLAGE PRODUCTION - Bloquer les imports en PROD
    const { data: config } = await supabase
      .from("system_config")
      .select("config_value")
      .eq("config_key", "ENVIRONMENT")
      .maybeSingle();

    if (config?.config_value === "PRODUCTION") {
      console.warn("[IMPORT-BLOCKED] Tentative d'import en PRODUCTION");
      return new Response(
        JSON.stringify({ 
          error: "Dictionary imports are locked in PRODUCTION environment. Use PREPROD for testing." 
        }),
        { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const { dictionary } = await req.json();

    if (!dictionary || typeof dictionary !== "object") {
      return new Response(
        JSON.stringify({ error: "Invalid dictionary format. Expected object with test_key: consignes pairs" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const testsToInsert: any[] = [];
    const preanalytiquesToInsert: any[] = [];

    for (const [testKey, consignesRaw] of Object.entries(dictionary as DictionaryEntry)) {
      const canonicalName = generateCanonicalName(testKey);
      const synonyms = generateSynonyms(testKey, canonicalName);
      const panelId = assignPanel(testKey);

      testsToInsert.push({
        test_key: testKey,
        canonical_name: canonicalName,
        synonyms: synonyms,
        panel_id: panelId,
      });

      const consignesArray = splitConsignes(consignesRaw);
      const flags = extractFlags(consignesRaw);

      preanalytiquesToInsert.push({
        test_key: testKey,
        consignes: consignesArray,
        delai_optimal_heures: null,
        flags: flags,
      });
    }

    console.log(`Importing ${testsToInsert.length} tests...`);

    // Insert tests
    const { error: testsError } = await supabase
      .from("dictionnaire_tests")
      .upsert(testsToInsert, { onConflict: "test_key" });

    if (testsError) {
      console.error("Error inserting tests:", testsError);
      throw testsError;
    }

    // Insert preanalytiques
    const { error: preanaError } = await supabase
      .from("dictionnaire_preanalytiques")
      .upsert(preanalytiquesToInsert, { onConflict: "test_key" });

    if (preanaError) {
      console.error("Error inserting preanalytiques:", preanaError);
      throw preanaError;
    }

    return new Response(
      JSON.stringify({
        success: true,
        imported: testsToInsert.length,
        tests: testsToInsert.map(t => t.test_key),
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error: any) {
    console.error("Error in import-dictionnaire:", error);
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
