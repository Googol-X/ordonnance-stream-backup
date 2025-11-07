import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.80.0";
import { sanitizeForLog } from "../_shared/sanitize-pii.ts";

const ENV = Deno.env.get('ENVIRONMENT') || 'PREPROD';

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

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
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const startTime = Date.now();

  try {
    const { doc_id } = await req.json();
    
    if (!doc_id) {
      throw new Error("doc_id est requis");
    }

    console.log(`[generate-patient-message] Génération du message pour doc_id: ${doc_id}`);

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    // Charger les données
    const [rulesResult, ingestionResult, parsedResult] = await Promise.all([
      supabase.from("rules_outputs").select("*").eq("doc_id", doc_id).single(),
      supabase.from("ingestions").select("confidence_global").eq("doc_id", doc_id).single(),
      supabase.from("parsed_tests").select("stats_json").eq("doc_id", doc_id).single()
    ]);

    if (rulesResult.error || !rulesResult.data) {
      throw new Error("Règles introuvables pour ce document");
    }

    const urgence = rulesResult.data.urgence_json as UrgenceData;
    const consignes = rulesResult.data.consignes_json as string[];
    const flags = rulesResult.data.flags_json as string[];
    const confidenceGlobal = ingestionResult.data?.confidence_global || 0;
    const stats = parsedResult.data?.stats_json as any || {};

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
      consignes_preanalytiques: consignes.sort(),
      message_text: messageText,
      message_markdown: messageMarkdown,
      flags,
      statut,
      stats: {
        confidence_global: confidenceGlobal,
        nb_tests_extraits: stats.nb_tests_valides || 0
      },
      generated_at_utc: new Date().toISOString()
    };

    // Sauvegarder le dossier
    const { error: insertError } = await supabase
      .from("dossiers_patient")
      .upsert({
        doc_id,
        dossier_json: dossierPatient
      }, { onConflict: "doc_id" });

    if (insertError) {
      console.error("[generate-patient-message] Erreur d'enregistrement:", insertError);
      throw new Error("Erreur d'enregistrement du dossier patient");
    }

    console.log(`[generate-patient-message] Dossier généré en ${Date.now() - startTime}ms`);

    // Sanitize response for logging (never log full message_text in PREPROD/PROD)
    const responseData = ENV === 'PRODUCTION' ? {
      doc_id: dossierPatient.doc_id,
      statut: dossierPatient.statut,
      message_text: `[TRUNCATED:${dossierPatient.message_text.length}chars]`,
      message_markdown: `[TRUNCATED:${dossierPatient.message_markdown.length}chars]`,
      stats: dossierPatient.stats,
      generated_at_utc: dossierPatient.generated_at_utc
    } : dossierPatient;

    return new Response(JSON.stringify(responseData), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 200
    });

  } catch (error) {
    console.error("[generate-patient-message] Erreur:", error);
    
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
