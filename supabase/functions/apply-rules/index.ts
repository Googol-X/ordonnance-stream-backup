import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.80.0";
import { z } from "https://deno.land/x/zod@v3.22.4/mod.ts";
import { logEvent } from "../_shared/secure-logger.ts";
import { corsHeaders, requireInternalKey } from "../_shared/security-v2.ts";
import { validateRequest } from "../_shared/validation.ts";

const TIMEOUT_MS = 10000; // 10 secondes - optimisé pour éviter les timeouts

// Validation schema: accepte soit doc_id, soit un tableau de tests (mode test)
const RequestSchema = z.object({
  doc_id: z.string().min(1, "doc_id requis").max(100, "doc_id trop long").regex(/^[A-Z0-9-_]+$/i, "doc_id format invalide").optional(),
  tests: z.array(z.string().min(1).max(100)).max(50, "Trop de tests").optional()
}).strict().refine(
  data => data.doc_id || data.tests,
  { message: "Au moins doc_id ou tests doit être fourni" }
);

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

async function detectUrgence(
  supabase: any,
  testsExtraits: ParsedTest[],
  textFull: string
): Promise<UrgenceResult> {
  // Charger les règles d'urgence actives uniquement
  const { data: urgenceRules, error } = await supabase
    .from("dictionnaire_urgences")
    .select("*")
    .eq("active", true);

  if (error || !urgenceRules) {
    console.warn("[apply-rules] Erreur chargement dictionnaire_urgences, fallback U0");
    return {
      niveau: 'U0',
      deadline_hours: null,
      reason: 'Pas de règles d\'urgence disponibles'
    };
  }

  const normalized = normalizeText(textFull);
  let maxScore = 0;
  let urgenceDetectee: UrgenceResult = {
    niveau: 'U0',
    deadline_hours: null,
    reason: 'Bilan standard'
  };

  // Parcourir toutes les règles
  for (const rule of urgenceRules) {
    const ruleKey = normalizeText(rule.rule_key);
    const ruleType = rule.rule_type;

    let matched = false;

    if (ruleType === 'test_override') {
      // Vérifier si un des tests extraits correspond à rule_key
      matched = testsExtraits.some(t => normalizeText(t.test_key) === ruleKey);
    } else if (ruleType === 'keyword_rule') {
      // Vérifier si le mot-clé est présent dans le texte
      matched = normalized.includes(ruleKey);
    } else if (ruleType === 'explicit_flag') {
      // Flags explicites (pour futures extensions)
      matched = normalized.includes(ruleKey);
    }

    if (matched) {
      const score = rule.score_weight || 1;
      console.log(`[apply-rules] Règle d'urgence matchée: ${rule.rule_key} (${ruleType}) -> ${rule.urgence_niveau} (score: ${score})`);
      
      if (score > maxScore) {
        maxScore = score;
        urgenceDetectee = {
          niveau: rule.urgence_niveau,
          deadline_hours: rule.deadline_hours,
          reason: rule.reason || `Règle: ${rule.rule_key}`
        };
      }
    }
  }

  console.log(`[apply-rules] Urgence finale: ${urgenceDetectee.niveau} (score: ${maxScore})`);
  return urgenceDetectee;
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

async function handleTestMode(testKeys: string[], supabase: any) {
  console.log(`[apply-rules-test] Chargement dictionnaires pour ${testKeys.length} tests...`);

  // Charger les dictionnaires
  const [preanaResult, testsResult] = await Promise.all([
    supabase.from("dictionnaire_preanalytiques").select("*"),
    supabase.from("dictionnaire_tests").select("*")
  ]);

  const preanaMap: Map<string, any> = new Map(
    preanaResult.data?.map((p: any) => [p.test_key, p]) || []
  );
  const testsMap: Map<string, any> = new Map(
    testsResult.data?.map((t: any) => [t.test_key, t]) || []
  );

  // Traiter chaque test
  const testsReconnus: Array<{
    test_key: string;
    consignes: string[];
    flags: string[];
    delai_optimal_heures: number | null;
  }> = [];
  const testsNonReconnus: string[] = [];

  for (const testKey of testKeys) {
    const preana = preanaMap.get(testKey);
    const testInfo = testsMap.get(testKey);

    if (!preana && !testInfo) {
      testsNonReconnus.push(testKey);
      console.log(`[apply-rules-test] ❌ Test non reconnu: ${testKey}`);
    } else {
      testsReconnus.push({
        test_key: testKey,
        consignes: preana?.consignes || [],
        flags: preana?.flags || [],
        delai_optimal_heures: preana?.delai_optimal_heures || null,
      });
      console.log(`[apply-rules-test] ✅ Test reconnu: ${testKey} (${preana?.consignes?.length || 0} consignes)`);
    }
  }

  // Agréger toutes les consignes
  const consignesSet = new Set<string>();
  testsReconnus.forEach(t => {
    t.consignes.forEach(c => consignesSet.add(c));
  });
  const consignesUniques = Array.from(consignesSet);

  // Catégoriser les consignes
  const categorized = categorizeConsignes(consignesUniques);

  // Détection d'urgence en mode test
  const mockTests: ParsedTest[] = testsReconnus.map(t => ({
    test_key: t.test_key,
    canonical_name: testsMap.get(t.test_key)?.canonical_name || t.test_key,
    raw_label: t.test_key,
    confidence: 1.0,
    panel_id: testsMap.get(t.test_key)?.panel_id || null
  }));

  const urgence = await detectUrgence(supabase, mockTests, "");

  // Générer message patient simplifié
  const messagePatient = generatePatientMessage(mockTests, categorized, urgence, 'TEST-MODE');

  // Flags globaux
  const flagsGlobaux = Array.from(
    new Set(testsReconnus.flatMap(t => t.flags))
  );

  console.log(`[apply-rules-test] ✅ ${testsReconnus.length} reconnus, ${testsNonReconnus.length} non reconnus`);

  const testCorsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  };

  return new Response(
    JSON.stringify({
      success: true,
      consignes_json: {
        tests_reconnus: testsReconnus,
        tests_non_reconnus: testsNonReconnus
      },
      urgence_json: urgence,
      flags_json: flagsGlobaux,
      message_patient: messagePatient
    }),
    { status: 200, headers: { ...testCorsHeaders, "Content-Type": "application/json" } }
  );
}

