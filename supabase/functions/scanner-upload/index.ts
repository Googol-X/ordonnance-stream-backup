import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import { z } from "https://deno.land/x/zod@v3.22.4/mod.ts";
import { corsHeaders, requireAuth, requireRole } from "../_shared/security.ts";
import { auditIntake } from "../_shared/audit.ts";

const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5 MB
const TIMEOUT_MS = 15000; // 15 secondes

serve(async (req) => {
  let currentDocId = "";
  const origin = req.headers.get("origin") ?? "";
  const headers = corsHeaders(origin);

  if (req.method === "OPTIONS") {
    return new Response(null, { headers });
  }

  const timeoutPromise = new Promise((_, reject) =>
    setTimeout(() => reject(new Error("Timeout: traitement dépassé 15s")), TIMEOUT_MS)
  );

  const processRequest = async () => {
    try {
      // Authentication & Authorization required
      const ctx = await requireAuth(req);
      requireRole(ctx, ['admin', 'operator', 'reviewer']);
      
      console.log("[SCANNER-UPLOAD] Requête authentifiée:", ctx.userId);

      const formData = await req.formData();
      const imageFile = formData.get("image") as File;
      const patientId = formData.get("patient_id") as string | null;
      const consentNotifications = formData.get("consent_notifications") === "true";
      const imageWidth = parseInt(formData.get("image_width") as string);
      const imageHeight = parseInt(formData.get("image_height") as string);

      // Validation des champs
      if (!imageFile) {
        return new Response(
          JSON.stringify({ error: "Image manquante" }),
          { status: 400, headers: { ...headers, "Content-Type": "application/json" } }
        );
      }

      if (imageFile.size > MAX_FILE_SIZE) {
        return new Response(
          JSON.stringify({ 
            error: "Fichier trop volumineux", 
            message: `Taille max: 5 MB, reçu: ${(imageFile.size / 1024 / 1024).toFixed(2)} MB` 
          }),
          { status: 400, headers: { ...headers, "Content-Type": "application/json" } }
        );
      }

      if (isNaN(imageWidth) || isNaN(imageHeight)) {
        return new Response(
          JSON.stringify({ error: "Dimensions d'image invalides" }),
          { status: 400, headers: { ...headers, "Content-Type": "application/json" } }
        );
      }

      const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
      const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
      const supabase = createClient(supabaseUrl, supabaseKey);

    // Validation taille
    const minSize = 1200;
    if (imageWidth < minSize && imageHeight < minSize) {
      return new Response(
        JSON.stringify({ 
          error: "Image trop petite", 
          message: `L'image doit faire au moins ${minSize}px sur le côté le plus long` 
        }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    console.log("[SCANNER-UPLOAD] Image validée:", { imageWidth, imageHeight, size: imageFile.size });

    // Générer doc_id unique: ORD-{timestamp}-{short-uuid}
    const timestamp = Date.now();
    const shortUuid = crypto.randomUUID().split("-")[0];
    const docId = `ORD-${timestamp}-${shortUuid}`;
    currentDocId = docId;

    // Préparer le chemin storage: /ordonnances/{date}/{uuid}.jpg
    const today = new Date().toISOString().split("T")[0]; // YYYY-MM-DD
    const fileExt = imageFile.name.split(".").pop() || "jpg";
    const storagePath = `${today}/${docId}.${fileExt}`;

    console.log("[SCANNER-UPLOAD] Upload vers storage:", storagePath);

    // Upload vers storage
    const { data: uploadData, error: uploadError } = await supabase.storage
      .from("ordonnances")
      .upload(storagePath, imageFile, {
        contentType: imageFile.type,
        upsert: false,
      });

    if (uploadError) {
      console.error("[SCANNER-UPLOAD-ERROR] Upload storage:", uploadError);
      throw new Error(`Erreur upload: ${uploadError.message}`);
    }

    const storageUri = `ordonnances/${storagePath}`;
    console.log("[SCANNER-UPLOAD] ✅ Image uploadée:", storageUri);

    // Créer l'ingestion
    const ingestionData = {
      doc_id: docId,
      document_type: "ordonnance",
      source: "photo_mobile",
      storage_uri: storageUri,
      mime_type: imageFile.type,
      file_size_bytes: imageFile.size,
      confidence_global: null,
      metadata_json: {
        patient_id: patientId,
        consent_notifications: consentNotifications,
        image_dimensions: { width: imageWidth, height: imageHeight },
        capture_method: "mobile_camera",
      },
    };

    const { data: ingestion, error: ingestionError } = await supabase
      .from("ingestions")
      .insert(ingestionData)
      .select()
      .single();

    if (ingestionError) {
      console.error("[SCANNER-UPLOAD-ERROR] Ingestion:", ingestionError);
      throw new Error(`Erreur ingestion: ${ingestionError.message}`);
    }

    console.log("[SCANNER-UPLOAD] ✅ Ingestion créée:", docId);

    // Créer intake_sources
    await supabase.from("intake_sources").insert({
      doc_id: docId,
      source: "camera",
      storage_uri: storageUri,
      metadata_json: {
        image_dimensions: { width: imageWidth, height: imageHeight },
        preprocessing: "crop_deskew_contrast",
      },
    });

    console.log("[SCANNER-UPLOAD] ✅ intake_sources créé");

    // Créer realtime_ingestions
    await supabase.from("realtime_ingestions").insert({
      doc_id: docId,
      source: "camera",
      status: "WAITING",
      step: "ingestion",
    });

    console.log("[SCANNER-UPLOAD] ✅ realtime_ingestions créé");

    // Créer OCR payload simulé (pour déclencher le pipeline)
    const ocrPayload = {
      doc_id: docId,
      provider: "mobile_scanner",
      raw_response: JSON.stringify({
        source: "mobile_capture",
        storage_uri: storageUri,
      }),
      confidence_global: 0.0, // Sera mis à jour par OCR réel
      text_full: "",
      metadata_json: {
        preprocessing: "crop_deskew_contrast",
        source: "mobile_scanner",
      },
    };

    const { error: ocrError } = await supabase
      .from("ocr_payloads")
      .insert(ocrPayload);

    if (ocrError) {
      console.error("[SCANNER-UPLOAD-ERROR] OCR payload:", ocrError);
      throw new Error(`Erreur OCR payload: ${ocrError.message}`);
    }

    console.log("[SCANNER-UPLOAD] ✅ OCR payload créé");

    // Déclencher le pipeline orchestrator
    console.log("[SCANNER-UPLOAD] Déclenchement du pipeline...");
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
      console.error("[SCANNER-UPLOAD-ERROR] Pipeline:", pipelineError);
      throw new Error(`Erreur pipeline: ${pipelineError}`);
    }

    const pipelineResult = await pipelineResponse.json();
    console.log("[SCANNER-UPLOAD] ✅ Pipeline terminé:", pipelineResult);

    // Récupérer les résultats finaux
    const { data: rulesOutput } = await supabase
      .from("rules_outputs")
      .select("*")
      .eq("doc_id", docId)
      .order("created_at_utc", { ascending: false })
      .limit(1)
      .maybeSingle();

    const { data: finalIngestion } = await supabase
      .from("ingestions")
      .select("*")
      .eq("doc_id", docId)
      .single();

    const urgenceNiveau = rulesOutput?.urgence_json?.niveau || "U0";
    const confidenceGlobal = finalIngestion?.confidence_global || 0.0;
    const reviewRequired = confidenceGlobal < 0.75;

    // Réponse finale
    const response = {
      doc_id: docId,
      status: "SUCCESS",
      storage_uri: storageUri,
      confidence_global: confidenceGlobal,
      urgence_niveau: urgenceNiveau,
      review_required: reviewRequired,
      url_dossier: `/dossier/${docId}`,
      patient_id: patientId,
      consent_notifications: consentNotifications,
      pipeline_summary: pipelineResult,
    };

    console.log("[SCANNER-UPLOAD] ✅ Réponse finale:", response);

    // Audit logging
    await auditIntake("scanner", "accepted", {
      doc_id: docId,
      user_id: ctx.userId,
      file_size: imageFile.size,
      urgence_niveau: urgenceNiveau
    });

    return new Response(JSON.stringify(response), {
      status: 200,
      headers: { ...headers, "Content-Type": "application/json" },
    });
    } catch (error: any) {
      console.error("[SCANNER-UPLOAD-ERROR]", error);
      
      // Audit logging for errors
      if (currentDocId) {
        await auditIntake("scanner", "rejected", {
          doc_id: currentDocId,
          error: error.message
        });
      }
      
      return new Response(
        JSON.stringify({ error: error.message }),
        { status: 500, headers: { ...headers, "Content-Type": "application/json" } }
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
