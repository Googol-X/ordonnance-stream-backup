/**
 * Google Cloud Vision OCR Integration
 */

interface GCVisionCredentials {
  type: string;
  project_id: string;
  private_key_id: string;
  private_key: string;
  client_email: string;
  client_id: string;
  auth_uri: string;
  token_uri: string;
  auth_provider_x509_cert_url: string;
  client_x509_cert_url: string;
}

interface GCVisionResponse {
  responses: Array<{
    textAnnotations?: Array<{
      description: string;
      locale?: string;
    }>;
    fullTextAnnotation?: {
      text: string;
      pages: Array<{
        confidence: number;
      }>;
    };
    error?: {
      code: number;
      message: string;
    };
  }>;
}

/**
 * Get Google Cloud Vision credentials
 */
function getGCVisionCredentials(): GCVisionCredentials {
  const credentialsJson = Deno.env.get('GCP_VISION_CREDENTIALS_JSON');
  
  if (!credentialsJson) {
    throw new Error('GCP_VISION_CREDENTIALS_JSON not configured');
  }

  try {
    return JSON.parse(credentialsJson);
  } catch (error) {
    throw new Error('Invalid GCP credentials JSON');
  }
}

/**
 * Create JWT for Google Cloud authentication
 */
async function createJWT(credentials: GCVisionCredentials): Promise<string> {
  const header = {
    alg: 'RS256',
    typ: 'JWT',
  };

  const now = Math.floor(Date.now() / 1000);
  const payload = {
    iss: credentials.client_email,
    scope: 'https://www.googleapis.com/auth/cloud-platform',
    aud: credentials.token_uri,
    exp: now + 3600,
    iat: now,
  };

  const encoder = new TextEncoder();
  const headerB64 = btoa(JSON.stringify(header));
  const payloadB64 = btoa(JSON.stringify(payload));
  const signatureInput = `${headerB64}.${payloadB64}`;

  // Import private key
  const pemKey = credentials.private_key.replace(/\\n/g, '\n');
  const keyData = pemKey
    .replace('-----BEGIN PRIVATE KEY-----', '')
    .replace('-----END PRIVATE KEY-----', '')
    .replace(/\s/g, '');

  const binaryKey = Uint8Array.from(atob(keyData), (c) => c.charCodeAt(0));

  const cryptoKey = await crypto.subtle.importKey(
    'pkcs8',
    binaryKey,
    {
      name: 'RSASSA-PKCS1-v1_5',
      hash: 'SHA-256',
    },
    false,
    ['sign']
  );

  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    encoder.encode(signatureInput)
  );

  const signatureB64 = btoa(String.fromCharCode(...new Uint8Array(signature)));

  return `${signatureInput}.${signatureB64}`;
}

/**
 * Get OAuth2 access token
 */
async function getAccessToken(credentials: GCVisionCredentials): Promise<string> {
  const jwt = await createJWT(credentials);

  const response = await fetch(credentials.token_uri, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt,
    }),
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Failed to get access token: ${error}`);
  }

  const data = await response.json();
  return data.access_token;
}

/**
 * Download file as base64
 */
async function downloadFileAsBase64(url: string): Promise<string> {
  const response = await fetch(url);
  
  if (!response.ok) {
    throw new Error(`Failed to download file: ${response.statusText}`);
  }

  const arrayBuffer = await response.arrayBuffer();
  const bytes = new Uint8Array(arrayBuffer);
  const binary = Array.from(bytes, (byte) => String.fromCharCode(byte)).join('');
  return btoa(binary);
}

/**
 * Process document with Google Cloud Vision
 */
export async function processWithGCVision(fileUrl: string): Promise<{
  text: string;
  confidence: number;
  page_count: number;
  raw_response: any;
}> {
  console.log('[gcvision] Starting OCR for:', fileUrl);

  // Get credentials and access token
  const credentials = getGCVisionCredentials();
  const accessToken = await getAccessToken(credentials);

  // Download and encode file
  const base64Content = await downloadFileAsBase64(fileUrl);

  // Call Vision API
  const visionApiUrl = `https://vision.googleapis.com/v1/images:annotate`;
  
  const requestBody = {
    requests: [
      {
        image: {
          content: base64Content,
        },
        features: [
          {
            type: 'DOCUMENT_TEXT_DETECTION',
            maxResults: 1,
          },
        ],
        imageContext: {
          languageHints: ['fr', 'en'],
        },
      },
    ],
  };

  const response = await fetch(visionApiUrl, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(requestBody),
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Vision API error: ${error}`);
  }

  const data: GCVisionResponse = await response.json();

  // Check for errors in response
  if (data.responses[0]?.error) {
    throw new Error(`Vision API error: ${data.responses[0].error.message}`);
  }

  // Extract text and confidence
  const fullTextAnnotation = data.responses[0]?.fullTextAnnotation;
  
  if (!fullTextAnnotation) {
    throw new Error('No text detected in image');
  }

  const text = fullTextAnnotation.text;
  const pages = fullTextAnnotation.pages || [];
  const avgConfidence = pages.length > 0
    ? pages.reduce((sum, page) => sum + page.confidence, 0) / pages.length
    : 0.0;

  console.log('[gcvision] OCR completed:', {
    text_length: text.length,
    confidence: avgConfidence,
    page_count: pages.length,
  });

  return {
    text,
    confidence: avgConfidence,
    page_count: pages.length,
    raw_response: data,
  };
}