serve(async (req) => {
  const origin = req.headers.get("origin") ?? "";
  const headers = corsHeaders(origin);

  // Handle CORS preflight
  if (req.method === "OPTIONS") {
    return new Response(null, { headers });
  }

  // Allow two authentication modes:
  // 1. Service-to-service: x-api-key header
  // 2. Frontend/test: user authentication token
  const apiKey = req.headers.get('x-api-key');
  const authHeader = req.headers.get('authorization');

  const isServiceCall = apiKey === Deno.env.get('INTERNAL_API_KEY');
  const isAuthenticatedUser = authHeader?.startsWith('Bearer ');

  if (!isServiceCall && !isAuthenticatedUser) {
    return new Response(
      JSON.stringify({ error: "Unauthorized: API key or user authentication required" }),
      { status: 401, headers: { ...headers, "Content-Type": "application/json" } }
    );
  }

  // Log authentication method for audit
  console.log(`[apply-rules] Auth method: ${isServiceCall ? 'service' : 'user'}`);

  // Create Supabase client with appropriate authentication
  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const supabaseKey = isServiceCall 
    ? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    : Deno.env.get("SUPABASE_ANON_KEY")!;

  const supabase = createClient(
    supabaseUrl,
    supabaseKey,
    {
      global: {
        headers: isServiceCall ? {} : { Authorization: authHeader ?? "" }
      }
    }
  );

  const timeoutPromise = new Promise((_, reject) =>
    setTimeout(() => reject(new Error("Timeout: traitement dépassé 15s")), TIMEOUT_MS)
  );

  const processRequest = async () => {
    try {
      // Validate input with centralized validation
      const { doc_id, tests } = await validateRequest(req, RequestSchema);

    // Mode test direct avec liste de tests
    if (tests && Array.isArray(tests)) {
      console.log(`[apply-rules] Mode TEST avec ${tests.length} tests`);
      return await handleTestMode(tests, supabase);
    }

    // Mode normal avec doc_id
    if (!doc_id) {
      return new Response(
        JSON.stringify({ error: "doc_id ou tests requis" }),
        { status: 400, headers: { ...headers, "Content-Type": "application/json" } }
      );
    }

    console.log(`[apply-rules] Traitement doc_id=${doc_id}`);

    // 1. Charger les données nécessaires avec retry logic
    console.log(`[apply-rules] Chargement des données pour doc_id=${doc_id}...`);
    
    // Première tentative avec ordre et limit pour obtenir le plus récent
    const [parsedResult, ocrResult, preanaResult] = await Promise.all([
      supabase
        .from("parsed_tests")
        .select("tests_json, created_at_utc")
        .eq("doc_id", doc_id)
        .order("created_at_utc", { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase
        .from("ocr_payloads")
        .select("payload_json, created_at_utc")
        .eq("doc_id", doc_id)
        .order("created_at_utc", { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase.from("dictionnaire_preanalytiques").select("*")
    ]);

    console.log(`[apply-rules] Résultat parsed_tests: ${parsedResult.data ? 'TROUVÉ' : 'ABSENT'}${parsedResult.error ? ` (erreur: ${parsedResult.error.message})` : ''}`);
    console.log(`[apply-rules] Résultat ocr_payloads: ${ocrResult.data ? 'TROUVÉ' : 'ABSENT'}${ocrResult.error ? ` (erreur: ${ocrResult.error.message})` : ''}`);

    // Retry logic si les données ne sont pas trouvées (timing issue)
    let finalParsedData = parsedResult.data;
    let finalOcrData = ocrResult.data;

    if (!finalParsedData) {
      console.warn(`[apply-rules] ⚠️ parsed_tests absent, retry dans 500ms...`);
      await new Promise(resolve => setTimeout(resolve, 500));
      
      const retryParsed = await supabase
        .from("parsed_tests")
        .select("tests_json, created_at_utc")
        .eq("doc_id", doc_id)
        .order("created_at_utc", { ascending: false })
        .limit(1)
        .maybeSingle();
      
      console.log(`[apply-rules] Retry parsed_tests: ${retryParsed.data ? 'TROUVÉ ✅' : 'ABSENT ❌'}`);
      finalParsedData = retryParsed.data;
    }

    if (!finalOcrData) {
      console.warn(`[apply-rules] ⚠️ ocr_payloads absent, retry dans 500ms...`);
      await new Promise(resolve => setTimeout(resolve, 500));
      
      const retryOcr = await supabase
        .from("ocr_payloads")
        .select("payload_json, created_at_utc")
        .eq("doc_id", doc_id)
        .order("created_at_utc", { ascending: false })
        .limit(1)
        .maybeSingle();
      
      console.log(`[apply-rules] Retry ocr_payloads: ${retryOcr.data ? 'TROUVÉ ✅' : 'ABSENT ❌'}`);
      finalOcrData = retryOcr.data;
    }

    // Vérification finale
    if (!finalParsedData || !finalOcrData) {
      const missing = [];
      if (!finalParsedData) missing.push('parsed_tests');
      if (!finalOcrData) missing.push('ocr_payloads');
      
      console.error(`[apply-rules] ❌ Données manquantes après retry: ${missing.join(', ')}`);
      throw new Error(`Données ${missing.join(' et ')} introuvables pour doc_id=${doc_id} après retry`);
    }

    console.log(`[apply-rules] ✅ Toutes les données chargées avec succès`);


    const testsExtraits = finalParsedData.tests_json as ParsedTest[];
    const textFull = (finalOcrData.payload_json as any)?.text_full || "";
    
    console.log(`[apply-rules] ${testsExtraits.length} tests extraits`);

    // 2. Agréger les consignes pré-analytiques par test (format structuré)
    console.log(`[apply-rules] Agrégation des consignes par test...`);
    const consignesParTest: Array<{
      test_key: string;
      consignes: string[];
      flags: string[];
      delai_optimal_heures: number | null;
    }> = [];
    
    const consignesSet = new Set<string>(); // Pour le message patient
    
    for (const test of testsExtraits) {
      const preana = preanaResult.data?.find((p: any) => p.test_key === test.test_key);
      if (preana && (preana.consignes?.length > 0 || preana.flags?.length > 0)) {
        consignesParTest.push({
          test_key: test.test_key,
          consignes: preana.consignes || [],
          flags: preana.flags || [],
          delai_optimal_heures: preana.delai_optimal_heures || null
        });
        
        // Agréger aussi toutes les consignes pour le message patient
        preana.consignes?.forEach((c: string) => consignesSet.add(c));
      }
    }
    
    const consignesUniques = Array.from(consignesSet);
    console.log(`[apply-rules] ${consignesParTest.length} tests avec consignes, ${consignesUniques.length} consignes uniques`);

    // 3. Détection d'urgence via dictionnaire_urgences
    console.log(`[apply-rules] Détection d'urgence...`);
    const urgence = await detectUrgence(supabase, testsExtraits, textFull);
    console.log(`[apply-rules] Niveau d'urgence: ${urgence.niveau} - ${urgence.reason}`);

    // 4. Catégoriser les consignes (pour le message patient)
    const categorized = categorizeConsignes(consignesUniques);
    console.log(`[apply-rules] Consignes catégorisées: jeun=${categorized.jeun.length}, restrictions=${categorized.restrictions.length}, timing=${categorized.timing.length}`);

    // 5. Générer le message patient
    const messagePatient = generatePatientMessage(testsExtraits, categorized, urgence, doc_id);

    // 6. Flags simplifiés
    const flags: string[] = [];
    if (urgence.niveau !== 'U0') flags.push('urgence_detectee');
    if (testsExtraits.length === 0) flags.push('aucun_test');
    if (consignesParTest.length === 0) flags.push('aucune_consigne');

    // 7. Sanitize and enregistrer les résultats (HDS compliance)
    console.log(`[apply-rules] Sanitization PII et enregistrement dans rules_outputs...`);
    
    const { sanitizePII: sanitizeFunc } = await import("../_shared/sanitize-pii.ts");
    
    // Sanitize le format structuré des consignes
    const consignesParTestSanitized = [];
    for (const item of consignesParTest) {
      const consignesSanitized = [];
      for (const c of item.consignes) {
        const result = await sanitizeFunc(c, { hashPII: true, maxLen: 500 });
        consignesSanitized.push(result.text);
      }
      consignesParTestSanitized.push({
        test_key: item.test_key,
        consignes: consignesSanitized,
        flags: item.flags,
        delai_optimal_heures: item.delai_optimal_heures
      });
    }
    
    const messagePatientResult = await sanitizeFunc(messagePatient, { hashPII: true, maxLen: 5000 });
    
    const { error: insertError } = await supabase.from("rules_outputs").insert({
      doc_id,
      urgence_json: urgence,
      consignes_json: consignesParTestSanitized,
      message_patient: messagePatientResult.text,
      flags_json: flags,
      _sanitization_applied: true
    });

    if (insertError) {
      throw insertError;
    }

    // Log sécurisé
    await logEvent(supabase, doc_id, "rules_application", "SUCCESS", {
      urgence_niveau: urgence.niveau,
      nb_consignes: consignesParTest.length,
      nb_tests: testsExtraits.length,
      flags
    }, { pii: true, hashPII: true });

    console.log(`[apply-rules] ✅ Terminé avec succès`);

    return new Response(
      JSON.stringify({
        success: true,
        doc_id,
        urgence,
        nb_consignes: consignesParTest.length,
        nb_tests: testsExtraits.length,
        flags,
        message_preview: messagePatient.substring(0, 200) + "..."
      }),
      { status: 200, headers: { ...headers, "Content-Type": "application/json" } }
    );

    } catch (error) {
      console.error("[apply-rules] Erreur:", error);
      
      const origin = req.headers.get("origin") ?? "";
      const headers = corsHeaders(origin);
      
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
        { status: 408, headers: { ...headers, "Content-Type": "application/json" } }
      );
    }
    throw error;
  }
});
