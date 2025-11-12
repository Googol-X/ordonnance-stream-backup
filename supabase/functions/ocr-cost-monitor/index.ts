/**
 * OCR COST MONITOR - HDS COMPLIANT
 * Vérifie périodiquement l'utilisation OCR et crée des alertes aux seuils critiques
 * Exécuté toutes les heures via cron job
 */

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.80.0";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface OCRUsage {
  id: string;
  month_period: string;
  provider: string;
  document_count: number;
  free_tier_remaining: number;
  cost_usd: number;
  last_alert_threshold: number | null;
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    console.log('🔍 OCR Cost Monitor - Starting hourly check');

    // Récupérer l'utilisation du mois en cours
    const currentMonth = new Date();
    currentMonth.setDate(1);
    const monthPeriod = currentMonth.toISOString().split('T')[0];

    const { data: usage, error: usageError } = await supabase
      .from('ocr_usage_tracking')
      .select('*')
      .eq('month_period', monthPeriod)
      .eq('provider', 'google')
      .maybeSingle();

    if (usageError) {
      throw usageError;
    }

    // Si pas d'utilisation ce mois-ci, rien à vérifier
    if (!usage) {
      console.log('✅ No OCR usage this month');
      return new Response(JSON.stringify({
        success: true,
        message: 'Aucune utilisation OCR ce mois-ci',
        usage_count: 0
      }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    const usagePercentage = (usage.document_count / 1000) * 100;
    const alerts: string[] = [];

    console.log(`📊 Current usage: ${usage.document_count}/1000 (${Math.round(usagePercentage)}%)`);

    // Déterminer les seuils d'alerte à déclencher
    const thresholds = [
      { pct: 80, type: 'ocr_cost_80_percent', severity: 'info' },
      { pct: 90, type: 'ocr_cost_90_percent', severity: 'warning' },
      { pct: 95, type: 'ocr_cost_95_percent', severity: 'warning' },
      { pct: 100, type: 'ocr_cost_100_percent', severity: 'critical' }
    ];

    for (const threshold of thresholds) {
      // Créer une alerte si le seuil est atteint et non déjà envoyé
      if (
        usagePercentage >= threshold.pct &&
        (!usage.last_alert_threshold || usage.last_alert_threshold < threshold.pct)
      ) {
        const message = threshold.pct < 100
          ? `⚠️ ${threshold.pct}% du quota gratuit OCR atteint (${usage.document_count}/1000 documents)`
          : `🚨 Quota gratuit OCR dépassé ! ${usage.document_count}/1000 documents utilisés. Coût estimé: $${usage.cost_usd}`;

        console.log(`🚨 Creating alert: ${threshold.type}`);

        const { error: alertError } = await supabase
          .from('system_alerts')
          .insert({
            alert_type: threshold.type,
            severity: threshold.severity,
            message,
            metadata_json: {
              month_period: usage.month_period,
              document_count: usage.document_count,
              free_tier_remaining: usage.free_tier_remaining,
              cost_usd: usage.cost_usd,
              usage_percentage: Math.round(usagePercentage),
              provider: usage.provider
            },
            resolved: false
          });

        if (alertError) {
          console.error(`❌ Error creating alert ${threshold.type}:`, alertError);
        } else {
          alerts.push(threshold.type);
          
          // Log dans audit_logs
          await supabase.from('audit_logs').insert({
            event: 'ocr_cost_alert_created',
            action: 'system_monitoring',
            details_json: {
              alert_type: threshold.type,
              usage_percentage: Math.round(usagePercentage),
              document_count: usage.document_count,
              cost_usd: usage.cost_usd
            },
            success: true
          });

          // Mettre à jour le dernier seuil d'alerte envoyé
          await supabase
            .from('ocr_usage_tracking')
            .update({ last_alert_threshold: threshold.pct })
            .eq('id', usage.id);

          console.log(`✅ Alert created: ${threshold.type}`);
        }
      }
    }

    // Alerte spéciale si dépassement significatif (>1500 docs)
    if (usage.document_count > 1500 && (!usage.last_alert_threshold || usage.last_alert_threshold < 150)) {
      console.log('🚨 Creating exceeded alert (>1500 docs)');

      const { error: exceedError } = await supabase
        .from('system_alerts')
        .insert({
          alert_type: 'ocr_cost_exceeded',
          severity: 'critical',
          message: `🚨 Dépassement significatif du quota OCR ! ${usage.document_count} documents traités ce mois-ci. Coût estimé: $${usage.cost_usd}`,
          metadata_json: {
            month_period: usage.month_period,
            document_count: usage.document_count,
            cost_usd: usage.cost_usd,
            exceeded_by: usage.document_count - 1000
          },
          resolved: false
        });

      if (!exceedError) {
        alerts.push('ocr_cost_exceeded');
        
        await supabase.from('audit_logs').insert({
          event: 'ocr_cost_exceeded',
          action: 'system_monitoring',
          details_json: {
            document_count: usage.document_count,
            exceeded_by: usage.document_count - 1000,
            cost_usd: usage.cost_usd
          },
          success: true
        });

        await supabase
          .from('ocr_usage_tracking')
          .update({ last_alert_threshold: 150 })
          .eq('id', usage.id);

        console.log('✅ Exceeded alert created');
      }
    }

    const responseData = {
      success: true,
      usage: {
        document_count: usage.document_count,
        free_tier_remaining: usage.free_tier_remaining,
        cost_usd: usage.cost_usd,
        usage_percentage: Math.round(usagePercentage),
        month_period: usage.month_period
      },
      alerts_created: alerts,
      message: alerts.length > 0 
        ? `${alerts.length} alerte(s) créée(s)` 
        : 'Aucune alerte à créer'
    };

    console.log('✅ OCR Cost Monitor completed:', responseData);

    return new Response(JSON.stringify(responseData), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });

  } catch (error: any) {
    console.error('❌ Error in ocr-cost-monitor:', error);
    return new Response(JSON.stringify({ 
      error: error.message,
      success: false
    }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
});
