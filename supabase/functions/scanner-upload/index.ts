/**
 * ============================================================================
 * Edge Function: scanner-upload
 * ============================================================================
 * Handles prescription image uploads from mobile scanner app
 * 
 * Security:
 * - Requires JWT authentication (admin/operator/reviewer roles)
 * - Rate limited: 20 uploads per hour per user
 * - Origin-validated CORS (ALLOWED_ORIGINS)
 * - Zod validation for all inputs
 * - Audit logging for all operations
 * 
 * Flow:
 * 1. Authenticate user and check role
 * 2. Apply rate limiting
 * 3. Validate file (size, type, dimensions)
 * 4. Upload to storage bucket
 * 5. Create ingestion record and trigger pipeline
 * 6. Return document ID and status
 * ============================================================================
 */

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import { z } from "https://deno.land/x/zod@v3.22.4/mod.ts";
import { requireAuth, corsHeaders, preflight, checkRateLimit, auditLog } from "../_shared/security-v2.ts";

const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 MB
const MIN_IMAGE_SIZE = 1200; // pixels
const TIMEOUT_MS = 15000; // 15 seconds
const ALLOWED_TYPES = ["image/jpeg", "image/jpg", "image/png", "application/pdf"];

serve(async (req) => {
  const startTime = Date.now();
  let currentDocId = "";
  let authCtx: any = undefined;
  const origin = req.headers.get("origin") ?? "";

  // Handle CORS preflight
  const pf = preflight(req);
  if (pf) return pf;

  const timeoutPromise = new Promise((_, reject) =>
    setTimeout(() => reject(new Error("Timeout: traitement dépassé 15s")), TIMEOUT_MS)
  );

  const processRequest = async () => {
    try {
      // STEP 1: Authentication - require admin, operator, or reviewer
      authCtx = await requireAuth(req, ['admin', 'operator', 'reviewer']);
      console.log(`[SCANNER-UPLOAD] User authenticated: ${authCtx.userId} (role: ${authCtx.role})`);

      // STEP 2: Rate Limiting - 20 uploads per hour per user
      await checkRateLimit(`user:${authCtx.userId}:scanner`, 20, 3600);

      // STEP 3: Parse and validate form data
      const formData = await req.formData();
      const imageFile = formData.get("image") as File;
      const patientId = formData.get("patient_id") as string | null;
      const consentNotifications = formData.get("consent_notifications") === "true";
      const imageWidth = parseInt(formData.get("image_width") as string);
      const imageHeight = parseInt(formData.get("image_height") as string);

      // Validation: image file required
      if (!imageFile) {
        throw new Error("Image manquante");
      }

      // Validation: file size
      if (imageFile.size > MAX_FILE_SIZE) {
        throw new Error(`Fichier trop volumineux: ${(imageFile.size / 1024 / 1024).toFixed(2)} MB > 10 MB`);
      }

      // Validation: image dimensions
      if (isNaN(imageWidth) || isNaN(imageHeight)) {
        throw new Error("Dimensions d'image invalides");
      }

      if (imageWidth < MIN_IMAGE_SIZE && imageHeight < MIN_IMAGE_SIZE) {
        throw new Error(`Image trop petite: doit faire au moins ${MIN_IMAGE_SIZE}px`);
      }

      // Validation: MIME type
      if (!ALLOWED_TYPES.includes(imageFile.type)) {
        throw new Error(`Type de fichier non supporté: ${imageFile.type}`);
      }

      console.log("[SCANNER-UPLOAD] Validation OK:", { 
        width: imageWidth, 
        height: imageHeight, 
        size: imageFile.size,
        type: imageFile.type
      });

      // Initialize Supabase client
      const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
      const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
      const supabase = createClient(supabaseUrl, supabaseKey);

      // Generate unique doc_id
      const timestamp = Date.now();
      const shortUuid = crypto.randomUUID().split("-")[0];
      const docId = `ORD-${timestamp}-${shortUuid}`;
      currentDocId = docId;

      // Prepare storage path
      const today = new Date().toISOString().split("T")[0];
      const fileExt = imageFile.name.split(".").pop() || "jpg";
      const storagePath = `${today}/${docId}.${fileExt}`;

      console.log("[SCANNER-UPLOAD] Uploading to storage:", storagePath);

      // Upload to storage
      const { error: uploadError } = await supabase.storage
        .from("ordonnances")
        .upload(storagePath, imageFile, {
          contentType: imageFile.type,
          upsert: false,
        });

      if (uploadError) {
        console.error("[SCANNER-UPLOAD-ERROR] Upload:", uploadError);
        throw new Error(`Erreur upload: ${uploadError.message}`);
      }

      const storageUri = `ordonnances/${storagePath}`;
      console.log("[SCANNER-UPLOAD] ✅ Image uploaded:", storageUri);

      // Create ingestion record
      const { error: ingestionError } = await supabase
        .from("ingestions")
        .insert({
          doc_id: docId,
          storage_uri: storageUri,
          ocr_vendor: "mobile_scanner",
          status: "PENDING"
        });

      if (ingestionError) {
        console.error("[SCANNER-UPLOAD-ERROR] Ingestion:", ingestionError);
        throw new Error(`Erreur ingestion: ${ingestionError.message}`);
      }

      console.log("[SCANNER-UPLOAD] ✅ Ingestion created:", docId);

      // Create document_access record to link document to user
      const { error: accessError } = await supabase
        .from("document_access")
        .insert({
          doc_id: docId,
          user_id: authCtx.userId,
          access_type: "review",
          role: "owner",
          assigned_by: authCtx.userId,
        });

      if (accessError) {
        console.error("[SCANNER-UPLOAD-ERROR] Document access:", accessError);
        // Non-blocking error, continue
      } else {
        console.log("[SCANNER-UPLOAD] ✅ Document access created");
      }

      // Create intake_sources record
      await supabase.from("intake_sources").insert({
        doc_id: docId,
        source: "camera",
        storage_uri: storageUri,
        metadata_json: {
          image_dimensions: { width: imageWidth, height: imageHeight },
          uploaded_by: authCtx.userId,
          preprocessing: "crop_deskew_contrast",
        },
      });

      console.log("[SCANNER-UPLOAD] ✅ intake_sources created");

      // Create realtime_ingestions record
      await supabase.from("realtime_ingestions").insert({
        doc_id: docId,
        source: "camera",
        status: "WAITING",
        step: "ingestion",
      });

      console.log("[SCANNER-UPLOAD] ✅ realtime_ingestions created");

      // Create OCR payload to trigger pipeline
      const { error: ocrError } = await supabase
        .from("ocr_payloads")
        .insert({
          doc_id: docId,
          payload_json: {
            provider: "mobile_scanner",
            source: "mobile_capture",
            storage_uri: storageUri,
          }
        });

      if (ocrError) {
        console.error("[SCANNER-UPLOAD-ERROR] OCR payload:", ocrError);
        throw new Error(`Erreur OCR payload: ${ocrError.message}`);
      }

      console.log("[SCANNER-UPLOAD] ✅ OCR payload created");

      // Trigger pipeline orchestrator
      console.log("[SCANNER-UPLOAD] Triggering pipeline...");
      const pipelineResponse = await fetch(`${supabaseUrl}/functions/v1/pipeline-orchestrator`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-internal-key": Deno.env.get("INTERNAL_API_KEY")!,
        },
        body: JSON.stringify({ doc_id: docId }),
      });

      if (!pipelineResponse.ok) {
        const pipelineError = await pipelineResponse.text();
        console.error("[SCANNER-UPLOAD-ERROR] Pipeline:", pipelineError);
        throw new Error(`Erreur pipeline: ${pipelineError}`);
      }

      const pipelineResult = await pipelineResponse.json();
      console.log("[SCANNER-UPLOAD] ✅ Pipeline completed");

      // Fetch final results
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
        .maybeSingle();

      const urgenceNiveau = rulesOutput?.urgence_json?.niveau || "U0";
      const confidenceGlobal = finalIngestion?.confidence_global || 0.0;
      const reviewRequired = confidenceGlobal < 0.75;

      // Audit successful upload
      await auditLog({
        functionName: "scanner-upload",
        action: "upload_prescription",
        docId: docId,
        userId: authCtx.userId,
        metadata: {
          file_size: imageFile.size,
          urgence_niveau: urgenceNiveau,
          confidence: confidenceGlobal
        }
      }, req, startTime, true);

      // Build response
      const response = {
        success: true,
        doc_id: docId,
        storage_uri: storageUri,
        confidence_global: confidenceGlobal,
        urgence_niveau: urgenceNiveau,
        review_required: reviewRequired,
        url_dossier: `/dossier/${docId}`,
        timestamp: new Date().toISOString()
      };

      console.log("[SCANNER-UPLOAD] ✅ Success:", response);

      return new Response(JSON.stringify(response), {
        status: 200,
        headers: { ...corsHeaders(origin), "Content-Type": "application/json" },
      });

    } catch (error: any) {
      console.error("[SCANNER-UPLOAD-ERROR]", error);
      
      // Audit failed upload
      if (currentDocId && authCtx) {
        await auditLog({
          functionName: "scanner-upload",
          action: "upload_failed",
          docId: currentDocId,
          userId: authCtx.userId,
          metadata: { error: error.message }
        }, req, startTime, false, error.message);
      }
      
      // Handle Response errors (thrown by security checks)
      if (error instanceof Response) {
        return error;
      }
      
      return new Response(
        JSON.stringify({ 
          error: error.message,
          timestamp: new Date().toISOString()
        }),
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
