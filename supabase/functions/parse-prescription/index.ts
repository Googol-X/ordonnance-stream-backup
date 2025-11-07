import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.80.0";
import { resolveSynonym } from "../_shared/resolve-synonyms.ts";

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
  canonical_name: string;
  raw_label: string;
  confidence: number;
  panel_id: string | null;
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




// Matcher un test depuis le dictionnaire
function matchTest(
  text: string,
  testsDict: any[]
): { test_key: string; canonical_name: string; panel_id: string | null; similarity: number } | null {
  // Extraire le nom du test (avant les chiffres)
  const testNameMatch = text.match(/^([A-Za-zÀ-ÿ\s-]+)(?=\s*\d|$)/);
  const testName = testNameMatch ? testNameMatch[1].trim() : text;
  const normalized = normalizeText(testName);
  
  for (const test of testsDict) {
    // Match exact sur canonical_name
    if (normalizeText(test.canonical_name) === normalized) {
      return {
        test_key: test.test_key,
        canonical_name: test.canonical_name,
        panel_id: test.panel_id,
        similarity: 1.0
      };
    }
    
    // Match sur les synonymes
    for (const synonym of test.synonyms) {
      const normSynonym = normalizeText(synonym);
      if (normSynonym === normalized) {
        return {
          test_key: test.test_key,
          canonical_name: test.canonical_name,
          panel_id: test.panel_id,
          similarity: 0.95
        };
      }
      
      // Fuzzy match (distance Levenshtein ≤ 2)
      const distance = levenshteinDistance(normSynonym, normalized);
      if (distance <= 2 && distance > 0) {
        return {
          test_key: test.test_key,
          canonical_name: test.canonical_name,
          panel_id: test.panel_id,
          similarity: 0.85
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

    if (testsDictError) {
      console.error("[parse-prescription] Erreur de chargement du dictionnaire");
      throw new Error("Erreur de chargement du dictionnaire");
    }

    console.log(`[parse-prescription] Dictionnaire chargé: ${testsDict?.length || 0} tests`);

    // 3. Extraire les tests uniquement (pas de valeurs) - avec résolution synonymes
    const extracted: ParsedTest[] = [];

    for (const block of ocrPayload.blocks || []) {
      const blockText = block.content;
      
      // Utiliser d'abord la méthode legacy
      const matchedTest = matchTest(blockText, testsDict || []);

      if (matchedTest) {
        extracted.push({
          test_key: matchedTest.test_key,
          canonical_name: matchedTest.canonical_name,
          raw_label: blockText,
          confidence: matchedTest.similarity,
          panel_id: matchedTest.panel_id,
        });
      } else {
        // Fallback: utiliser la résolution de synonymes avancée
        const resolution = await resolveSynonym(blockText, supabase);
        if (resolution.confidence !== 'unknown') {
          extracted.push({
            test_key: resolution.test_key,
            canonical_name: resolution.canonical_name,
            raw_label: blockText,
            confidence: resolution.similarity,
            panel_id: null,
          });
        }
      }
    }

    // 4. Dédupliquer par test_key, garder la meilleure confidence
    const seen = new Map<string, ParsedTest>();
    for (const t of extracted) {
      const existing = seen.get(t.test_key);
      if (!existing || t.confidence > existing.confidence) {
        seen.set(t.test_key, t);
      }
    }
    const tests_extraits = Array.from(seen.values());

    // 5. Calculer les statistiques
    const stats = {
      nb_lignes_scannees: ocrPayload.blocks?.length || 0,
      nb_tests_identifies: tests_extraits.length,
      avg_confidence: tests_extraits.length > 0 
        ? tests_extraits.reduce((sum, t) => sum + t.confidence, 0) / tests_extraits.length 
        : 0,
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
        nom: t.canonical_name,
        test_key: t.test_key,
        confidence: t.confidence.toFixed(2)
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
