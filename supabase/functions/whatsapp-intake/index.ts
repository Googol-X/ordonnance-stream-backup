import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const MAX_MEDIA_SIZE = 5 * 1024 * 1024; // 5 MB
const ALLOWED_TYPES = ["image/jpeg", "image/png", "application/pdf"];

async function hashPhone(phone: string): Promise<string> {
  const msgBuffer = new TextEncoder().encode(phone.trim());
  const hashBuffer = await crypto.subtle.digest("SHA-256", msgBuffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    console.log("[WHATSAPP-INTAKE] Requête reçue");

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const notifDryRun = Deno.env.get("NOTIF_DRY_RUN") === "true";

    const supabase = createClient(supabaseUrl, supabaseKey);

    const { from, media_url, media_type, timestamp, num_media } = await req.json();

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
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Avertir si plusieurs médias
    if (num_media && parseInt(num_media) > 1) {
      console.log(`[WHATSAPP-INTAKE] ⚠️ ${num_media} médias reçus, traitement du premier uniquement`);
    }

    // Hash du numéro
    const fromHash = await hashPhone(from);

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
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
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

    // Créer ingestion
    const { error: ingestionError } = await supabase.from("ingestions").insert({
      doc_id: docId,
      document_type: "ordonnance",
      source: "whatsapp_mms",
      storage_uri: storageUri,
      mime_type: media_type,
      file_size_bytes: mediaBlob.size,
      metadata_json: {
        from_hash: fromHash,
        timestamp: timestamp || new Date().toISOString(),
        num_media,
      },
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
        Authorization: `Bearer ${supabaseKey}`,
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
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error: any) {
    console.error("[WHATSAPP-INTAKE-ERROR]", error);
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
