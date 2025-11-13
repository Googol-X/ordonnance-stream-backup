// ============================================
// OCR DISPATCHER - Extraction OCR centralisée
// ============================================

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.80.0";
import { logEvent } from "../_shared/secure-logger.ts";
import { runOCR } from "../_shared/ocr.ts";
import { corsHeaders } from "../_shared/security-v2.ts";


/**
 * Prétraitement image (mock - à implémenter avec vraie lib)
 */
async function preprocessImage(blob: Blob): Promise<Blob> {
  // TODO: Implémenter
  // - Conversion en grayscale
  // - Denoising
  // - Deskew
  console.log("[OCR-DISPATCHER] Prétraitement image (mock)");
  return blob;
}

/**
 * Normalisation du texte OCR
 */
function normalizeText(text: string): string {
  return text
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Tokenisation et nettoyage pour matching tests
 */
function tokenizeForMatching(text: string): string[] {
  const normalized = text
    .toUpperCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  
  const lines = normalized.split("\n");
  const tokens: string[] = [];
  
  for (const line of lines) {
    const words = line.split(/\s+/).filter(w => w.length > 2);
    tokens.push(...words);
  }
  
  return tokens;
}

serve(async (req) => {
  const origin = req.headers.get("origin") ?? "";
  const headers = corsHeaders(origin);
  
  if (req.method === "OPTIONS") {
    return new Response(null, { headers });
  }

  const startTime = Date.now();

  try {
    const { doc_id, storage_uri, provider } = await req.json();

    if (!doc_id || !storage_uri) {
      throw new Error("doc_id et storage_uri requis");
    }

    console.log(`[OCR-DISPATCHER] Traitement ${doc_id} depuis ${storage_uri}`);

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    // Télécharger depuis storage
    const { data: fileData, error: downloadError } = await supabase.storage
      .from("ordonnances")
      .download(storage_uri.replace("ordonnances/", ""));

    if (downloadError || !fileData) {
      throw new Error(`Erreur téléchargement: ${downloadError?.message}`);
    }

    console.log(`[OCR-DISPATCHER] Type de fichier: ${fileData.type}`);

    // Prétraitement
    const preprocessedBlob = await preprocessImage(fileData);

    // Extraction OCR via module centralisé
    const ocrResult = await runOCR({ blob: preprocessedBlob });

    // Normalisation
    const normalizedText = normalizeText(ocrResult.text);
    const tokens = tokenizeForMatching(normalizedText);

    const runtime_ms = Date.now() - startTime;

    // Créer hash du texte pour privacy
    const encoder = new TextEncoder();
    const textData = encoder.encode(normalizedText);
    const hashBuffer = await crypto.subtle.digest("SHA-256", textData);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    const textHash = hashArray.map(b => b.toString(16).padStart(2, "0")).join("");

    // Stocker dans ocr_payloads avec données sécurisées
    const { error: insertError } = await supabase
      .from("ocr_payloads")
      .upsert({
        doc_id: doc_id,
        payload_json: {
          text_full: normalizedText, // Sera purgé après extraction
          tokens,
          text_hash: textHash.slice(0, 16),
          text_length: normalizedText.length,
          provider: ocrResult.provider,
          metadata: ocrResult.metadata,
          confidence_global: ocrResult.confidence,
        },
      }, {
        onConflict: 'doc_id'
      });

    if (insertError) {
      console.error("[OCR-DISPATCHER] ❌ Erreur insertion ocr_payloads:", insertError);
      throw insertError;
    }
    
    console.log(`[OCR-DISPATCHER] ✅ Payload sauvegardé: doc_id=${doc_id}, confidence=${ocrResult.confidence}`);

    // Mettre à jour ingestion
    await supabase
      .from("ingestions")
      .update({
        confidence_global: ocrResult.confidence,
        runtime_ms,
      })
      .eq("doc_id", doc_id);

    // Log sécurisé avec context GCP
    await logEvent(supabase, doc_id, "ocr", "SUCCESS", {
      confidence: ocrResult.confidence,
      runtime_ms,
      text_length: normalizedText.length,
      provider: ocrResult.provider,
      gcp_project_id: Deno.env.get("GCP_PROJECT_ID"),
      gcp_project_number: Deno.env.get("GCP_PROJECT_NUMBER"),
    });

    console.log(`[OCR-DISPATCHER] ✅ OCR terminé en ${runtime_ms}ms, confidence=${ocrResult.confidence}`);

    return new Response(
      JSON.stringify({
        success: true,
        doc_id,
        confidence: ocrResult.confidence,
        text_length: normalizedText.length,
        runtime_ms,
        provider: ocrResult.provider,
      }),
      {
        headers: { ...headers, "Content-Type": "application/json" },
        status: 200,
      }
    );
  } catch (error) {
    console.error("[OCR-DISPATCHER] Erreur:", error);
    const origin = req.headers.get("origin") ?? "";
    const headers = corsHeaders(origin);
    
    return new Response(
      JSON.stringify({
        error: error instanceof Error ? error.message : "Erreur inconnue",
      }),
      {
        headers: { ...headers, "Content-Type": "application/json" },
        status: 500,
      }
    );
  }
});
