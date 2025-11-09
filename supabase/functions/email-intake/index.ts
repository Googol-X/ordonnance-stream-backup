import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import { z } from "https://deno.land/x/zod@v3.22.4/mod.ts";
import { preflight, corsHeaders } from "../_shared/security.ts";
import { auditIntake } from "../_shared/audit.ts";

const MAX_ATTACHMENT_SIZE = 5 * 1024 * 1024; // 5 MB
const MAX_EMAIL_SIZE = 5 * 1024 * 1024; // 5 MB total
const ALLOWED_TYPES = ["application/pdf", "image/jpeg", "image/jpg", "image/png"];
const ALLOWED_EXTENSIONS = ["pdf", "jpg", "jpeg", "png"];
const TIMEOUT_MS = 15000; // 15 secondes

// Whitelist d'expéditeurs autorisés (configurables via env)
const EMAIL_SENDER_WHITELIST = (Deno.env.get("EMAIL_SENDER_WHITELIST") ?? "")
  .split(",")
  .map(s => s.trim().toLowerCase())
  .filter(Boolean);

// Schéma de validation Zod
const AttachmentSchema = z.object({
  filename: z.string().min(1).max(255),
  content: z.string().min(1), // base64
  contentType: z.enum(["application/pdf", "image/jpeg", "image/jpg", "image/png"]).or(z.string()),
  size: z.number().int().positive().max(MAX_ATTACHMENT_SIZE)
}).strict();

const EmailSchema = z.object({
  from: z.string().email().max(255),
  to: z.string().max(500),
  subject: z.string().max(1000).optional(),
  html: z.string().max(100000).optional(),
  text: z.string().max(100000).optional(),
  attachments: z.array(AttachmentSchema).max(10)
}).strict();

interface EmailAttachment {
  filename: string;
  content: string; // base64
  contentType: string;
  size: number;
}

interface InboundEmail {
  from: string;
  to: string;
  subject: string;
  html?: string;
  text?: string;
  attachments: EmailAttachment[];
}

