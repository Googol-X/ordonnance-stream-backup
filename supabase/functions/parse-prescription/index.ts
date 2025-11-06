import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.80.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface OcrPayload {
  text_full: string;
  blocks: Array<{
    type: string;
    content: string;
    confidence: number;
    bbox: number[];
    page: number;
  }>;
  tokens: Array<{
    text: string;
    confidence: number;
    bbox: number[];
  }>;
}

interface ParsedTest {
  test_key: string;
  raw_label: string;
  valeur: number | null;
  unite: string | null;
  ref_min: number | null;
  ref_max: number | null;
  page: number;
  bbox: number[];
  confidence_ligne: number;
  panel_id: string | null;
  flags: string[];
}

// Distance de Levenshtein pour le matching fuzzy
function levenshteinDistance(a: string, b: string): number {
  const matrix: number[][] = [];

  for (let i = 0; i <= b.length; i++) {
    matrix[i] = [i];
  }

  for (let j = 0; j <= a.length; j++) {
    matrix[0][j] = j;
  }

  for (let i = 1; i <= b.length; i++) {
    for (let j = 1; j <= a.length; j++) {
      if (b.charAt(i - 1) === a.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1,
          matrix[i][j - 1] + 1,
          matrix[i - 1][j] + 1
        );
      }
    }
  }

  return matrix[b.length][a.length];
}

