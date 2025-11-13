import { corsHeaders } from "../_shared/cors.ts";

interface SecretCheck {
  key: string;
  configured: boolean;
  length?: number;
  category: "OCR" | "Notification" | "Security" | "System" | "Database";
  usage: string;
  critical: boolean;
  recommendation?: string;
}

interface ConfigReport {
  timestamp: string;
  environment: string;
  summary: {
    total_secrets: number;
    configured: number;
    missing: number;
    critical_missing: number;
  };
  secrets: SecretCheck[];
  coherence_checks: {
    status: "OK" | "WARNING" | "ERROR";
    message: string;
    details?: string;
  }[];
  security_recommendations: string[];
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const secretsToCheck: Omit<SecretCheck, "configured" | "length">[] = [
      // OCR Configuration
      { key: "OCR_PROVIDER", category: "OCR", usage: "Provider OCR (google/mock)", critical: true },
      { key: "OCR_LANG_HINT", category: "OCR", usage: "Langue pour OCR (fr)", critical: false },
      { key: "GCP_VISION_CREDENTIALS_JSON", category: "OCR", usage: "Credentials Google Vision API", critical: true },
      { key: "GCP_PROJECT_ID", category: "OCR", usage: "ID projet GCP", critical: true },
      { key: "GCP_PROJECT_NUMBER", category: "OCR", usage: "Numéro projet GCP", critical: true },
      { key: "MOCK_OCR", category: "OCR", usage: "Configuration mock OCR pour tests", critical: false, recommendation: "Recommandé pour E2E sans coûts" },
      { key: "FREE_MODE", category: "OCR", usage: "Mode gratuit (force mock OCR)", critical: false, recommendation: "Recommandé pour dev/test" },
      
      // Notifications
      { key: "RESEND_API_KEY", category: "Notification", usage: "API key Resend (emails)", critical: true },
      { key: "RESEND_FROM", category: "Notification", usage: "Email expéditeur", critical: true },
      { key: "RESEND_BASE", category: "Notification", usage: "Base URL Resend", critical: false },
      { key: "TWILIO_ACCOUNT_SID", category: "Notification", usage: "Twilio Account SID (SMS/WhatsApp)", critical: true },
      { key: "TWILIO_AUTH_TOKEN", category: "Notification", usage: "Twilio Auth Token", critical: true },
      { key: "TWILIO_WHATSAPP_FROM", category: "Notification", usage: "Numéro WhatsApp Twilio", critical: true },
      { key: "NOTIF_DRY_RUN", category: "Notification", usage: "Mode test notifications (true/false)", critical: false },
      
      // Security
      { key: "INTERNAL_API_KEY", category: "Security", usage: "Clé API interne (cron/service)", critical: true },
      { key: "PII_PEPPER", category: "Security", usage: "Pepper pour hachage PII", critical: true },
      { key: "ANONYMIZATION_PEPPER", category: "Security", usage: "Pepper pour anonymisation", critical: true },
      { key: "ALLOWED_ORIGINS", category: "Security", usage: "Origines autorisées CORS", critical: true },
      { key: "ALLOW_RAW_LOGS", category: "Security", usage: "Logs non sanitizés (false prod)", critical: true },
      
      // System
      { key: "RETENTION_DAYS", category: "System", usage: "Rétention logs audit (jours)", critical: false },
      { key: "PILOT_LBM_NAME", category: "System", usage: "Nom laboratoire pilote", critical: false },
      
      // Database
      { key: "SUPABASE_URL", category: "Database", usage: "URL Supabase", critical: true },
      { key: "SUPABASE_ANON_KEY", category: "Database", usage: "Clé anonyme Supabase", critical: true },
      { key: "SUPABASE_SERVICE_ROLE_KEY", category: "Database", usage: "Clé service role Supabase", critical: true },
      { key: "SUPABASE_DB_URL", category: "Database", usage: "URL database Supabase", critical: true },
    ];

    // Check all secrets
    const secrets: SecretCheck[] = secretsToCheck.map(s => {
      const value = Deno.env.get(s.key);
      return {
        ...s,
        configured: !!value,
        length: value ? value.length : undefined,
      };
    });

