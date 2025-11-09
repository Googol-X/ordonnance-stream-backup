import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createHmac } from "https://deno.land/std@0.168.0/node/crypto.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import { preflight, corsHeaders, checkRateLimit, hashIdentifier } from "../_shared/security-v2.ts";
import { WhatsAppIntakeSchema, validateRequest } from "../_shared/validation.ts";
import { auditIntake } from "../_shared/audit.ts";

const MAX_MEDIA_SIZE = 5 * 1024 * 1024; // 5 MB
const ALLOWED_TYPES = ["image/jpeg", "image/png", "application/pdf"];
const TIMEOUT_MS = 15000; // 15 secondes

// Note: WhatsAppRequestSchema and hashPhone removed - using centralized validation.ts and hashIdentifier from security-v2.ts

/**
 * Verify Twilio request signature using HMAC-SHA1
 * @see https://www.twilio.com/docs/usage/security#validating-requests
 */
function verifyTwilioSignature(req: Request, url: string, params: Record<string, string>): boolean {
  const TWILIO_AUTH_TOKEN = Deno.env.get("TWILIO_AUTH_TOKEN");
  if (!TWILIO_AUTH_TOKEN) {
    console.warn("[WHATSAPP-INTAKE] TWILIO_AUTH_TOKEN not configured, skipping signature verification");
    return true; // Allow in dev/test if token not set
  }

  const signature = req.headers.get("X-Twilio-Signature");
  if (!signature) {
    console.error("[WHATSAPP-INTAKE] Missing X-Twilio-Signature header");
    return false;
  }

  // Build data string: URL + sorted params
  const sortedKeys = Object.keys(params).sort();
  let data = url;
  for (const key of sortedKeys) {
    data += key + params[key];
  }

  // Calculate expected signature
  const hmac = createHmac("sha1", TWILIO_AUTH_TOKEN);
  hmac.update(data);
  const expectedSignature = hmac.digest("base64");

  const isValid = signature === expectedSignature;
  if (!isValid) {
    console.error("[WHATSAPP-INTAKE] Signature mismatch - possible spoofing attempt");
  }
  
  return isValid;
}

// Note: checkRateLimit removed - using centralized checkRateLimit from security-v2.ts

