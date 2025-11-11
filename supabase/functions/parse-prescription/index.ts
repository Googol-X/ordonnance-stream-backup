import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.80.0";
import { resolveSynonym } from "../_shared/resolve-synonyms.ts";
import { logEvent } from "../_shared/secure-logger.ts";
import { sanitizePII } from "../_shared/sanitize.ts";
import { getOCRConfig } from "../_shared/ocr-config.ts";
import { corsHeaders, requireInternalKey } from "../_shared/security-v2.ts";
import { DocIdRequestSchema, validateRequest } from "../_shared/validation.ts";

const TIMEOUT_MS = 15000; // 15 secondes

/**
 * Récupère la config MOCK_OCR depuis les secrets
 */
function getMockOCR(): { text: string; confidence: number; lang?: string } | null {
  try {
    const raw = Deno.env.get("MOCK_OCR");
    if (!raw) return null;
    const cfg = JSON.parse(raw);
    return cfg.enabled ? cfg.payload : null;
  } catch {
    return null;
  }
}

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

// Normaliser le texte v1.1 - lowercase, retrait accents, normalisation espaces
function normalizeText(text: string): string {
  return text
    .toLowerCase()  // lowercase au lieu de uppercase
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")  // retirer les accents
    .replace(/[-\.\/,;:]/g, " ")  // remplacer tirets, points par espaces
    .replace(/\s+/g, " ")  // collapse espaces multiples
    .trim();
}

