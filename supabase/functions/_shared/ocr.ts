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
 * Extraction OCR via Lovable AI (pour PDFs et images)
 * Gemini 2.5 Flash supporte nativement les PDFs
 */
async function runOCRWithLovableAI(blob: Blob, langHint: string = 'fr'): Promise<OCRResult> {
  console.log("[OCR] 🤖 Utilisation de Lovable AI (Gemini 2.5 Flash) pour extraction");
  
  const lovableApiKey = Deno.env.get("LOVABLE_API_KEY");
  if (!lovableApiKey) {
    throw new Error("LOVABLE_API_KEY not configured");
  }

  // Convertir le blob en base64 pour l'API
  const base64Data = await blobToBase64(blob);
  const mimeType = blob.type || 'application/pdf';
  
  const prompt = `Tu es un système OCR médical expert. Extrais TOUT le texte visible de ce document médical (ordonnance).

INSTRUCTIONS CRITIQUES:
- Extrais TOUT le texte visible, même partiellement lisible
- Préserve la structure et les sauts de ligne
- Inclus TOUS les noms de tests médicaux, même abrégés
- Inclus les dates, noms de médecins, prescriptions
- Si le texte est illisible, note [ILLISIBLE]
- Langue attendue: ${langHint}

Réponds UNIQUEMENT avec le texte extrait, sans commentaire ni explication.`;

  try {
    const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${lovableApiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash",
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: prompt },
              {
                type: "image_url",
                image_url: {
                  url: `data:${mimeType};base64,${base64Data}`
                }
              }
            ]
          }
        ],
        max_tokens: 4000,
        temperature: 0.1 // Bas pour plus de précision
      })
    });

    if (!response.ok) {
      const errorText = await response.text();
      if (response.status === 429) {
        throw new Error("Rate limit Lovable AI atteint. Réessayez dans quelques instants.");
      }
      if (response.status === 402) {
        throw new Error("Crédits Lovable AI insuffisants. Rechargez votre compte.");
      }
      throw new Error(`Lovable AI error (${response.status}): ${errorText}`);
    }

    const data = await response.json();
    const extractedText = data.choices?.[0]?.message?.content || "";
    
    if (!extractedText.trim()) {
      console.log("[OCR] ⚠️ Aucun texte extrait par Lovable AI");
      return {
        text: "",
        confidence: 0,
        provider: "lovable_ai",
        lang: langHint,
        metadata: { model: "google/gemini-2.5-flash" }
      };
    }

    // Estimation de confiance basée sur la longueur du texte
    const confidence = Math.min(0.95, 0.7 + (extractedText.length / 1000) * 0.1);
    
    console.log(`[OCR] ✅ Lovable AI extraction: ${extractedText.length} chars, conf=${confidence.toFixed(3)}`);
    
    return {
      text: extractedText,
      confidence,
      provider: "lovable_ai",
      lang: langHint,
      metadata: {
        model: "google/gemini-2.5-flash",
        tokens_used: data.usage?.total_tokens
      }
    };
    
  } catch (error) {
    console.error("[OCR] Lovable AI error:", error);
    throw error;
  }
}

/**
 * Main OCR function - handles images (Google Vision) and PDFs (Lovable AI)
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
    console.log("[OCR] 🎭 Mode MOCK activé - 0€ coût");
    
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
  
  // Déterminer le type de fichier
  let fileBlob: Blob;
  if (blob) {
    fileBlob = blob;
  } else if (imageBase64) {
    // Convertir base64 en Blob (supposer que c'est une image)
    const binaryString = atob(imageBase64);
    const bytes = new Uint8Array(binaryString.length);
    for (let i = 0; i < binaryString.length; i++) {
      bytes[i] = binaryString.charCodeAt(i);
    }
    fileBlob = new Blob([bytes], { type: 'image/jpeg' });
  } else {
    throw new Error("Either imageBase64 or blob must be provided");
  }

  const mimeType = fileBlob.type.toLowerCase();
  console.log(`[OCR] Type de fichier détecté: ${mimeType}`);
  
  // Router vers la bonne méthode d'extraction
  if (mimeType === 'application/pdf') {
    // PDFs ne sont pas supportés pour le moment
    // Gemini via Lovable AI ne peut pas traiter les PDFs en mode multimodal
    // Solution future: Google Document AI ou conversion PDF→image
    console.log("[OCR] ⚠️ PDF détecté - format non supporté");
    throw new Error(
      "Les PDFs ne sont pas supportés pour le moment. " +
      "Veuillez convertir votre PDF en image (JPG, PNG, WEBP) ou prendre une photo de votre ordonnance."
    );
  } else {
    // Images → Google Vision API
    console.log("[OCR] 🖼️ Image détectée → Utilisation de Google Vision API");
    return await runOCRWithGoogleVision(fileBlob, ocrLangHint);
  }
}

/**
 * Extraction OCR via Google Vision API (pour images uniquement)
 */
async function runOCRWithGoogleVision(blob: Blob, langHint: string): Promise<OCRResult> {
  console.log("[OCR] 🌐 Mode PRODUCTION - Google Vision API");
  
  // Validate GCP configuration
  await validateGCPConfig();
  
  // Convert blob to base64
  const base64Image = await blobToBase64(blob);
  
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
                  languageHints: [langHint]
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
      lang: langHint,
      metadata: {
        tokens_count: 0
      }
    };
  }

  const confidence = calculateAvgConfidence(textAnnotation.pages || []);
  const detectedLang = textAnnotation.pages?.[0]?.property?.detectedLanguages?.[0]?.languageCode || langHint;

  // PII-safe logging: only metadata, NO raw text
  console.log(`[OCR] ✅ Google Vision: ${textAnnotation.text.length} chars, conf=${confidence.toFixed(3)}, lang=${detectedLang}`);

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