// Normaliser le texte
function normalizeText(text: string): string {
  return text
    .toUpperCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

// Extraire une valeur numérique
function extractNumericValue(text: string): number | null {
  const match = text.match(/\b\d+[.,]?\d*\b/);
  if (match) {
    return parseFloat(match[0].replace(",", "."));
  }
  return null;
}

// Extraire une plage de valeurs
function extractRange(text: string): { min: number | null; max: number | null } {
  const rangeMatch = text.match(/(\d+[.,]?\d*)\s*(?:–|-|to|à)\s*(\d+[.,]?\d*)/i);
  if (rangeMatch) {
    return {
      min: parseFloat(rangeMatch[1].replace(",", ".")),
      max: parseFloat(rangeMatch[2].replace(",", "."))
    };
  }
  return { min: null, max: null };
}

// Extraire l'unité
function extractUnit(text: string, unitsDict: any[]): string | null {
  const unitPattern = /(g\/dL|g\/L|mg\/dL|mg\/L|mmol\/L|UI\/L|µg\/L|ug\/L|µg\/dL|ng\/mL|ng\/dL|%)/gi;
  const match = text.match(unitPattern);
  
  if (match) {
    const foundUnit = match[0];
    // Normaliser via le dictionnaire
    for (const unitEntry of unitsDict) {
      if (unitEntry.unite_alternatives.some((alt: string) => 
        alt.toLowerCase() === foundUnit.toLowerCase()
      )) {
        return unitEntry.unite_standard;
      }
    }
    return foundUnit;
  }
  return null;
}

// Matcher un test depuis le dictionnaire
function matchTest(
  text: string,
  testsDict: any[]
): { test_key: string; canonical_name: string; panel_id: string | null } | null {
  // Extraire le premier mot ou groupe de mots (avant les chiffres)
  // Ex: "GLYCEMIE 1.12 g/L" -> "GLYCEMIE"
  // Ex: "CHOLESTEROL TOTAL 2.10 g/L" -> "CHOLESTEROL TOTAL"
  const testNameMatch = text.match(/^([A-Za-zÀ-ÿ\s-]+)(?=\s*\d|$)/);
  const testName = testNameMatch ? testNameMatch[1].trim() : text;
  const normalized = normalizeText(testName);
  
  for (const test of testsDict) {
    // Match exact
    if (normalizeText(test.canonical_name) === normalized) {
      return {
        test_key: test.test_key,
        canonical_name: test.canonical_name,
        panel_id: test.panel_id
      };
    }
    
    // Match sur les synonymes
    for (const synonym of test.synonyms) {
      const normSynonym = normalizeText(synonym);
      if (normSynonym === normalized) {
        return {
          test_key: test.test_key,
          canonical_name: test.canonical_name,
          panel_id: test.panel_id
        };
      }
      
      // Fuzzy match (distance Levenshtein ≤ 2)
      if (levenshteinDistance(normSynonym, normalized) <= 2) {
        return {
          test_key: test.test_key,
          canonical_name: test.canonical_name,
          panel_id: test.panel_id
        };
      }
    }
  }
  
  return null;
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const startTime = Date.now();

  try {
    const { doc_id } = await req.json();
    
    if (!doc_id) {
      throw new Error("doc_id est requis");
    }

    console.log(`[parse-prescription] Début du parsing pour doc_id: ${doc_id}`);

    // Initialiser Supabase client
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    // 1. Récupérer le payload OCR
    const { data: ocrData, error: ocrError } = await supabase
      .from("ocr_payloads")
      .select("payload_json")
      .eq("doc_id", doc_id)
      .single();

    if (ocrError || !ocrData) {
      console.error(`[parse-prescription] Payload OCR introuvable pour ${doc_id}:`, ocrError);
      throw new Error("Payload OCR introuvable");
    }

    const ocrPayload = ocrData.payload_json as OcrPayload;
    console.log(`[parse-prescription] Payload OCR chargé, ${ocrPayload.blocks?.length || 0} blocs`);

    // 2. Charger les dictionnaires
    const { data: testsDict, error: testsDictError } = await supabase
      .from("dictionnaire_tests")
      .select("*");

    const { data: unitsDict, error: unitsDictError } = await supabase
      .from("dictionnaire_unites")
      .select("*");

    if (testsDictError || unitsDictError) {
      console.error("[parse-prescription] Erreur de chargement des dictionnaires");
      throw new Error("Erreur de chargement des dictionnaires");
    }

    console.log(`[parse-prescription] Dictionnaires chargés: ${testsDict?.length || 0} tests, ${unitsDict?.length || 0} unités`);

    // 3. Parser les blocs
    const candidates: ParsedTest[] = [];

    for (const block of ocrPayload.blocks || []) {
      const blockText = block.content;
      const matchedTest = matchTest(blockText, testsDict || []);

      if (matchedTest) {
        const valeur = extractNumericValue(blockText);
        const unite = extractUnit(blockText, unitsDict || []);
        const range = extractRange(blockText);

        // Calculer la confidence de la ligne
        const relevantTokens = (ocrPayload.tokens || []).filter(
          token => 
            token.bbox[0] >= block.bbox[0] - 10 &&
            token.bbox[0] <= block.bbox[2] + 10
        );
        
        const avgConfidence = relevantTokens.length > 0
          ? relevantTokens.reduce((sum, t) => sum + t.confidence, 0) / relevantTokens.length
          : block.confidence;

        // Pénalité si valeur ou unité manquante
        let confidence_ligne = avgConfidence;
        const flags: string[] = [];
        
        if (!valeur) {
          confidence_ligne *= 0.8;
          flags.push("missing_value");
        }
        if (!unite) {
          confidence_ligne *= 0.9;
          flags.push("missing_unit");
        }

        if (confidence_ligne >= 0.80 || flags.length === 0) {
          candidates.push({
            test_key: matchedTest.test_key,
            raw_label: blockText,
            valeur,
            unite,
            ref_min: range.min,
            ref_max: range.max,
            page: block.page,
            bbox: block.bbox,
            confidence_ligne,
            panel_id: matchedTest.panel_id,
            flags: confidence_ligne < 0.80 ? ["low_confidence", ...flags] : flags
          });
        }
      }
    }

    // 4. Dédoublonner
    const uniqueTests = new Map<string, ParsedTest>();
    for (const test of candidates) {
      const existing = uniqueTests.get(test.test_key);
      if (!existing || test.confidence_ligne > existing.confidence_ligne) {
        uniqueTests.set(test.test_key, test);
      }
    }

    const tests_extraits = Array.from(uniqueTests.values());

    // 5. Calculer les statistiques
    const stats = {
      nb_lignes_detectees: ocrPayload.blocks?.length || 0,
      nb_tests_valides: tests_extraits.filter(t => t.confidence_ligne >= 0.80 && t.flags.length === 0).length,
      nb_low_confidence: tests_extraits.filter(t => t.flags.includes("low_confidence")).length
    };

    console.log(`[parse-prescription] Parsing terminé: ${tests_extraits.length} tests extraits`);

    // 6. Enregistrer le résultat
    const { error: insertError } = await supabase
      .from("parsed_tests")
      .insert({
        doc_id,
        tests_json: tests_extraits,
        stats_json: stats
      });

    if (insertError) {
      console.error("[parse-prescription] Erreur d'enregistrement:", insertError);
      throw new Error("Erreur d'enregistrement des tests parsés");
    }

    // 7. Mettre à jour le statut de l'ingestion
    await supabase
      .from("ingestions")
      .update({
        status: tests_extraits.length > 0 ? "SUCCESS" : "FAILED",
        runtime_ms: Date.now() - startTime
      })
      .eq("doc_id", doc_id);

    const response = {
      doc_id,
      nb_tests_extraits: tests_extraits.length,
      tests_apercu: tests_extraits.slice(0, 5).map(t => ({
        nom: t.raw_label,
        valeur: t.valeur,
        unite: t.unite,
        confidence: t.confidence_ligne.toFixed(2)
      })),
      stats
    };

    console.log(`[parse-prescription] Réponse envoyée en ${Date.now() - startTime}ms`);

    return new Response(JSON.stringify(response), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 200
    });

  } catch (error) {
    console.error("[parse-prescription] Erreur:", error);
    
    return new Response(
      JSON.stringify({
        error: error instanceof Error ? error.message : "Erreur inconnue"
      }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 500
      }
    );
  }
});
