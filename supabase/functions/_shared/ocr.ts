/**
 * ============================================
 * OCR MODULE - Centralized OCR extraction
 * ============================================
 * 
 * Provides runOCR() function for unified OCR handling:
 * - Mock mode via MOCK_OCR secret (default for cost control)
 * - Google Vision API with OAuth2 JWT authentication
 * - Retry with exponential backoff
 * - Timeout protection (12s)
 * - PII-safe logging (no raw text, only metadata)
 */

interface OCRResult {
  text: string;
  confidence: number;
  provider: string;
  lang: string;
  metadata?: Record<string, any>;
}

interface OCROptions {
  imageBase64?: string;
  blob?: Blob;
  langHint?: string;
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

  console.log("[OCR] ✅ GCP Config validated:", {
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
 * Convertir Blob en Base64 (méthode robuste pour données binaires)
 */
export async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  
  // Utiliser une conversion par chunks pour éviter les problèmes de mémoire
  const CHUNK_SIZE = 0x8000; // 32KB chunks
  const chunks: string[] = [];
  
  for (let i = 0; i < bytes.length; i += CHUNK_SIZE) {
    const chunk = bytes.subarray(i, Math.min(i + CHUNK_SIZE, bytes.length));
    chunks.push(String.fromCharCode.apply(null, Array.from(chunk)));
  }
  
  return btoa(chunks.join(''));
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
        console.log(`[OCR] Retry ${attempt + 1}/${maxRetries} après ${delay}ms...`);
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
 * Main OCR function - handles both mock and Google Vision
 */
export async function runOCR(options: OCROptions): Promise<OCRResult> {
  const { imageBase64, blob, langHint } = options;
  const ocrLangHint = langHint || Deno.env.get('OCR_LANG_HINT') || 'fr';
  
  // Check for MOCK_OCR secret
  const mockOcrConfig = Deno.env.get('MOCK_OCR');
  let mockEnabled = false;
  let mockPayload = null;
  
  if (mockOcrConfig) {
    try {
      const config = JSON.parse(mockOcrConfig);
      mockEnabled = config.enabled === true;
      mockPayload = config.payload;
    } catch {
      console.warn("[OCR] Failed to parse MOCK_OCR, treating as disabled");
    }
  }
  
  // Mock mode - return immediately (0€ cost)
  if (mockEnabled && mockPayload) {
    console.log("[OCR] 🎭 Mode MOCK activé - 0€ coût GCP");
    
    // Simulate API delay
    await new Promise(resolve => setTimeout(resolve, 100));
    
    return {
      text: mockPayload.text || "",
      confidence: mockPayload.confidence || 0.92,
      provider: "mock",
      lang: mockPayload.lang || "fr",
      metadata: {
        mode: "mock",
        tokens_count: (mockPayload.text || "").split('\n').length
      }
    };
  }
  
  // Production mode - Google Vision API
  console.log("[OCR] 🌐 Mode PRODUCTION - appel Google Vision API");
  
  // Validate GCP configuration
  await validateGCPConfig();
  
  // Convert blob to base64 if needed
  let base64Image: string;
  if (imageBase64) {
    base64Image = imageBase64;
  } else if (blob) {
    base64Image = await blobToBase64(blob);
  } else {
    throw new Error("Either imageBase64 or blob must be provided");
  }
  
  // Function to call Google Vision API
  const callOCR = async () => {
    const accessToken = await getGCPAccessToken();
    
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
  
  // Retry with exponential backoff (3 attempts)
  const data = await retryWithBackoff(callOCR, 3, 1000);
  
  if (data.responses?.[0]?.error) {
    throw new Error(`Google Vision API error: ${JSON.stringify(data.responses[0].error)}`);
  }
  
  const textAnnotation = data.responses?.[0]?.fullTextAnnotation;
  
  if (!textAnnotation) {
    console.log("[OCR] ⚠️ No text detected in image");
    return {
      text: "",
      confidence: 0,
      provider: "google_vision",
      lang: ocrLangHint,
      metadata: {
        tokens_count: 0
      }
    };
  }

  const confidence = calculateAvgConfidence(textAnnotation.pages || []);
  const detectedLang = textAnnotation.pages?.[0]?.property?.detectedLanguages?.[0]?.languageCode || ocrLangHint;

  // PII-safe logging: only metadata, NO raw text
  console.log(`[OCR] ✅ Extraction: ${textAnnotation.text.length} chars, conf=${confidence.toFixed(3)}, lang=${detectedLang}`);

  return {
    text: textAnnotation.text,
    confidence,
    provider: "google_vision",
    lang: detectedLang,
    metadata: {
      pages_count: textAnnotation.pages?.length || 0
    }
  };
}
