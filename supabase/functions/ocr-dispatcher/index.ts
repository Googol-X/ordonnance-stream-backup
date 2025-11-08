// ============================================
// OCR DISPATCHER - Extraction OCR centralisée
// ============================================

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.80.0";
import { logEvent } from "../_shared/secure-logger.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface OCRResult {
  text: string;
  confidence: number;
  provider: string;
  metadata?: Record<string, any>;
}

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
 * Tokenisation pour extraction de tests
 */
function tokenizeFromText(text: string): string[] {
  const lines = text.split('\n');
  const tokens: string[] = [];
  
  // Mots-clés médicaux courants pour détection de tests
  const medicalKeywords = /glyc[eé]mie|cholest[eé]rol|ferritine|troponine|dim[èe]res|tsh|crp|hba1c|triglyc[eé]ride|cr[eé]atinine|hdl|ldl/i;
  
  for (const line of lines) {
    if (medicalKeywords.test(line)) {
      tokens.push(line.trim());
    }
  }
  
  return tokens;
}

/**
 * Adaptateur de format OCR (supporte format simplifié et ancien format)
 */
function adaptOCRPayload(input: any): OCRResult {
  // Format simplifié (Azure/Google-like)
  if (input.enabled !== undefined && input.payload) {
    const text = input.payload.text;
    const tokens = tokenizeFromText(text);
    
    return {
      text: text,
      confidence: input.payload.confidence || 0.9,
      provider: input.vendor || 'real-ocr',
      metadata: {
        lang: input.payload.lang || 'fr',
        tokens_count: tokens.length,
        format: 'simplified'
      }
    };
  }
  
  // Format legacy (mock complexe) - passthrough
  if (typeof input.text === 'string' && input.confidence !== undefined) {
    return input;
  }
  
  throw new Error('Format OCR non reconnu');
}

/**
 * Extraction OCR via provider
 */
async function extractOCR(blob: Blob, provider: string = "mock"): Promise<OCRResult> {
  const mockMode = Deno.env.get('MOCK_OCR') === 'true';
  
  console.log(`[OCR-DISPATCHER] Extraction OCR via ${provider}, mock=${mockMode}...`);
  
  if (mockMode) {
    // Mock avec format simplifié
    const mockPayload = {
      enabled: true,
      payload: {
        text: `LABORATOIRE EXEMPLE
Prescription médicale

NOM: [REDACTED]
Prénom: [REDACTED]
Date: [DATE]

Analyses prescrites:
- GLYCEMIE A JEUN
- CHOLESTEROL TOTAL
- TRIGLYCERIDES
- TSH
- CREATININE

Consignes: A jeun 12h`,
        confidence: 0.92,
        lang: 'fr'
      },
      vendor: 'mock-ocr-v2'
    };
    
    // Simuler délai API
    await new Promise(resolve => setTimeout(resolve, 100));
    
    return adaptOCRPayload(mockPayload);
  }
  
  // API réelle (Azure, Google, etc.)
  // TODO: Implémenter azureComputerVisionOCR
  throw new Error('Mode REAL OCR pas encore implémenté. Définir MOCK_OCR=true');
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
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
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

    // Prétraitement
    const preprocessedBlob = await preprocessImage(fileData);

    // Extraction OCR
    const ocrResult = await extractOCR(preprocessedBlob, provider || "mock");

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
      .update({
        payload_json: {
          text_full: normalizedText, // Sera purgé après extraction
          tokens,
          text_hash: textHash.slice(0, 16),
          text_length: normalizedText.length,
          provider: ocrResult.provider,
          metadata: ocrResult.metadata,
          confidence_global: ocrResult.confidence,
        },
      })
      .eq("doc_id", doc_id);

    if (insertError) {
      throw insertError;
    }

    // Mettre à jour ingestion
    await supabase
      .from("ingestions")
      .update({
        confidence_global: ocrResult.confidence,
        runtime_ms,
      })
      .eq("doc_id", doc_id);

    // Log sécurisé
    await logEvent(supabase, doc_id, "ocr_extraction", "SUCCESS", {
      confidence: ocrResult.confidence,
      runtime_ms,
      text_length: normalizedText.length,
      provider: ocrResult.provider,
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
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 200,
      }
    );
  } catch (error) {
    console.error("[OCR-DISPATCHER] Erreur:", error);
    return new Response(
      JSON.stringify({
        error: error instanceof Error ? error.message : "Erreur inconnue",
      }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 500,
      }
    );
  }
});
