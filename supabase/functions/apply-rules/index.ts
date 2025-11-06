import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.80.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface ParsedTest {
  test_key: string;
  raw_label: string;
  valeur: number | null;
  flags: string[];
}

interface UrgenceScore {
  U0: number;
  U1: number;
  U2: number;
  U3: number;
}

interface UrgenceResult {
  niveau: string;
  deadline_hours: number | null;
  reason: string;
}

// Messages pré-définis par niveau d'urgence
const PATIENT_MESSAGES: Record<string, string> = {
  U1: "⚠️ URGENCE VITALE - Rendez-vous immédiatement au laboratoire ou aux urgences. Ces analyses doivent être effectuées dans les 2 heures.",
  U2: "🔴 URGENCE IMPORTANTE - Veuillez effectuer ces analyses dans les plus brefs délais (sous 6-12h). Contactez votre médecin si impossible.",
  U3: "🟡 URGENCE DIFFÉRÉE - Ces analyses doivent être réalisées sous 24-48h. Prenez rendez-vous rapidement au laboratoire.",
  U0: "✅ BILAN STANDARD - Vous pouvez effectuer ces analyses à votre convenance. Pensez à respecter les consignes ci-dessous."
};

// Normaliser le texte pour la recherche de mots-clés
function normalizeText(text: string): string {
  return text
    .toUpperCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

// Calculer le niveau d'urgence final
function determineUrgenceLevel(
  scores: UrgenceScore,
  reasons: string[]
): UrgenceResult {
  const levels: Array<{ level: string; score: number; priority: number }> = [
    { level: "U1", score: scores.U1, priority: 1 },
    { level: "U2", score: scores.U2, priority: 2 },
    { level: "U3", score: scores.U3, priority: 3 },
    { level: "U0", score: scores.U0, priority: 4 },
  ];

  // Trier par score décroissant, puis par priorité croissante
  levels.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.priority - b.priority;
  });

  const topLevel = levels[0];
  
  const deadlines: Record<string, number | null> = {
    U1: 2,
    U2: 6,
    U3: 48,
    U0: null
  };

  return {
    niveau: topLevel.level,
    deadline_hours: deadlines[topLevel.level],
    reason: reasons.join(", ") || "Aucune urgence détectée"
  };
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

    console.log(`[apply-rules] Début de l'application des règles pour doc_id: ${doc_id}`);

    // Initialiser Supabase client
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    // 1. Charger les données nécessaires
    const [parsedResult, ocrResult, preanaResult, urgenceResult] = await Promise.all([
      supabase.from("parsed_tests").select("tests_json, stats_json").eq("doc_id", doc_id).single(),
      supabase.from("ocr_payloads").select("payload_json").eq("doc_id", doc_id).single(),
      supabase.from("dictionnaire_preanalytiques").select("*"),
      supabase.from("dictionnaire_urgences").select("*")
    ]);

    if (parsedResult.error || !parsedResult.data) {
      throw new Error("Tests parsés introuvables");
    }

    const testsExtraits = parsedResult.data.tests_json as ParsedTest[];
    const textFull = (ocrResult.data?.payload_json as any)?.text_full || "";
    const normalizedText = normalizeText(textFull);

    console.log(`[apply-rules] ${testsExtraits.length} tests à analyser`);

    // 2. Appliquer les consignes pré-analytiques
    const consignesSet = new Set<string>();
    const flagsSet = new Set<string>();

    for (const test of testsExtraits) {
      const preana = preanaResult.data?.find((p: any) => p.test_key === test.test_key);
      if (preana) {
        preana.consignes.forEach((c: string) => consignesSet.add(c));
        preana.flags.forEach((f: string) => flagsSet.add(f));
      }
    }

    const consignes = Array.from(consignesSet);
    const flags: string[] = Array.from(flagsSet);

    // 3. Détection d'urgence
    const urgenceScores: UrgenceScore = { U0: 0, U1: 0, U2: 0, U3: 0 };
    const urgenceReasons: string[] = [];

    // a) Explicit flags
    const explicitFlags = urgenceResult.data?.filter((r: any) => r.rule_type === "explicit_flag") || [];
    for (const flag of explicitFlags) {
      if (normalizedText.includes(normalizeText(flag.rule_key))) {
        urgenceScores[flag.urgence_niveau as keyof UrgenceScore] += flag.score_weight;
        urgenceReasons.push(`Flag: ${flag.rule_key}`);
        console.log(`[apply-rules] Explicit flag détecté: ${flag.rule_key} → ${flag.urgence_niveau}`);
      }
    }

    // b) Keyword rules
    const keywords = urgenceResult.data?.filter((r: any) => r.rule_type === "keyword_rule") || [];
    for (const keyword of keywords) {
      if (normalizedText.includes(normalizeText(keyword.rule_key))) {
        urgenceScores[keyword.urgence_niveau as keyof UrgenceScore] += keyword.score_weight;
        urgenceReasons.push(`Mot-clé: ${keyword.rule_key}`);
        console.log(`[apply-rules] Mot-clé détecté: ${keyword.rule_key} → ${keyword.urgence_niveau}`);
      }
    }

    // c) Test overrides
    const testOverrides = urgenceResult.data?.filter((r: any) => r.rule_type === "test_override") || [];
    for (const test of testsExtraits) {
      const override = testOverrides.find((o: any) => o.rule_key === test.test_key);
      if (override) {
        urgenceScores[override.urgence_niveau as keyof UrgenceScore] += override.score_weight;
        urgenceReasons.push(`Test: ${test.raw_label} (${override.reason})`);
        console.log(`[apply-rules] Test override: ${test.test_key} → ${override.urgence_niveau}`);
      }
    }

    // 4. Gestion des flags low_confidence
    const hasLowConfidence = testsExtraits.some(t => t.flags.includes("low_confidence"));
    if (hasLowConfidence) {
      urgenceScores.U3 += 5;
      flags.push("revue_requise");
      urgenceReasons.push("Confiance faible détectée");
      console.log(`[apply-rules] Low confidence détecté → U3 override`);
    }

    // 5. Validation du texte OCR
    if (textFull.length < 50) {
      flags.push("incomplete");
      urgenceScores.U3 += 10;
      urgenceReasons.push("Texte OCR incomplet");
      console.log(`[apply-rules] Texte OCR incomplet (${textFull.length} caractères)`);
    }

    // 6. Déterminer le niveau final
    const urgence = determineUrgenceLevel(urgenceScores, urgenceReasons);
    
    // Si aucune urgence détectée, niveau U0
    if (urgenceScores.U1 === 0 && urgenceScores.U2 === 0 && urgenceScores.U3 === 0) {
      urgence.niveau = "U0";
      urgence.reason = "Bilan standard sans urgence";
    }

    console.log(`[apply-rules] Niveau d'urgence déterminé: ${urgence.niveau}`);

    // 7. Générer le message patient
    let messagePatient = PATIENT_MESSAGES[urgence.niveau] || PATIENT_MESSAGES.U0;
    
    if (consignes.length > 0) {
      messagePatient += "\n\n📋 CONSIGNES PRÉ-ANALYTIQUES :\n";
      consignes.forEach((c, i) => {
        messagePatient += `${i + 1}. ${c}\n`;
      });
    }

    messagePatient += `\n\n🔖 Référence dossier : ${doc_id}`;
    
    if (urgence.deadline_hours) {
      messagePatient += `\n⏰ Délai : ${urgence.deadline_hours}h`;
    }

    // 8. Enregistrer le résultat
    const { error: insertError } = await supabase
      .from("rules_outputs")
      .insert({
        doc_id,
        urgence_json: {
          niveau: urgence.niveau,
          deadline_hours: urgence.deadline_hours,
          reason: urgence.reason,
          scores: urgenceScores
        },
        consignes_json: consignes,
        message_patient: messagePatient,
        flags_json: flags
      });

    if (insertError) {
      console.error("[apply-rules] Erreur d'enregistrement:", insertError);
      throw new Error("Erreur d'enregistrement des règles");
    }

    const response = {
      doc_id,
      urgence,
      consignes,
      message_patient: messagePatient,
      flags,
      runtime_ms: Date.now() - startTime
    };

    console.log(`[apply-rules] Règles appliquées avec succès en ${Date.now() - startTime}ms`);

    return new Response(JSON.stringify(response), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 200
    });

  } catch (error) {
    console.error("[apply-rules] Erreur:", error);
    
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