// Mapping synonymes minimal v1.1 - Extended for E2E
const SYNONYM_MAPPING: Record<string, string> = {
  "hba1c": "hba1c",
  "hb a1c": "hba1c",
  "hemoglobine glyquee": "hba1c",
  "cholesterol total": "cholesterol_total",
  "cholestérol total": "cholesterol_total",
  "chol total": "cholesterol_total",
  "glycemie": "glycemie",
  "glycémie": "glycemie",
  "glycemie a jeun": "glycemie",
  "glucose": "glycemie",
  "troponine": "troponine_i",
  "troponine i": "troponine_i",
  "troponine i ultrasensible": "troponine_i",
  "trop i": "troponine_i",
  "d dimeres": "d_dimeres",
  "d-dimeres": "d_dimeres",
  "d dimères": "d_dimeres",
  "d-dimères": "d_dimeres",
  "nt probnp": "nt_probnp",
  "nt-probnp": "nt_probnp",
  "ntprobnp": "nt_probnp",
  "pro bnp": "nt_probnp",
  "tsh": "tsh",
  "tsh ultrasensible": "tsh",
  "tsh ultra sensible": "tsh",
  "thyreostimuline": "tsh",
  "vitamine d": "vitamine_d",
  "vit d": "vitamine_d",
  "25 oh d": "vitamine_d",
  "25oh vitamine d": "vitamine_d",
  "nfs": "numeration_formule_sanguine",
  "numération formule sanguine": "numeration_formule_sanguine",
  "hemogramme": "numeration_formule_sanguine",
};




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
  const origin = req.headers.get("origin") ?? "";
  const headers = corsHeaders(origin);

  if (req.method === "OPTIONS") {
    return new Response(null, { headers });
  }

  // Require internal API key (service-to-service calls only)
  try {
    requireInternalKey(req);
  } catch (error) {
    return new Response(
      JSON.stringify({ error: "Unauthorized" }),
      { status: 403, headers: { ...headers, "Content-Type": "application/json" } }
    );
  }

  const startTime = Date.now();

  // Wrapper de timeout
  const timeoutPromise = new Promise((_, reject) =>
    setTimeout(() => reject(new Error("Timeout: traitement dépassé 15s")), TIMEOUT_MS)
  );

  const processRequest = async () => {
    try {
      // Validate input with centralized validation
      const { doc_id } = await validateRequest(req, DocIdRequestSchema);
    
    if (!doc_id) {
      throw new Error("doc_id est requis");
    }

    console.log(`[parse-prescription] Début du parsing pour doc_id: ${doc_id}`);

    // Initialiser Supabase client
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    // 1. Utiliser le helper OCR config pour déterminer le mode
    const ocrConfig = getOCRConfig();
    let ocrPayload: OcrPayload;
    
    if (ocrConfig.mockEnabled) {
      // Mode MOCK: utiliser mockPayload ou fallback getMockOCR()
      const mockData = ocrConfig.mockPayload || getMockOCR();
      const textLen = mockData?.text?.length || 0;
      console.log(`[parse-prescription] 🎭 Mode MOCK_OCR activé | FREE_MODE=true | Text hash=sha6(${textLen})`);
      console.log(`[parse-prescription] ⚠️ Google Vision désactivé (mock enabled) - aucun appel payant`);
      
      // Adapter le format simplifié du mock vers le format attendu
      ocrPayload = {
        text_full: mockData?.text || "",
        blocks: [],
        tokens: []
      };
      console.log(`[parse-prescription] Mock OCR chargé: ${textLen} caractères`);
      
      // 🔧 CORRECTION: Sauvegarder le mock dans ocr_payloads pour apply-rules
      const { error: ocrInsertError } = await supabase
        .from("ocr_payloads")
        .upsert({
          doc_id,
          payload_json: ocrPayload
        }, {
          onConflict: 'doc_id'
        });
      
      if (ocrInsertError) {
        console.error("[parse-prescription] ⚠️ Erreur sauvegarde mock OCR:", ocrInsertError);
      } else {
        console.log("[parse-prescription] ✅ Mock OCR sauvegardé dans ocr_payloads pour apply-rules");
      }
    } else {
      // Mode production: récupérer depuis la DB
      const { data: ocrData, error: ocrError } = await supabase
        .from("ocr_payloads")
        .select("payload_json")
        .eq("doc_id", doc_id)
        .single();

      if (ocrError || !ocrData) {
        console.error(`[parse-prescription] Payload OCR introuvable pour ${doc_id}:`, ocrError);
        throw new Error("Payload OCR introuvable");
      }

      ocrPayload = ocrData.payload_json as OcrPayload;
      console.log(`[parse-prescription] Payload OCR chargé, ${ocrPayload.blocks?.length || 0} blocs`);
    }

    // 2. Charger les dictionnaires
    const { data: testsDict, error: testsDictError } = await supabase
      .from("dictionnaire_tests")
      .select("*");

    if (testsDictError) {
      console.error("[parse-prescription] Erreur de chargement du dictionnaire");
      throw new Error("Erreur de chargement du dictionnaire");
    }

    console.log(`[parse-prescription] Dictionnaire chargé: ${testsDict?.length || 0} tests`);

    // 3. Extraire les tests v1.1 - découpage par lignes avec synonymes
    const extracted: ParsedTest[] = [];
    
    // Récupérer le texte complet OCR (fallback sur 'text' si 'text_full' absent)
    const fullText = ocrPayload.text_full 
      || (ocrPayload as any).text 
      || (ocrPayload as any).payload?.text 
      || "";
    const ocrLines = fullText.split('\n').filter((line: string) => line.trim().length > 0);
    
    console.log(`[parse-prescription] Analyse de ${ocrLines.length} lignes`);
    console.log(`[parse-prescription] Texte OCR (preview): ${fullText.substring(0, 200)}...`);

    // Charger les clés du dictionnaire préanalytique v1
    const { data: preanalytiquesData } = await supabase
      .from("dictionnaire_preanalytiques")
      .select("test_key");
    
    const preanalytiquesKeys = new Set(
      (preanalytiquesData || []).map(p => p.test_key)
    );

    console.log(`[parse-prescription] ${preanalytiquesKeys.size} clés dans dictionnaire préanalytique`);

    // Pour chaque ligne, chercher des tests
    for (const line of ocrLines) {
      const normalizedLine = normalizeText(line);
      
      // Sanitize PII before logging
      const { text: sanitizedLine } = await sanitizePII(line, { hashPII: false, maxLen: 200 });
      
      // Vérifier d'abord les synonymes directs
      let foundTestKey: string | null = null;
      let foundCanonicalName: string | null = null;
      let confidence = 0.95;

      for (const [synonym, testKey] of Object.entries(SYNONYM_MAPPING)) {
        if (normalizedLine.includes(synonym)) {
          foundTestKey = testKey;
          // Récupérer le nom canonique depuis le dictionnaire
          const testInfo = testsDict?.find(t => t.test_key === testKey);
          foundCanonicalName = testInfo?.canonical_name || testKey;
          confidence = 0.98;
          console.log(`[parse-prescription] ✓ Match par synonyme: "${synonym}" -> ${testKey}`);
          break;
        }
      }

      // Si pas trouvé par synonyme, chercher par clés préanalytiques
      if (!foundTestKey) {
        for (const testKey of preanalytiquesKeys) {
          const normalizedTestKey = normalizeText(testKey);
          if (normalizedLine.includes(normalizedTestKey)) {
            foundTestKey = testKey;
            const testInfo = testsDict?.find(t => t.test_key === testKey);
            foundCanonicalName = testInfo?.canonical_name || testKey;
            confidence = 0.90;
            console.log(`[parse-prescription] ✓ Match par clé préanalytique: "${normalizedTestKey}" -> ${testKey}`);
            break;
          }
        }
      }

      // Si pas trouvé, essayer match avec dictionnaire_tests
      if (!foundTestKey) {
        const matchedTest = matchTest(line, testsDict || []);
        if (matchedTest) {
          foundTestKey = matchedTest.test_key;
          foundCanonicalName = matchedTest.canonical_name;
          confidence = matchedTest.similarity;
          console.log(`[parse-prescription] ✓ Match par dictionnaire_tests: ${foundTestKey} (similarity: ${matchedTest.similarity})`);
        }
      }

      // Ajouter si trouvé (raw_label is NOT sanitized for dictionary matching purposes)
      if (foundTestKey && foundCanonicalName) {
        const testInfo = testsDict?.find(t => t.test_key === foundTestKey);
        extracted.push({
          test_key: foundTestKey,
          canonical_name: foundCanonicalName,
          raw_label: line.trim(), // Keep original for matching, will be sanitized on insert
          confidence: confidence,
          panel_id: testInfo?.panel_id || null,
        });
        console.log(`[parse-prescription] ✅ Test extrait: ${foundTestKey} (${foundCanonicalName})`);
      } else {
        console.log(`[parse-prescription] ✗ Aucun match trouvé pour cette ligne`);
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

    // 6. Sanitize and enregistrer le résultat (HDS compliance)
    const testsExtraitsSanitized = await Promise.all(
      tests_extraits.map(async (t) => {
        const { text: sanitizedLabel } = await sanitizePII(t.raw_label, { hashPII: true, maxLen: 500 });
        return {
          ...t,
          raw_label: sanitizedLabel,
          _sanitized: true
        };
      })
    );

    const { error: insertError } = await supabase
      .from("parsed_tests")
      .insert({
        doc_id,
        tests_json: testsExtraitsSanitized,
        stats_json: { ...stats, _sanitized: true, _sanitization_applied: new Date().toISOString() }
      });

    if (insertError) {
      console.error("[parse-prescription] Erreur d'enregistrement:", insertError);
      throw new Error("Erreur d'enregistrement des tests parsés");
    }

    // 7. Log sécurisé
    await logEvent(supabase, doc_id, "parsing", "SUCCESS", {
      nb_tests_extraits: tests_extraits.length,
      stats
    }, { pii: true, hashPII: true });

    // 8. Mettre à jour le statut de l'ingestion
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
      headers: { ...headers, "Content-Type": "application/json" },
      status: 200
    });

    } catch (error) {
      const origin = req.headers.get("origin") ?? "";
      const headers = corsHeaders(origin);
      
      console.error("[parse-prescription] Erreur:", error);
      
      return new Response(
        JSON.stringify({
          error: error instanceof Error ? error.message : "Erreur inconnue"
        }),
        {
          headers: { ...headers, "Content-Type": "application/json" },
          status: 500
        }
      );
    }
  };

  try {
    return await Promise.race([processRequest(), timeoutPromise]) as Response;
  } catch (error) {
    const origin = req.headers.get("origin") ?? "";
    const headers = corsHeaders(origin);
    
    if (error instanceof Error && error.message.includes("Timeout")) {
      return new Response(
        JSON.stringify({ error: error.message }),
        {
          headers: { ...headers, "Content-Type": "application/json" },
          status: 408
        }
      );
    }
    throw error;
  }
});
