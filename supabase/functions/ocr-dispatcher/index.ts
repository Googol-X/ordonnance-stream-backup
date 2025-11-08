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
 * Valider la cohérence des credentials GCP
 */
async function validateGCPConfig(): Promise<void> {
  const credentialsJson = Deno.env.get("GCP_VISION_CREDENTIALS_JSON");
  const expectedProjectId = Deno.env.get("GCP_PROJECT_ID");
  const projectNumber = Deno.env.get("GCP_PROJECT_NUMBER");

  if (!credentialsJson || !expectedProjectId) {
    throw new Error("Missing GCP configuration: GCP_VISION_CREDENTIALS_JSON and GCP_PROJECT_ID required");
  }

  const credentials = JSON.parse(credentialsJson);

  // Vérifier cohérence project_id
  if (credentials.project_id !== expectedProjectId) {
    throw new Error(
      `GCP Project ID mismatch: Service Account uses "${credentials.project_id}" ` +
      `but GCP_PROJECT_ID is set to "${expectedProjectId}"`
    );
  }

  console.log("[OCR-DISPATCHER] ✅ GCP Config validated:", {
    project_id: expectedProjectId,
    project_number: projectNumber,
    service_account: credentials.client_email
  });
}

/**
 * Obtenir un Access Token depuis le Service Account JSON (Google Vision API)
 */
async function getGCPAccessToken(): Promise<string> {
  const credentialsJson = Deno.env.get("GCP_VISION_CREDENTIALS_JSON");
  if (!credentialsJson) {
    throw new Error("GCP_VISION_CREDENTIALS_JSON not configured");
  }

  const credentials = JSON.parse(credentialsJson);
  const { client_email, private_key } = credentials;

  if (!client_email || !private_key) {
    throw new Error("Invalid GCP credentials: missing client_email or private_key");
  }

  // Créer JWT pour OAuth2
  const now = Math.floor(Date.now() / 1000);
  const header = {
    alg: "RS256",
    typ: "JWT"
  };

  const payload = {
    iss: client_email,
    scope: "https://www.googleapis.com/auth/cloud-vision",
    aud: "https://oauth2.googleapis.com/token",
    exp: now + 3600,
    iat: now
  };

  // Encoder en base64url
  const base64url = (str: string) =>
    btoa(str)
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=/g, "");

  const headerEncoded = base64url(JSON.stringify(header));
  const payloadEncoded = base64url(JSON.stringify(payload));
  const signatureInput = `${headerEncoded}.${payloadEncoded}`;

  // Signer avec la clé privée
  const encoder = new TextEncoder();
  const signatureInputBytes = encoder.encode(signatureInput);
  
  // Import la clé privée
  const pemKey = private_key
    .replace(/-----BEGIN PRIVATE KEY-----/, "")
    .replace(/-----END PRIVATE KEY-----/, "")
    .replace(/\s/g, "");
  
  const binaryKey = Uint8Array.from(atob(pemKey), c => c.charCodeAt(0));
  
  const cryptoKey = await crypto.subtle.importKey(
    "pkcs8",
    binaryKey,
    {
      name: "RSASSA-PKCS1-v1_5",
      hash: "SHA-256"
    },
    false,
    ["sign"]
  );

  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    cryptoKey,
    signatureInputBytes
  );

  const signatureArray = Array.from(new Uint8Array(signature));
  const signatureEncoded = base64url(
    String.fromCharCode(...signatureArray)
  );

  const jwt = `${signatureInput}.${signatureEncoded}`;

  // Échanger le JWT contre un Access Token
  const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: jwt
    })
  });

  if (!tokenResponse.ok) {
    const errorText = await tokenResponse.text();
    throw new Error(`Failed to get GCP access token: ${errorText}`);
  }

  const tokenData = await tokenResponse.json();
  return tokenData.access_token;
}

/**
 * Calculer la confiance moyenne depuis les pages Google Vision
 */
function calculateAvgConfidence(pages: any[]): number {
  if (!pages || pages.length === 0) return 0;
  
  let totalConf = 0;
  let count = 0;
  
  for (const page of pages) {
    for (const block of page.blocks || []) {
      if (block.confidence !== undefined) {
        totalConf += block.confidence;
        count++;
      }
    }
  }
  
  return count > 0 ? totalConf / count : 0;
}

/**
 * Convertir Blob en Base64
 */
async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

/**
 * Retry avec backoff exponentiel
 */