serve(async (req) => {
  const pf = preflight(req);
  if (pf) return pf;

  const origin = req.headers.get("origin") ?? "";

  const timeoutPromise = new Promise((_, reject) =>
    setTimeout(() => reject(new Error("Timeout: traitement dépassé 15s")), TIMEOUT_MS)
  );

  const processRequest = async () => {
    try {
      console.log("[WHATSAPP-INTAKE] Requête reçue");

      const requestUrl = new URL(req.url).toString();
      const rawBody = await req.json();
      
      // Validate input with Zod
      const validationResult = WhatsAppIntakeSchema.safeParse(rawBody);
      if (!validationResult.success) {
        console.error("[WHATSAPP-INTAKE] Validation échouée:", validationResult.error.format());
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
      
      const { from, media_url, media_type, timestamp, num_media } = validationResult.data;

      // Verify Twilio signature to prevent spoofing
      if (!verifyTwilioSignature(req, requestUrl, rawBody)) {
        console.error("[WHATSAPP-INTAKE] Invalid Twilio signature");
        await auditIntake("whatsapp", "rejected", { reason: "invalid_signature" });
        return new Response(
          JSON.stringify({ error: "Invalid signature" }),
          {
            headers: { ...corsHeaders(origin), "Content-Type": "application/json" },
            status: 403
          }
        );
      }

      const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
      const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
      const notifDryRun = Deno.env.get("NOTIF_DRY_RUN") === "true";

      const supabase = createClient(supabaseUrl, supabaseKey);

    // Hash du numéro pour rate limiting (10 requests per hour)
    const fromHash = await hashIdentifier(from);

    // Rate limit check: 10 requests per hour per phone
    try {
      await checkRateLimit(`whatsapp:${fromHash}`, 10, 3600);
    } catch (error) {
      if (error instanceof Response) {
        console.error("[WHATSAPP-INTAKE] Rate limit exceeded");
        await auditIntake("whatsapp", "rate_limited", { from_hash: fromHash, num_media });
        
        // Return TwiML response for WhatsApp
        return new Response(
          JSON.stringify({
            error: "Trop de requêtes. Veuillez réessayer plus tard.",
            twiml_response: `<?xml version="1.0" encoding="UTF-8"?><Response><Message>Trop de requêtes. Veuillez réessayer dans une heure.</Message></Response>`
          }),
          {
            headers: { ...corsHeaders(origin), "Content-Type": "application/json" },
            status: 429
          }
        );
      }
      throw error;
    }

    // Audit incoming WhatsApp message
    await auditIntake("whatsapp", "received", { from_hash: fromHash, num_media });

    if (!from || !media_url || !media_type) {
      throw new Error("Champs requis manquants: from, media_url, media_type");
    }

    console.log(`[WHATSAPP-INTAKE] Message de ${from}, type: ${media_type}`);

    // Valider le type
    if (!ALLOWED_TYPES.includes(media_type.toLowerCase())) {
      const errorMsg = `Type de média non supporté: ${media_type}. Acceptés: JPEG, PNG, PDF`;
      console.log(`[WHATSAPP-INTAKE] ⚠️ ${errorMsg}`);
      
      return new Response(
        JSON.stringify({ error: errorMsg, twiml_response: `<?xml version="1.0" encoding="UTF-8"?><Response><Message>${errorMsg}</Message></Response>` }),
        { status: 400, headers: { ...corsHeaders(origin), "Content-Type": "application/json" } }
      );
    }

    // Avertir si plusieurs médias
    if (num_media) {
      const numMediaInt = typeof num_media === 'number' ? num_media : parseInt(num_media);
      if (numMediaInt > 1) {
        console.log(`[WHATSAPP-INTAKE] ⚠️ ${numMediaInt} médias reçus, traitement du premier uniquement`);
      }
    }

    // Télécharger le média
    console.log(`[WHATSAPP-INTAKE] Téléchargement depuis ${media_url}`);
    const mediaResponse = await fetch(media_url);
    
    if (!mediaResponse.ok) {
      throw new Error(`Impossible de télécharger le média: ${mediaResponse.statusText}`);
    }

    const mediaBlob = await mediaResponse.blob();
    
    // Vérifier la taille
    if (mediaBlob.size > MAX_MEDIA_SIZE) {
      const errorMsg = `Fichier trop volumineux: ${(mediaBlob.size / 1024 / 1024).toFixed(1)} MB > 5 MB`;
      console.log(`[WHATSAPP-INTAKE] ⚠️ ${errorMsg}`);
      
      return new Response(
        JSON.stringify({ error: errorMsg }),
        { status: 400, headers: { ...corsHeaders(origin), "Content-Type": "application/json" } }
      );
    }

    // Générer doc_id
    const ts = Date.now();
    const shortUuid = crypto.randomUUID().split("-")[0];
    const docId = `ORD-${ts}-${shortUuid}`;

    // Upload vers storage
    const today = new Date().toISOString().split("T")[0];
    const ext = media_type.includes("pdf") ? "pdf" : "jpg";
    const storagePath = `${today}/whatsapp-${docId}.${ext}`;

    console.log(`[WHATSAPP-INTAKE] Upload vers ${storagePath}`);

    const { error: uploadError } = await supabase.storage
      .from("ordonnances")
      .upload(storagePath, mediaBlob, {
        contentType: media_type,
        upsert: false,
      });

    if (uploadError) {
      console.error(`[WHATSAPP-INTAKE-ERROR] Upload:`, uploadError);
      throw new Error(`Erreur upload: ${uploadError.message}`);
    }

    const storageUri = `ordonnances/${storagePath}`;
    console.log(`[WHATSAPP-INTAKE] ✅ Média uploadé: ${storageUri}`);

    // Créer ingestion (retirer document_type qui n'existe pas dans le schéma)
    const { error: ingestionError } = await supabase.from("ingestions").insert({
      doc_id: docId,
      storage_uri: storageUri,
      ocr_vendor: "whatsapp_mms",
      status: "PENDING"
    });

    if (ingestionError) throw new Error(`Erreur ingestion: ${ingestionError.message}`);

    console.log(`[WHATSAPP-INTAKE] ✅ Ingestion créée: ${docId}`);

    // Créer intake_sources
    await supabase.from("intake_sources").insert({
      doc_id: docId,
      source: "whatsapp_mms",
      from_hash: fromHash,
      storage_uri: storageUri,
      metadata_json: {
        timestamp: timestamp || new Date().toISOString(),
        num_media,
      },
    });

    console.log(`[WHATSAPP-INTAKE] ✅ intake_sources créé`);

    // Créer realtime_ingestions
    await supabase.from("realtime_ingestions").insert({
      doc_id: docId,
      source: "whatsapp_mms",
      status: "WAITING",
      step: "ingestion",
    });

    console.log(`[WHATSAPP-INTAKE] ✅ realtime_ingestions créé`);

    // Créer OCR payload
    await supabase.from("ocr_payloads").insert({
      doc_id: docId,
      provider: "whatsapp_intake",
      raw_response: JSON.stringify({ source: "whatsapp", storage_uri: storageUri }),
      confidence_global: 0.0,
      text_full: "",
      metadata_json: { from_hash: fromHash },
    });

    // Déclencher pipeline
    console.log(`[WHATSAPP-INTAKE] Déclenchement pipeline pour ${docId}`);
    const pipelineResponse = await fetch(`${supabaseUrl}/functions/v1/pipeline-orchestrator`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${supabaseKey}`,
        "x-internal-key": Deno.env.get("INTERNAL_API_KEY")!
      },
      body: JSON.stringify({ doc_id: docId }),
    });

    if (!pipelineResponse.ok) {
      console.error(`[WHATSAPP-INTAKE-ERROR] Pipeline failed`);
    }

    // Logger
    await supabase.from("notifications_log").insert({
      doc_id: docId,
      canal: "whatsapp",
      statut: "SUCCESS",
      payload_envoye: { from_hash: fromHash, doc_id: docId },
    });

    // Audit successful processing
    await auditIntake("whatsapp", "accepted", { from_hash: fromHash, doc_id: docId });

    // Message de réponse (sans données médicales)
    const responseMsg = `✅ Dossier ${docId} en cours de traitement. Vous recevrez vos consignes dès qu'elles seront prêtes.`;
    
    console.log(`[WHATSAPP-INTAKE] ✅ Traitement terminé: ${docId}`);

    // Format TwiML pour réponse WhatsApp/SMS
    const twimlResponse = `<?xml version="1.0" encoding="UTF-8"?><Response><Message>${responseMsg}</Message></Response>`;

    return new Response(
      JSON.stringify({
        success: true,
        doc_id: docId,
        message: responseMsg,
        twiml_response: twimlResponse,
        dry_run: notifDryRun,
      }),
      { status: 200, headers: { ...corsHeaders(origin), "Content-Type": "application/json" } }
    );
    } catch (error: any) {
      console.error("[WHATSAPP-INTAKE-ERROR]", error);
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