    const configured = secrets.filter(s => s.configured).length;
    const missing = secrets.filter(s => !s.configured).length;
    const critical_missing = secrets.filter(s => !s.configured && s.critical).length;

    // Coherence checks
    const coherence_checks: ConfigReport["coherence_checks"] = [];

    // Check OCR configuration coherence
    const ocrProvider = Deno.env.get("OCR_PROVIDER") || "google";
    const mockOcr = Deno.env.get("MOCK_OCR");
    const freeMode = Deno.env.get("FREE_MODE");
    const gcpCreds = Deno.env.get("GCP_VISION_CREDENTIALS_JSON");

    if (ocrProvider === "google" && !gcpCreds) {
      coherence_checks.push({
        status: "ERROR",
        message: "OCR_PROVIDER=google mais GCP_VISION_CREDENTIALS_JSON manquant",
        details: "Le provider Google Vision nécessite les credentials GCP"
      });
    }

    if (!mockOcr && !freeMode) {
      coherence_checks.push({
        status: "WARNING",
        message: "MOCK_OCR et FREE_MODE non configurés",
        details: "Recommandé pour E2E sans coûts. Usage réel de Google Vision API facturé."
      });
    }

    // Check notification configuration
    const notifDryRun = Deno.env.get("NOTIF_DRY_RUN");
    const environment = Deno.env.get("ENVIRONMENT") || "PREPROD";
    
    if (environment === "PREPROD" && notifDryRun !== "true") {
      coherence_checks.push({
        status: "WARNING",
        message: "ENVIRONMENT=PREPROD mais NOTIF_DRY_RUN pas activé",
        details: "En PREPROD, recommandé d'activer NOTIF_DRY_RUN=true pour éviter l'envoi réel"
      });
    }

    // Check security configuration
    const allowRawLogs = Deno.env.get("ALLOW_RAW_LOGS");
    if (environment === "PRODUCTION" && allowRawLogs === "true") {
      coherence_checks.push({
        status: "ERROR",
        message: "ALLOW_RAW_LOGS=true en PRODUCTION",
        details: "CRITIQUE: Les logs non sanitizés exposent des PII. DOIT être false en production."
      });
    }

    const allowedOrigins = Deno.env.get("ALLOWED_ORIGINS");
    if (allowedOrigins && allowedOrigins.includes("*")) {
      coherence_checks.push({
        status: "ERROR",
        message: "ALLOWED_ORIGINS contient '*' (wildcard)",
        details: "CRITIQUE: Accepte toutes les origines. Spécifier les domaines explicitement."
      });
    }

    // Security recommendations
    const security_recommendations: string[] = [];

    if (!mockOcr && !freeMode) {
      security_recommendations.push("Configurer MOCK_OCR et FREE_MODE pour tests E2E sans coûts OCR");
    }

    if (environment === "PREPROD" && notifDryRun !== "true") {
      security_recommendations.push("Activer NOTIF_DRY_RUN=true en PREPROD pour éviter notifications réelles");
    }

    if (allowRawLogs === "true") {
      security_recommendations.push("Désactiver ALLOW_RAW_LOGS en production (risque RGPD/HDS)");
    }

    if (critical_missing > 0) {
      security_recommendations.push(`${critical_missing} secret(s) critique(s) manquant(s) - vérifier la configuration`);
    }

    const internalApiKey = Deno.env.get("INTERNAL_API_KEY");
    if (internalApiKey && internalApiKey.length < 32) {
      security_recommendations.push("INTERNAL_API_KEY trop court (< 32 caractères) - générer une clé plus forte");
    }

    const report: ConfigReport = {
      timestamp: new Date().toISOString(),
      environment,
      summary: {
        total_secrets: secrets.length,
        configured,
        missing,
        critical_missing,
      },
      secrets,
      coherence_checks,
      security_recommendations,
    };

    return new Response(JSON.stringify(report, null, 2), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error: any) {
    console.error("Error generating config report:", error);
    return new Response(
      JSON.stringify({ error: error.message }),
      { 
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" }
      }
    );
  }
});
