import { corsHeaders } from '../_shared/cors.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // Liste des secrets requis pour HDS
    const requiredSecrets = [
      { key: 'INTERNAL_API_KEY', critical: true, description: 'API key interne pour sécuriser les endpoints' },
      { key: 'PII_PEPPER', critical: true, description: 'Salt pour hachage des données sensibles' },
      { key: 'ANONYMIZATION_PEPPER', critical: true, description: 'Salt pour anonymisation RGPD' },
      { key: 'RESEND_API_KEY', critical: false, description: 'API key pour envoi d\'emails' },
      { key: 'RESEND_FROM', critical: false, description: 'Adresse email expéditeur' },
      { key: 'GCP_VISION_CREDENTIALS_JSON', critical: false, description: 'Credentials GCP Vision API' },
      { key: 'GCP_PROJECT_ID', critical: false, description: 'ID du projet GCP' },
      { key: 'TWILIO_ACCOUNT_SID', critical: false, description: 'Twilio Account SID pour SMS/WhatsApp' },
      { key: 'TWILIO_AUTH_TOKEN', critical: false, description: 'Twilio Auth Token' },
    ];

    const checks = requiredSecrets.map(secret => {
      const value = Deno.env.get(secret.key);
      const exists = !!value;
      const length = value ? value.length : 0;
      
      return {
        key: secret.key,
        exists,
        length,
        critical: secret.critical,
        description: secret.description,
        status: exists ? 'ok' : (secret.critical ? 'error' : 'warning'),
      };
    });

    // Vérifier les config système
    const systemConfig = {
      NOTIF_DRY_RUN: Deno.env.get('NOTIF_DRY_RUN'),
      MOCK_OCR: Deno.env.get('MOCK_OCR'),
      OCR_PROVIDER: Deno.env.get('OCR_PROVIDER'),
      RETENTION_DAYS: Deno.env.get('RETENTION_DAYS'),
      ALLOWED_ORIGINS: Deno.env.get('ALLOWED_ORIGINS'),
    };

    const criticalIssues = checks.filter(c => c.status === 'error').length;
    const warnings = checks.filter(c => c.status === 'warning').length;

    return new Response(
      JSON.stringify({
        success: true,
        timestamp: new Date().toISOString(),
        summary: {
          total: checks.length,
          configured: checks.filter(c => c.exists).length,
          missing: checks.filter(c => !c.exists).length,
          critical_issues: criticalIssues,
          warnings: warnings,
          status: criticalIssues > 0 ? 'critical' : (warnings > 0 ? 'warning' : 'ok'),
        },
        checks,
        system_config: systemConfig,
      }),
      { 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200
      }
    );
  } catch (error: any) {
    console.error('Error checking HDS config:', error);
    return new Response(
      JSON.stringify({
        success: false,
        error: error.message,
        stack: error.stack
      }),
      { 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 500
      }
    );
  }
});
