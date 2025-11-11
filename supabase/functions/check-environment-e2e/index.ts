import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsHeaders } from '../_shared/cors.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

interface SecretCheck {
  key: string;
  critical: boolean;
  service: string;
  status: 'PRESENT' | 'MISSING' | 'INVALID_FORMAT';
  format?: 'json' | 'string' | 'boolean';
  length?: number;
}

interface ToggleCheck {
  key: string;
  value?: string;
  source: 'secrets' | 'db' | 'secrets+db' | 'none';
  status: 'PRESENT' | 'CREATED' | 'MISSING';
  defaultValue?: string;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

    // 1. Définir les secrets requis
    const REQUIRED_SECRETS = [
      { key: 'GCP_VISION_SERVICE_ACCOUNT', critical: true, service: 'OCR Google Vision', format: 'json' as const },
      { key: 'RESEND_API_KEY', critical: true, service: 'Email Resend', format: 'string' as const },
      { key: 'TWILIO_ACCOUNT_SID', critical: true, service: 'SMS/WhatsApp', format: 'string' as const },
      { key: 'TWILIO_AUTH_TOKEN', critical: true, service: 'SMS/WhatsApp', format: 'string' as const },
      { key: 'TWILIO_SANDBOX_NUMBER', critical: true, service: 'Twilio Sandbox Number', format: 'string' as const },
    ];

    const REQUIRED_TOGGLES = [
      { key: 'NOTIF_DRY_RUN', type: 'boolean', default: 'true', description: 'Mode dry-run pour notifications (true = pas d\'envoi réel)' },
      { key: 'OCR_DRY_RUN', type: 'boolean', default: 'false', description: 'Mode dry-run pour OCR (true = mock OCR, false = appels GCP réels)' },
      { key: 'MOCK_OCR', type: 'json', default: '{"enabled": true}', description: 'Configuration du mock OCR pour les tests E2E' },
      { key: 'ALLOW_RAW_LOGS', type: 'boolean', default: 'false', description: 'Autoriser les logs non sanitizés (false = PII protection active)' },
    ];

    // 2. Vérifier les secrets
    const secretsReport: SecretCheck[] = [];
    let missingCritical: string[] = [];

    for (const secret of REQUIRED_SECRETS) {
      const value = Deno.env.get(secret.key);
      const check: SecretCheck = {
        key: secret.key,
        critical: secret.critical,
        service: secret.service,
        format: secret.format,
        status: 'MISSING',
      };

      if (value && value !== '<TO_DEFINE>') {
        check.length = value.length;

        // Valider le format si JSON
        if (secret.format === 'json') {
          try {
            const parsed = JSON.parse(value);
            // Vérifier les champs requis pour GCP
            if (secret.key === 'GCP_VISION_SERVICE_ACCOUNT') {
              if (parsed.client_email && parsed.private_key && parsed.project_id) {
                check.status = 'PRESENT';
              } else {
                check.status = 'INVALID_FORMAT';
                if (secret.critical) missingCritical.push(secret.key);
              }
            } else {
              check.status = 'PRESENT';
            }
          } catch {
            check.status = 'INVALID_FORMAT';
            if (secret.critical) missingCritical.push(secret.key);
          }
        } else {
          // Valider format E.164 pour TWILIO_SANDBOX_NUMBER
          if (secret.key === 'TWILIO_SANDBOX_NUMBER') {
            const e164Regex = /^\+[1-9]\d{1,14}$/;
            if (e164Regex.test(value)) {
              check.status = 'PRESENT';
            } else {
              check.status = 'INVALID_FORMAT';
              if (secret.critical) missingCritical.push(secret.key);
            }
          } else {
            check.status = 'PRESENT';
          }
        }
      } else {
        if (secret.critical) missingCritical.push(secret.key);
      }

      secretsReport.push(check);
    }

    // 3. Vérifier et créer les toggles
    const togglesReport: ToggleCheck[] = [];
    const actionsPerformed: string[] = [];
    const currentEnv = Deno.env.get('ENVIRONMENT') || 'PREPROD';

    for (const toggle of REQUIRED_TOGGLES) {
      const check: ToggleCheck = {
        key: toggle.key,
        source: 'none',
        status: 'MISSING',
        defaultValue: toggle.default,
      };

      // Vérifier dans les secrets
      const secretValue = Deno.env.get(toggle.key);
      let dbValue: string | null = null;

      // Vérifier dans system_config
      const { data: configData } = await supabase
        .from('system_config')
        .select('config_value')
        .eq('config_key', toggle.key)
        .eq('environment', currentEnv)
        .maybeSingle();

      if (configData) {
        dbValue = configData.config_value;
      }

      // Déterminer le statut
      if (secretValue && dbValue) {
        check.source = 'secrets+db';
        check.value = secretValue;
        check.status = 'PRESENT';
      } else if (secretValue) {
        check.source = 'secrets';
        check.value = secretValue;
        check.status = 'PRESENT';
      } else if (dbValue) {
        check.source = 'db';
        check.value = dbValue;
        check.status = 'PRESENT';
      } else {
        // Créer dans system_config si manquant
        const { error } = await supabase
          .from('system_config')
          .insert({
            config_key: toggle.key,
            config_value: toggle.default,
            environment: currentEnv,
            description: toggle.description,
          });

        if (!error) {
          check.source = 'db';
          check.value = toggle.default;
          check.status = 'CREATED';
          actionsPerformed.push(`${toggle.key} créé dans system_config avec valeur '${toggle.default}'`);
        }
      }

      togglesReport.push(check);
    }

