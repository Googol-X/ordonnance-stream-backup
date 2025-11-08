import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface DiagnosticResult {
  status: 'SUCCESS' | 'WARNING' | 'ERROR';
  checks: {
    credentials_valid: boolean;
    project_id_match: boolean;
    billing_enabled: boolean;
    api_accessible: boolean;
  };
  details: {
    gcp_project_id?: string;
    gcp_project_number?: string;
    service_account?: string;
    error_message?: string;
    billing_error?: string;
  };
  recommendations: string[];
}

/**
 * Obtenir un Access Token depuis le Service Account JSON
 */
async function getGCPAccessToken(credentials: any): Promise<string> {
  const { client_email, private_key } = credentials;

  if (!client_email || !private_key) {
    throw new Error("Invalid GCP credentials: missing client_email or private_key");
  }

  const now = Math.floor(Date.now() / 1000);
  const header = { alg: "RS256", typ: "JWT" };
  const payload = {
    iss: client_email,
    scope: "https://www.googleapis.com/auth/cloud-vision",
    aud: "https://oauth2.googleapis.com/token",
    exp: now + 3600,
    iat: now
  };

  const base64url = (str: string) =>
    btoa(str)
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=/g, "");

  const headerEncoded = base64url(JSON.stringify(header));
  const payloadEncoded = base64url(JSON.stringify(payload));
  const signatureInput = `${headerEncoded}.${payloadEncoded}`;

  const encoder = new TextEncoder();
  const signatureInputBytes = encoder.encode(signatureInput);
  
  const pemKey = private_key
    .replace(/-----BEGIN PRIVATE KEY-----/, "")
    .replace(/-----END PRIVATE KEY-----/, "")
    .replace(/\s/g, "");
  
  const binaryKey = Uint8Array.from(atob(pemKey), c => c.charCodeAt(0));
  
  const cryptoKey = await crypto.subtle.importKey(
    "pkcs8",
    binaryKey,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"]
  );

  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    cryptoKey,
    signatureInputBytes
  );

  const signatureArray = Array.from(new Uint8Array(signature));
  const signatureEncoded = base64url(String.fromCharCode(...signatureArray));
  const jwt = `${signatureInput}.${signatureEncoded}`;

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
 * Test d'appel à Google Vision API pour vérifier le billing
 */
async function testGoogleVisionAPI(accessToken: string): Promise<{
  success: boolean;
  error?: string;
  billing_issue?: boolean;
}> {
  try {
    // Créer une image minimale de test (1x1 pixel blanc en base64)
    const testImage = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==";
    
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
            image: { content: testImage },
            features: [{ type: "TEXT_DETECTION", maxResults: 1 }]
          }]
        })
      }
    );

    if (!response.ok) {
      const errorText = await response.text();
      
      // Détecter si c'est une erreur de billing
      const isBillingError = errorText.includes("BILLING_DISABLED") || 
                            errorText.includes("billing to be enabled") ||
                            response.status === 403;
      
      return {
        success: false,
        error: errorText,
        billing_issue: isBillingError
      };
    }

    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Unknown error"
    };
  }
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    console.log("[GCP-DIAGNOSTIC] Démarrage du diagnostic...");

    const result: DiagnosticResult = {
      status: 'SUCCESS',
      checks: {
        credentials_valid: false,
        project_id_match: false,
        billing_enabled: false,
        api_accessible: false
      },
      details: {},
      recommendations: []
    };

    // Check #1: Vérifier la présence des credentials
    const credentialsJson = Deno.env.get("GCP_VISION_CREDENTIALS_JSON");
    const expectedProjectId = Deno.env.get("GCP_PROJECT_ID");
    const projectNumber = Deno.env.get("GCP_PROJECT_NUMBER");

    if (!credentialsJson) {
      result.status = 'ERROR';
      result.details.error_message = "GCP_VISION_CREDENTIALS_JSON secret non configuré";
      result.recommendations.push("Configurer le secret GCP_VISION_CREDENTIALS_JSON avec les credentials du service account");
      
      return new Response(JSON.stringify(result), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 200
      });
    }

    if (!expectedProjectId) {
      result.status = 'ERROR';
      result.details.error_message = "GCP_PROJECT_ID secret non configuré";
      result.recommendations.push("Configurer le secret GCP_PROJECT_ID");
      
      return new Response(JSON.stringify(result), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 200
      });
    }

    // Check #2: Parser les credentials
    let credentials: any;
    try {
      credentials = JSON.parse(credentialsJson);
      result.checks.credentials_valid = true;
      result.details.service_account = credentials.client_email;
      result.details.gcp_project_id = credentials.project_id;
    } catch (error) {
      result.status = 'ERROR';
      result.details.error_message = "Format JSON invalide pour GCP_VISION_CREDENTIALS_JSON";
      result.recommendations.push("Vérifier que le secret contient un JSON valide");
      
      return new Response(JSON.stringify(result), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 200
      });
    }

    // Check #3: Vérifier la cohérence project_id
    if (credentials.project_id !== expectedProjectId) {
      result.status = 'WARNING';
      result.details.error_message = `Project ID mismatch: Service Account utilise "${credentials.project_id}" mais GCP_PROJECT_ID = "${expectedProjectId}"`;
      result.recommendations.push(`Mettre à jour GCP_PROJECT_ID pour correspondre à "${credentials.project_id}"`);
    } else {
      result.checks.project_id_match = true;
      result.details.gcp_project_id = expectedProjectId;
      result.details.gcp_project_number = projectNumber;
    }

    // Check #4: Tester l'accès à l'API et le billing
    try {
      const accessToken = await getGCPAccessToken(credentials);
      result.checks.api_accessible = true;
      
      const visionTest = await testGoogleVisionAPI(accessToken);
      
      if (visionTest.success) {
        result.checks.billing_enabled = true;
        result.status = 'SUCCESS';
        result.recommendations.push("✅ Tout est configuré correctement ! Vous pouvez désactiver MOCK_OCR.");
      } else if (visionTest.billing_issue) {
        result.status = 'WARNING';
        result.details.billing_error = visionTest.error;
        result.recommendations.push(
          `🔧 La facturation n'est pas activée sur le projet GCP #${credentials.project_number || projectNumber}`,
          "Suivez les instructions ci-dessous pour activer la facturation",
          "Une fois activé, attendez 5-10 minutes puis relancez ce diagnostic"
        );
      } else {
        result.status = 'ERROR';
        result.details.error_message = visionTest.error;
        result.recommendations.push("Erreur lors du test de l'API Google Vision");
      }
    } catch (error) {
      result.status = 'ERROR';
      result.details.error_message = error instanceof Error ? error.message : "Unknown error";
      result.recommendations.push("Impossible d'obtenir un token d'accès GCP. Vérifier les credentials.");
    }

    console.log("[GCP-DIAGNOSTIC] Résultat:", result.status);

    return new Response(JSON.stringify(result), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 200
    });

  } catch (error) {
    console.error("[GCP-DIAGNOSTIC] Erreur:", error);
    
    return new Response(
      JSON.stringify({
        status: 'ERROR',
        checks: {
          credentials_valid: false,
          project_id_match: false,
          billing_enabled: false,
          api_accessible: false
        },
        details: {
          error_message: error instanceof Error ? error.message : "Unknown error"
        },
        recommendations: ["Une erreur inattendue s'est produite lors du diagnostic"]
      }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 500
      }
    );
  }
});