async function retryWithBackoff<T>(
  fn: () => Promise<T>,
  maxRetries: number = 3,
  baseDelay: number = 1000
): Promise<T> {
  let lastError: Error | null = null;
  
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error as Error;
      
      if (attempt < maxRetries - 1) {
        const delay = baseDelay * Math.pow(2, attempt);
        console.log(`[OCR-DISPATCHER] Retry ${attempt + 1}/${maxRetries} après ${delay}ms...`);
        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }
  }
  
  throw lastError || new Error("Max retries exceeded");
}

/**
 * Appel OCR avec timeout
 */
async function callWithTimeout<T>(
  fn: () => Promise<T>,
  timeoutMs: number = 12000
): Promise<T> {
  return Promise.race([
    fn(),
    new Promise<T>((_, reject) => 
      setTimeout(() => reject(new Error(`Timeout après ${timeoutMs}ms`)), timeoutMs)
    )
  ]);
}

/**
 * Extraction OCR via provider avec retry et timeout
 */
async function extractOCR(blob: Blob): Promise<OCRResult> {
  // Déterminer le provider depuis OCR_PROVIDER ou fallback sur google_vision
  const ocrProvider = Deno.env.get('OCR_PROVIDER') || 'google';
  const ocrLangHint = Deno.env.get('OCR_LANG_HINT') || 'fr';
  
  // Vérifier si le mode mock est activé via MOCK_OCR secret
  const mockOcrConfig = Deno.env.get('MOCK_OCR');
  let mockMode = false;
  
  if (mockOcrConfig) {
    try {
      const config = JSON.parse(mockOcrConfig);
      mockMode = config.enabled === true;
    } catch {
      // Si MOCK_OCR n'est pas du JSON, considérer comme string "true"/"false"
      mockMode = mockOcrConfig.toLowerCase() === 'true';
    }
  }
  
  console.log(`[OCR-DISPATCHER] Provider=${ocrProvider}, mock=${mockMode}, lang=${ocrLangHint}`);
  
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
  
  // Mode production: Appel avec retry et timeout
  if (ocrProvider !== 'google') {
    throw new Error(`Provider OCR non supporté: ${ocrProvider}. Utilisez 'google'.`);
  }
  
  console.log("[OCR-DISPATCHER] Mode PRODUCTION: appel Google Vision avec retry & timeout (12s)");
  
  // Fonction d'appel OCR
  const callOCR = async () => {
    const accessToken = await getGCPAccessToken();
    const base64Image = await blobToBase64(blob);
    
    return await callWithTimeout(
      async () => {
        const response = await fetch(
          "https://vision.googleapis.com/v1/images:annotate",
          {
            method: "POST",
            headers: {
              "Authorization": `Bearer ${accessToken}`,
              "Content-Type": "application/json"
            },
            body: JSON.stringify({
              requests: [{
                image: { content: base64Image },
                features: [
                  { 
                    type: "DOCUMENT_TEXT_DETECTION",
                    maxResults: 1
                  }
                ],
                imageContext: {
                  languageHints: [ocrLangHint]
                }
              }]
            })
          }
        );

        if (!response.ok) {
          const errorText = await response.text();
          throw new Error(`Google Vision API error (${response.status}): ${errorText}`);
        }

        return await response.json();
      },
      12000 // Timeout 12s
    );
  };
  
  // Retry avec backoff exponentiel (3 tentatives)
  const data = await retryWithBackoff(callOCR, 3, 1000);
  
  if (data.responses?.[0]?.error) {
    throw new Error(`Google Vision API error: ${JSON.stringify(data.responses[0].error)}`);
  }
  
  const textAnnotation = data.responses?.[0]?.fullTextAnnotation;
  
  if (!textAnnotation) {
    console.warn("[OCR-DISPATCHER] No text detected in image");
    return {
      text: "",
      confidence: 0,
      provider: "google_vision",
      metadata: {
        lang: "fr",
        tokens_count: 0
      }
    };
  }

  const confidence = calculateAvgConfidence(textAnnotation.pages || []);
  const detectedLang = textAnnotation.pages?.[0]?.property?.detectedLanguages?.[0]?.languageCode || "fr";

  console.log(`[OCR-DISPATCHER] Google Vision: ${textAnnotation.text.length} chars, confidence=${confidence.toFixed(3)}`);

  return {
    text: textAnnotation.text,
    confidence,
    provider: "google_vision",
    metadata: {
      lang: detectedLang,
      pages_count: textAnnotation.pages?.length || 0
    }
  };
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
    // ✅ Valider la config GCP au démarrage
    await validateGCPConfig();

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

    // Extraction OCR (provider déterminé automatiquement depuis OCR_PROVIDER)
    const ocrResult = await extractOCR(preprocessedBlob);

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

    // Log sécurisé avec context GCP
    await logEvent(supabase, doc_id, "ocr_extraction", "SUCCESS", {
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