    // 4. Générer le rapport final
    const allPresent = secretsReport.filter(s => s.status !== 'PRESENT').length === 0;
    const allTogglesOk = togglesReport.filter(t => t.status === 'MISSING').length === 0;
    const globalStatus = (allPresent && allTogglesOk && missingCritical.length === 0)
      ? '✅ Environment Check Passed'
      : '⚠️ Missing Configurations';

    const report = {
      status: globalStatus,
      timestamp: new Date().toISOString(),
      environment: currentEnv,
      summary: {
        total_checks: secretsReport.length + togglesReport.length,
        present: secretsReport.filter(s => s.status === 'PRESENT').length + togglesReport.filter(t => t.status === 'PRESENT').length,
        missing: secretsReport.filter(s => s.status === 'MISSING').length + togglesReport.filter(t => t.status === 'MISSING').length,
        created: togglesReport.filter(t => t.status === 'CREATED').length,
        invalid: secretsReport.filter(s => s.status === 'INVALID_FORMAT').length,
      },
      secrets: secretsReport,
      toggles: togglesReport,
      missing_critical: missingCritical,
      actions_performed: actionsPerformed,
      recommendations: generateRecommendations(secretsReport, togglesReport, missingCritical),
    };

    // 5. Logger dans audit_logs
    await supabase.from('audit_logs').insert({
      event: 'environment_check_completed',
      action: 'verify_environment',
      function_name: 'check-environment-e2e',
      success: globalStatus.includes('Passed'),
      details_json: {
        summary: report.summary,
        missing_critical: report.missing_critical,
        actions_performed: report.actions_performed,
      },
      metadata_json: {
        environment: currentEnv,
        timestamp: report.timestamp,
      },
    });

    console.log('Environment check completed:', JSON.stringify(report.summary, null, 2));

    // Format de retour demandé par l'utilisateur
    const userFriendlyReport = {
      variables: [
        ...secretsReport.map(s => ({
          name: s.key,
          status: s.status === 'PRESENT' ? 'present' : s.status === 'INVALID_FORMAT' ? 'invalid' : 'created_placeholder',
          note: s.status === 'PRESENT' 
            ? `${s.service} configured` 
            : s.status === 'INVALID_FORMAT' 
              ? `Invalid format for ${s.service}` 
              : `Missing - requires manual input in Settings > Environment Variables`,
        })),
        ...togglesReport.map(t => ({
          name: t.key,
          status: t.status === 'PRESENT' ? 'present' : t.status === 'CREATED' ? 'created_placeholder' : 'created_placeholder',
          note: t.status === 'PRESENT' 
            ? `Value: ${t.value} (from ${t.source})` 
            : `Created with default value: ${t.value}`,
        })),
      ],
      overall: {
        ready_for_e2e: globalStatus.includes('Passed') && missingCritical.length === 0,
      },
      detailed_report: report, // Rapport complet pour l'UI
    };

    return new Response(
      JSON.stringify({
        success: true,
        data: userFriendlyReport,
      }),
      { 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200,
      }
    );
  } catch (error: any) {
    console.error('Error checking environment:', error);
    return new Response(
      JSON.stringify({
        success: false,
        error: error.message,
        stack: error.stack,
      }),
      { 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 500,
      }
    );
  }
});

function generateRecommendations(
  secrets: SecretCheck[],
  toggles: ToggleCheck[],
  missingCritical: string[]
): string[] {
  const recommendations: string[] = [];

  // Secrets critiques manquants
  if (missingCritical.length > 0) {
    recommendations.push(`⚠️ CRITIQUE: ${missingCritical.length} secret(s) critique(s) manquant(s): ${missingCritical.join(', ')}`);
    recommendations.push('Ajouter ces secrets via Lovable Cloud Settings > Environment Variables');
  } else {
    recommendations.push('✅ Tous les secrets critiques sont présents');
  }

  // Secrets optionnels
  const missingOptional = secrets.filter(s => !s.critical && s.status === 'MISSING');
  if (missingOptional.length > 0) {
    recommendations.push(`ℹ️ ${missingOptional.length} secret(s) optionnel(s) manquant(s): ${missingOptional.map(s => s.key).join(', ')}`);
  }

  // Toggles créés
  const created = toggles.filter(t => t.status === 'CREATED');
  if (created.length > 0) {
    recommendations.push(`✅ ${created.length} variable(s) créée(s) automatiquement dans system_config`);
  }

  // Format invalide
  const invalidFormat = secrets.filter(s => s.status === 'INVALID_FORMAT');
  if (invalidFormat.length > 0) {
    recommendations.push(`⚠️ ${invalidFormat.length} secret(s) avec format invalide: ${invalidFormat.map(s => s.key).join(', ')}`);
  }

  // Status global
  if (missingCritical.length === 0 && invalidFormat.length === 0) {
    recommendations.push('🚀 Environnement prêt pour test patient E2E (OCR + Email + SMS)');
  }

  return recommendations;
}