// Hash email pour privacy
async function hashEmail(email: string): Promise<string> {
  const msgBuffer = new TextEncoder().encode(email.toLowerCase().trim());
  const hashBuffer = await crypto.subtle.digest("SHA-256", msgBuffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Assert email security: sender whitelist, MIME type, file size
 */
function assertEmailSecurity(sender: string, mime: string, size: number) {
  // Check sender whitelist (if configured)
  if (EMAIL_SENDER_WHITELIST.length > 0) {
    const senderLower = sender.toLowerCase();
    const isAllowed = EMAIL_SENDER_WHITELIST.some(w => 
      senderLower.endsWith(w) || senderLower === w || senderLower.endsWith(`@${w}`)
    );
    if (!isAllowed) {
      console.warn(`[EMAIL-INTAKE] Sender ${sender} not in whitelist`);
      throw new Response(
        JSON.stringify({ error: "Expéditeur non autorisé" }), 
        { status: 403, headers: { "Content-Type": "application/json" } }
      );
    }
  }

  // Check MIME type
  if (!["application/pdf", "image/png", "image/jpeg", "image/jpg"].includes(mime.toLowerCase())) {
    throw new Response(
      JSON.stringify({ error: "Type de fichier non supporté", type: mime }), 
      { status: 415, headers: { "Content-Type": "application/json" } }
    );
  }

  // Check file size
  if (size > MAX_ATTACHMENT_SIZE) {
    throw new Response(
      JSON.stringify({ error: "Fichier trop volumineux", size_mb: (size / 1024 / 1024).toFixed(1) }), 
      { status: 413, headers: { "Content-Type": "application/json" } }
    );
  }
}

/**
 * Rate limit check: max 10 emails per sender per hour
 */
async function checkEmailRateLimit(supabase: any, fromHash: string): Promise<boolean> {
  const oneHourAgo = new Date(Date.now() - 3600000).toISOString();
  
  const { data: recentEmails, error } = await supabase
    .from("intake_sources")
    .select("id")
    .eq("from_hash", fromHash)
    .eq("source", "email_inbound")
    .gte("created_at_utc", oneHourAgo);

  if (error) {
    console.error("[EMAIL-INTAKE] Rate limit check failed:", error);
    return true; // Allow on error
  }

  const emailCount = recentEmails?.length || 0;
  const isAllowed = emailCount < 10;
  
  if (!isAllowed) {
    console.warn(`[EMAIL-INTAKE] Rate limit exceeded for ${fromHash}: ${emailCount} emails in last hour`);
  }
  
  return isAllowed;
}


async function processAttachment(
  attachment: EmailAttachment,
  fromEmail: string,
  fromHash: string,
  supabase: any,
  supabaseUrl: string,
  supabaseKey: string
): Promise<{ success: boolean; doc_id?: string; error?: string }> {
  try {
    console.log(`[EMAIL-INTAKE] Traitement de ${attachment.filename}`);

    // Générer doc_id unique
    const timestamp = Date.now();
    const shortUuid = crypto.randomUUID().split("-")[0];
    const docId = `ORD-${timestamp}-${shortUuid}`;

    // Préparer le chemin storage
    const today = new Date().toISOString().split("T")[0];
    const ext = attachment.filename.split(".").pop()?.toLowerCase() || "pdf";
    const storagePath = `${today}/email-${docId}.${ext}`;

    console.log(`[EMAIL-INTAKE] Upload vers storage: ${storagePath}`);

    // Décoder base64 et créer le blob
    const binaryString = atob(attachment.content);
    const bytes = new Uint8Array(binaryString.length);
    for (let i = 0; i < binaryString.length; i++) {
      bytes[i] = binaryString.charCodeAt(i);
    }
    const blob = new Blob([bytes], { type: attachment.contentType });

    // Upload vers storage
    const { error: uploadError } = await supabase.storage
      .from("ordonnances")
      .upload(storagePath, blob, {
        contentType: attachment.contentType,
        upsert: false,
      });

    if (uploadError) {
      console.error(`[EMAIL-INTAKE-ERROR] Upload:`, uploadError);
      throw new Error(`Erreur upload: ${uploadError.message}`);
    }

    const storageUri = `ordonnances/${storagePath}`;
    console.log(`[EMAIL-INTAKE] ✅ Fichier uploadé: ${storageUri}`);

    // Créer ingestion (retirer document_type qui n'existe pas dans le schéma)
    const { error: ingestionError } = await supabase
      .from("ingestions")
      .insert({
        doc_id: docId,
        storage_uri: storageUri,
        ocr_vendor: "email_inbox",
        status: "PENDING"
      });

    if (ingestionError) {
      console.error(`[EMAIL-INTAKE-ERROR] Ingestion:`, ingestionError);
      throw new Error(`Erreur ingestion: ${ingestionError.message}`);
    }

    console.log(`[EMAIL-INTAKE] ✅ Ingestion créée: ${docId}`);

    // Créer intake_sources
    await supabase.from("intake_sources").insert({
      doc_id: docId,
      source: "email_inbox",
      from_hash: fromHash,
      storage_uri: storageUri,
      metadata_json: {
        original_filename: attachment.filename,
        email_received_at: new Date().toISOString(),
      },
    });

    console.log(`[EMAIL-INTAKE] ✅ intake_sources créé`);

    // Créer realtime_ingestions
    await supabase.from("realtime_ingestions").insert({
      doc_id: docId,
      source: "email_inbox",
      status: "WAITING",
      step: "ingestion",
    });

    console.log(`[EMAIL-INTAKE] ✅ realtime_ingestions créé`);

    // Créer OCR payload
    const ocrPayload = {
      doc_id: docId,
      provider: "email_intake",
      raw_response: JSON.stringify({
        source: "email_attachment",
        storage_uri: storageUri,
      }),
      confidence_global: 0.0,
      text_full: "",
      metadata_json: {
        from_hash: fromHash,
        source: "email_intake",
      },
    };

    const { error: ocrError } = await supabase.from("ocr_payloads").insert(ocrPayload);

    if (ocrError) {
      console.error(`[EMAIL-INTAKE-ERROR] OCR payload:`, ocrError);
      throw new Error(`Erreur OCR payload: ${ocrError.message}`);
    }

    console.log(`[EMAIL-INTAKE] ✅ OCR payload créé`);

    // Déclencher le pipeline
    console.log(`[EMAIL-INTAKE] Déclenchement du pipeline pour ${docId}...`);
    const pipelineResponse = await fetch(`${supabaseUrl}/functions/v1/pipeline-orchestrator`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${supabaseKey}`,
      },
      body: JSON.stringify({ doc_id: docId }),
    });

    if (!pipelineResponse.ok) {
      const pipelineError = await pipelineResponse.text();
      console.error(`[EMAIL-INTAKE-ERROR] Pipeline:`, pipelineError);
      throw new Error(`Erreur pipeline: ${pipelineError}`);
    }

    console.log(`[EMAIL-INTAKE] ✅ Pipeline terminé pour ${docId}`);

    return { success: true, doc_id: docId };
  } catch (error: any) {
    console.error(`[EMAIL-INTAKE-ERROR] Traitement PJ:`, error);
    return { success: false, error: error.message };
  }
}

async function sendAcknowledgment(
  toEmail: string,
  processedDocs: string[],
  rejectedFiles: string[],
  resendApiKey: string,
  resendFrom: string,
  resendBase: string,
  dryRun: boolean
): Promise<void> {
  const docsInfo = processedDocs.length > 0
    ? `<p>✅ <strong>${processedDocs.length}</strong> document(s) traité(s) avec succès:</p><ul>${processedDocs
        .map((id) => `<li>${id}</li>`)
        .join("")}</ul>`
    : "";

  const rejectedInfo = rejectedFiles.length > 0
    ? `<p>⚠️ <strong>${rejectedFiles.length}</strong> fichier(s) rejeté(s):</p><ul>${rejectedFiles
        .map((msg) => `<li>${msg}</li>`)
        .join("")}</ul>`
    : "";

  const html = `
    <h1>Accusé de réception - Ordonnance(s) reçue(s)</h1>
    <p>Nous avons bien reçu votre email contenant des ordonnances.</p>
    ${docsInfo}
    ${rejectedInfo}
    <p>Vous recevrez un message dès que l'analyse sera terminée.</p>
    <hr>
    <p style="color: #888; font-size: 12px;">Cet email est automatique, merci de ne pas y répondre.</p>
  `;

  if (dryRun) {
    console.log(`[EMAIL-INTAKE] 🧪 DRY_RUN - Email accusé non envoyé à ${toEmail}`);
    console.log(html);
    return;
  }

  try {
    const emailPayload = {
      from: resendFrom,
      to: [toEmail],
      subject: "Accusé de réception - Ordonnance(s) reçue(s)",
      html,
    };

    const resendResponse = await fetch(`${resendBase}/emails`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(emailPayload),
    });

    if (!resendResponse.ok) {
      const errorData = await resendResponse.json();
      console.error(`[EMAIL-INTAKE-ERROR] Resend API:`, errorData);
      throw new Error(`Resend error: ${JSON.stringify(errorData)}`);
    }

    console.log(`[EMAIL-INTAKE] ✅ Accusé envoyé à ${toEmail}`);
  } catch (error: any) {
    console.error(`[EMAIL-INTAKE-ERROR] Envoi accusé:`, error);
  }
}

serve(async (req) => {
  const pf = preflight(req);
  if (pf) return pf;

  const origin = req.headers.get("origin") ?? "";

  const timeoutPromise = new Promise((_, reject) =>
    setTimeout(() => reject(new Error("Timeout: traitement dépassé 15s")), TIMEOUT_MS)
  );

  const processRequest = async () => {
    try {
      console.log("[EMAIL-INTAKE] Requête reçue");

      const rawBody = await req.json();
      
      // Validation Zod
      const validationResult = EmailSchema.safeParse(rawBody);
      if (!validationResult.success) {
        console.error("[EMAIL-INTAKE] Validation échouée:", validationResult.error.format());
        return new Response(
          JSON.stringify({
            error: "Données invalides",
            details: validationResult.error.format()
          }),
          {
            headers: { ...corsHeaders(origin), "Content-Type": "application/json" },
            status: 400
          }
        );
      }

      const emailData = validationResult.data;
      const { from, attachments } = emailData;

      const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
      const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
      const supabase = createClient(supabaseUrl, supabaseKey);

      // Hash email and check rate limit
      const fromHash = await hashEmail(from);
      const isRateLimitOk = await checkEmailRateLimit(supabase, fromHash);
      
      if (!isRateLimitOk) {
        console.error(`[EMAIL-INTAKE] Rate limit exceeded for ${from}`);
        await auditIntake("email", "rate_limited", { from_hash: fromHash, attachments_count: attachments.length });
        return new Response(
          JSON.stringify({
            error: "Trop d'emails envoyés",
            message: "Vous avez dépassé la limite d'envoi. Veuillez réessayer dans une heure."
          }),
          {
            headers: { ...corsHeaders(origin), "Content-Type": "application/json" },
            status: 429
          }
        );
      }

      // Audit incoming email
      await auditIntake("email", "received", { from_hash: fromHash, attachments_count: attachments.length });

      const resendApiKey = Deno.env.get("RESEND_API_KEY")!;
      const resendFrom = Deno.env.get("RESEND_FROM") || "ordonnances@resend.dev";
      const resendBase = Deno.env.get("RESEND_BASE") || "https://api.resend.com";
      const notifDryRun = Deno.env.get("NOTIF_DRY_RUN") === "true";

    console.log(`[EMAIL-INTAKE] Email de ${from} avec ${attachments.length} PJ(s)`);

    // Vérifier la taille totale
    const totalSize = attachments.reduce((sum, att) => sum + att.size, 0);
    if (totalSize > MAX_EMAIL_SIZE) {
      throw new Error(
        `Taille totale des pièces jointes trop élevée: ${(totalSize / 1024 / 1024).toFixed(1)} MB > 30 MB`
      );
    }

    // Traiter chaque pièce jointe
    const results = [];
    const processedDocs: string[] = [];
    const rejectedFiles: string[] = [];

    for (const attachment of attachments) {
      try {
        // Validate security: sender, MIME type, file size
        assertEmailSecurity(from, attachment.contentType, attachment.size);

        // Validate extension
        const ext = attachment.filename.split(".").pop()?.toLowerCase();
        if (!ext || !ALLOWED_EXTENSIONS.includes(ext)) {
          throw new Response(
            JSON.stringify({ error: `Extension non supportée: ${ext}` }), 
            { status: 415, headers: { "Content-Type": "application/json" } }
          );
        }

        const result = await processAttachment(
        attachment,
        from,
        fromHash,
        supabase,
        supabaseUrl,
        supabaseKey
      );

        results.push(result);
        if (result.success && result.doc_id) {
          processedDocs.push(result.doc_id);
        } else {
          rejectedFiles.push(`${attachment.filename}: ${result.error}`);
        }
      } catch (error: any) {
        const errorMsg = error instanceof Response 
          ? await error.json().then(j => j.error).catch(() => error.statusText)
          : error.message;
        console.log(`[EMAIL-INTAKE] ⚠️ Rejet: ${attachment.filename} - ${errorMsg}`);
        rejectedFiles.push(`${attachment.filename}: ${errorMsg}`);
        await auditIntake("email", "rejected", { 
          from_hash: fromHash, 
          filename: attachment.filename, 
          reason: errorMsg 
        });
      }
    }

    // Logger dans notifications_log
    const notificationLog = {
      doc_id: processedDocs[0] || "NONE",
      canal: "email",
      statut: processedDocs.length > 0 ? "SUCCESS" : "FAILED",
      payload_envoye: {
        from_hash: fromHash,
        processed_docs: processedDocs,
        rejected_files: rejectedFiles,
      },
      error_message: rejectedFiles.length > 0 ? rejectedFiles.join("; ") : null,
    };

    await supabase.from("notifications_log").insert(notificationLog);

    // Vérifier si le patient est connu
    const { data: patient } = await supabase
      .from("patients")
      .select("*")
      .eq("email", from)
      .maybeSingle();

    // Audit final result
    if (processedDocs.length > 0) {
      await auditIntake("email", "accepted", { 
        from_hash: fromHash, 
        doc_ids: processedDocs,
        count: processedDocs.length 
      });
    }

    // Envoyer accusé si autorisé
    if (patient?.consentement_notification || processedDocs.length > 0) {
      await sendAcknowledgment(
        from,
        processedDocs,
        rejectedFiles,
        resendApiKey,
        resendFrom,
        resendBase,
        notifDryRun
      );
    } else {
      console.log(`[EMAIL-INTAKE] Patient inconnu ou consentement non donné, pas d'accusé envoyé`);
    }

    // Réponse finale
    const response = {
      success: true,
      processed: processedDocs.length,
      rejected: rejectedFiles.length,
      doc_ids: processedDocs,
      errors: rejectedFiles,
      acknowledgment_sent: patient?.consentement_notification ? true : false,
    };

    console.log("[EMAIL-INTAKE] ✅ Traitement terminé:", response);

    return new Response(JSON.stringify(response), {
      status: 200,
      headers: { ...corsHeaders(origin), "Content-Type": "application/json" },
    });
    } catch (error: any) {
      console.error("[EMAIL-INTAKE-ERROR]", error);
      return new Response(
        JSON.stringify({ error: error.message }),
        { status: 500, headers: { ...corsHeaders(origin), "Content-Type": "application/json" } }
      );
    }
  };

  try {
    return await Promise.race([processRequest(), timeoutPromise]) as Response;
  } catch (error) {
    if (error instanceof Error && error.message.includes("Timeout")) {
      return new Response(
        JSON.stringify({ error: error.message }),
        { status: 408, headers: { ...corsHeaders(origin), "Content-Type": "application/json" } }
      );
    }
    throw error;
  }
});
