import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.80.0";
import { z } from "https://deno.land/x/zod@v3.22.4/mod.ts";
import { logEvent } from "../_shared/secure-logger.ts";
import { corsHeaders, requireInternalKey } from "../_shared/security.ts";

const TIMEOUT_MS = 10000; // 10 secondes - optimisé pour éviter les timeouts

// Schéma de validation Zod
const RequestSchema = z.object({
  doc_id: z.string().min(1).max(100).regex(/^[A-Z0-9-_]+$/i, "doc_id invalide")
}).strict();

interface UrgenceData {
  niveau: string;
  deadline_hours: number | null;
  reason: string;
}

// Générer le message text (sans balises)
function generateMessageText(
  urgence: UrgenceData,
  consignes: string[],
  flags: string[]
): string {
  let message = "";

  // Bloc 1: Urgence
  switch (urgence.niveau) {
    case "U1":
      message += "URGENCE VITALE - Action immédiate requise\n\n";
      message += "Rendez-vous immédiatement au laboratoire ou aux urgences.\n";
      message += `Ces analyses doivent être effectuées dans les ${urgence.deadline_hours}h.\n\n`;
      break;
    case "U2":
      message += "URGENCE IMPORTANTE\n\n";
      message += "Veuillez effectuer ces analyses dans les plus brefs délais.\n";
      message += `Délai recommandé : ${urgence.deadline_hours}h maximum.\n\n`;
      break;
    case "U3":
      message += "URGENCE DIFFÉRÉE\n\n";
      message += "Ces analyses doivent être réalisées rapidement.\n";
      message += `Délai recommandé : ${urgence.deadline_hours}h maximum.\n\n`;
      break;
    default:
      message += "BILAN STANDARD\n\n";
      message += "Vous pouvez effectuer ces analyses à votre convenance.\n\n";
  }

  // Bloc 2: Consignes
  if (consignes.length > 0) {
    message += "CONSIGNES PRÉ-ANALYTIQUES :\n";
    // Tri alphabétique
    const consignesSorted = [...consignes].sort();
    consignesSorted.forEach((c, i) => {
      message += `${i + 1}. ${c}\n`;
    });
    message += "\n";
  } else {
    message += "Aucune consigne pré-analytique particulière.\n\n";
  }

  // Bloc 3: Indications contextuelles
  message += "INFORMATIONS :\n";
  message += "- Document traité automatiquement\n";
  
  if (flags.includes("revue_requise")) {
    message += "- ATTENTION : Revue manuelle requise (confiance faible)\n";
    message += "- Veuillez contacter votre médecin avant de prendre rendez-vous\n";
  }
  
  if (flags.includes("incomplete")) {
    message += "- Document incomplet détecté\n";
  }

  return message.trim();
}

// Générer le message markdown (pour app)
function generateMessageMarkdown(
  urgence: UrgenceData,
  consignes: string[],
  flags: string[],
  docId: string
): string {
  let message = "";

  // Bloc 1: Urgence avec emoji
  switch (urgence.niveau) {
    case "U1":
      message += "## ⚠️ URGENCE VITALE\n\n";
      message += "**Action immédiate requise**\n\n";
      message += "Rendez-vous **immédiatement** au laboratoire ou aux urgences.\n\n";
      message += `⏰ Délai : **${urgence.deadline_hours}h maximum**\n\n`;
      break;
    case "U2":
      message += "## 🔴 URGENCE IMPORTANTE\n\n";
      message += "Veuillez effectuer ces analyses dans les plus brefs délais.\n\n";
      message += `⏰ Délai recommandé : **${urgence.deadline_hours}h maximum**\n\n`;
      break;
    case "U3":
      message += "## 🟡 URGENCE DIFFÉRÉE\n\n";
      message += "Ces analyses doivent être réalisées rapidement.\n\n";
      message += `⏰ Délai recommandé : **${urgence.deadline_hours}h maximum**\n\n`;
      break;
    default:
      message += "## ✅ BILAN STANDARD\n\n";
      message += "Vous pouvez effectuer ces analyses à votre convenance.\n\n";
  }

  // Bloc 2: Consignes
  if (consignes.length > 0) {
    message += "### 📋 Consignes pré-analytiques\n\n";
    const consignesSorted = [...consignes].sort();
    consignesSorted.forEach((c) => {
      message += `- ${c}\n`;
    });
    message += "\n";
  } else {
    message += "Aucune consigne pré-analytique particulière.\n\n";
  }

  // Bloc 3: Alertes
  if (flags.length > 0) {
    message += "### ℹ️ Informations importantes\n\n";
    if (flags.includes("revue_requise")) {
      message += "⚠️ **Revue manuelle requise** (confiance faible détectée)\n\n";
      message += "Veuillez **contacter votre médecin** avant de prendre rendez-vous.\n\n";
    }
    if (flags.includes("incomplete")) {
      message += "⚠️ Document incomplet détecté\n\n";
    }
  }

  message += `---\n\n`;
  message += `📄 Référence : \`${docId}\`\n`;
  message += `🤖 Document traité automatiquement\n`;

  return message.trim();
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

  const timeoutPromise = new Promise((_, reject) =>
    setTimeout(() => reject(new Error("Timeout: traitement dépassé 15s")), TIMEOUT_MS)
  );

  const processRequest = async () => {
    try {
      const rawBody = await req.json();
      
      // Validation Zod
      const validationResult = RequestSchema.safeParse(rawBody);
      if (!validationResult.success) {
        console.error("[generate-patient-message] Validation échouée:", validationResult.error.format());
        return new Response(
          JSON.stringify({
            error: "Données invalides",
            details: validationResult.error.format()
          }),
          {
            headers: { ...headers, "Content-Type": "application/json" },
            status: 400
          }
        );
      }

      const { doc_id } = validationResult.data;
    
    if (!doc_id) {
      throw new Error("doc_id est requis");
    }

    console.log(`[generate-patient-message] 🔍 Génération du message pour doc_id: ${doc_id}`);

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    // Charger les données avec ordre et limit pour obtenir les plus récentes
    console.log(`[generate-patient-message] Chargement des données...`);
    
    const [rulesResult, ingestionResult, parsedResult] = await Promise.all([
      supabase
        .from("rules_outputs")
        .select("*")
        .eq("doc_id", doc_id)
        .order("created_at_utc", { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase
        .from("ingestions")
        .select("confidence_global")
        .eq("doc_id", doc_id)
        .order("created_at_utc", { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase
        .from("parsed_tests")
        .select("stats_json, tests_json")
        .eq("doc_id", doc_id)
        .order("created_at_utc", { ascending: false })
        .limit(1)
        .maybeSingle()
    ]);

    console.log(`[generate-patient-message] Résultats initiaux:`);
    console.log(`  - rules_outputs: ${rulesResult.data ? '✅ TROUVÉ' : '❌ ABSENT'}${rulesResult.error ? ` (erreur: ${rulesResult.error.message})` : ''}`);
    console.log(`  - ingestions: ${ingestionResult.data ? '✅ TROUVÉ' : '❌ ABSENT'}${ingestionResult.error ? ` (erreur: ${ingestionResult.error.message})` : ''}`);
    console.log(`  - parsed_tests: ${parsedResult.data ? '✅ TROUVÉ' : '❌ ABSENT'}${parsedResult.error ? ` (erreur: ${parsedResult.error.message})` : ''}`);

    // Retry logic si les données ne sont pas trouvées (timing issue)
    let finalRulesData = rulesResult.data;
    let finalIngestionData = ingestionResult.data;
    let finalParsedData = parsedResult.data;

    if (!finalRulesData) {
      console.warn(`[generate-patient-message] ⚠️ rules_outputs absent, retry dans 500ms...`);
      await new Promise(resolve => setTimeout(resolve, 500));
      
      const retryRules = await supabase
        .from("rules_outputs")
        .select("*")
        .eq("doc_id", doc_id)
        .order("created_at_utc", { ascending: false })
        .limit(1)
        .maybeSingle();
      
      console.log(`[generate-patient-message] Retry rules_outputs: ${retryRules.data ? 'TROUVÉ ✅' : 'ABSENT ❌'}`);
      finalRulesData = retryRules.data;
    }

    if (!finalIngestionData) {
      console.warn(`[generate-patient-message] ⚠️ ingestions absent, retry dans 500ms...`);
      await new Promise(resolve => setTimeout(resolve, 500));
      
      const retryIngestion = await supabase
        .from("ingestions")
        .select("confidence_global")
        .eq("doc_id", doc_id)
        .order("created_at_utc", { ascending: false })
        .limit(1)
        .maybeSingle();
      
      console.log(`[generate-patient-message] Retry ingestions: ${retryIngestion.data ? 'TROUVÉ ✅' : 'ABSENT ❌'}`);
      finalIngestionData = retryIngestion.data;
    }

    if (!finalParsedData) {
      console.warn(`[generate-patient-message] ⚠️ parsed_tests absent, retry dans 500ms...`);
      await new Promise(resolve => setTimeout(resolve, 500));
      
      const retryParsed = await supabase
        .from("parsed_tests")
        .select("stats_json, tests_json")
        .eq("doc_id", doc_id)
        .order("created_at_utc", { ascending: false })
        .limit(1)
        .maybeSingle();
      
      console.log(`[generate-patient-message] Retry parsed_tests: ${retryParsed.data ? 'TROUVÉ ✅' : 'ABSENT ❌'}`);
      finalParsedData = retryParsed.data;
    }

    // Vérification finale
    if (!finalRulesData) {
      const missing = [];
      if (!finalRulesData) missing.push('rules_outputs');
      if (!finalIngestionData) missing.push('ingestions');
      if (!finalParsedData) missing.push('parsed_tests');
      
      console.error(`[generate-patient-message] ❌ Données manquantes après retry: ${missing.join(', ')}`);
      throw new Error(`Règles introuvables pour ce document après retry`);
    }

    console.log(`[generate-patient-message] ✅ Toutes les données chargées avec succès`);

    const urgence = finalRulesData.urgence_json as UrgenceData;
    const consignesData = finalRulesData.consignes_json as any;
    const flags = finalRulesData.flags_json as string[];
    
    // Gérer les deux formats: ancien (array de strings) et nouveau (array d'objets structurés)
    let consignes: string[] = [];
    if (Array.isArray(consignesData)) {
      if (consignesData.length > 0 && typeof consignesData[0] === 'object' && consignesData[0].consignes) {
        // Nouveau format structuré: extraire toutes les consignes
        consignes = consignesData.flatMap((item: any) => item.consignes || []);
      } else {
        // Ancien format: array simple de strings
        consignes = consignesData;
      }
    }
    const stats = finalParsedData?.stats_json as any || {};
    const testsExtraits = finalParsedData?.tests_json as any[] || [];
    const avgConfidence = stats.avg_confidence || finalIngestionData?.confidence_global || 0;

    // Validation : si U1, vérifier présence d'action immédiate
    if (urgence.niveau === "U1" && !urgence.deadline_hours) {
      console.warn("[generate-patient-message] U1 sans deadline détecté, application deadline 2h par défaut");
      urgence.deadline_hours = 2;
    }

    // Si revue requise, ajouter statut
    let statut = "VALIDE";
    if (flags.includes("revue_requise")) {
      statut = "ATTENTE_VALIDATION";
    }

    // Générer les messages
    const messageText = generateMessageText(urgence, consignes, flags);
    const messageMarkdown = generateMessageMarkdown(urgence, consignes, flags, doc_id);

    // Construire le dossier patient final
    const dossierPatient = {
      doc_id,
      urgence,
      tests_extraits: testsExtraits,
      consignes_uniques: consignes.sort(),
      consignes_preanalytiques: consignes.sort(), // Kept for backward compatibility
      confidence_global: avgConfidence,
      message_text: messageText,
      message_markdown: messageMarkdown,
      flags,
      statut,
      stats: {
        confidence_global: avgConfidence,
        nb_tests_extraits: stats.nb_tests_identifies || 0,
        nb_consignes: consignes.length
      },
      generated_at_utc: new Date().toISOString()
    };

    // Sanitize avant sauvegarde (HDS compliance)
    const { sanitizePII: sanitizeFunc } = await import("../_shared/sanitize-pii.ts");
    const messageTextResult = await sanitizeFunc(messageText, { hashPII: true, maxLen: 5000 });
    const messageMarkdownResult = await sanitizeFunc(messageMarkdown, { hashPII: true, maxLen: 5000 });
    
    const dossierPatientSanitized = {
      ...dossierPatient,
      message_text: messageTextResult.text,
      message_markdown: messageMarkdownResult.text,
      _sanitized: true,
      _sanitization_applied: new Date().toISOString(),
      _redactions: messageTextResult.redactions + messageMarkdownResult.redactions
    };

    // Sauvegarder le dossier
    const { error: insertError } = await supabase
      .from("dossiers_patient")
      .upsert({
        doc_id,
        dossier_json: dossierPatientSanitized
      }, { onConflict: "doc_id" });

    if (insertError) {
      console.error("[generate-patient-message] Erreur d'enregistrement:", insertError);
      throw new Error("Erreur d'enregistrement du dossier patient");
    }

    // Log sécurisé avec audit complet
    await logEvent(supabase, doc_id, "message_generation", "SUCCESS", {
      statut: dossierPatient.statut,
      urgence_niveau: urgence.niveau,
      nb_consignes: consignes.length,
      message_length: messageText.length,
      flags: flags
    }, { pii: true, hashPII: true });

    // Audit dans audit_logs pour conformité GDPR/HIPAA
    await supabase.from("audit_logs").insert({
      function_name: "generate-patient-message",
      action: "message_generated",
      event: "patient_message_created",
      doc_id: doc_id,
      success: true,
      duration_ms: Date.now() - startTime,
      details_json: {
        urgence_niveau: urgence.niveau,
        nb_consignes: consignes.length,
        statut: dossierPatient.statut
      }
    });

    console.log(`[generate-patient-message] Dossier généré en ${Date.now() - startTime}ms`);

    // Pas de message complet dans la réponse pour sécurité
    const responseData = {
      doc_id: dossierPatient.doc_id,
      statut: dossierPatient.statut,
      urgence: urgence,
      stats: dossierPatient.stats,
      message_length: messageText.length,
      generated_at_utc: dossierPatient.generated_at_utc
    };

    return new Response(JSON.stringify(responseData), {
      headers: { ...headers, "Content-Type": "application/json" },
      status: 200
    });

    } catch (error) {
      const origin = req.headers.get("origin") ?? "";
      const headers = corsHeaders(origin);
      
      console.error("[generate-patient-message] Erreur:", error);
      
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
