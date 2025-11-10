import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import { corsHeaders } from "../_shared/cors.ts";
import { requireInternalKey } from '../_shared/api-key.ts';

interface QuarterlyReport {
  period: {
    start_date: string;
    end_date: string;
    quarter: number;
    year: number;
  };
  metrics: {
    avg_hds_score: number;
    min_hds_score: number;
    max_hds_score: number;
    rolling_avg_30d: number;
    rolling_avg_60d: number;
    rolling_avg_90d: number;
  };
  compliance_status: 'COMPLIANT' | 'AT_RISK' | 'NON_COMPLIANT';
  incidents: any[];
  recommendations: string[];
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // ✅ Require internal API key for security
    await requireInternalKey(req);
    console.log('✅ Internal API key validated for quarterly report');

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    const now = new Date();
    const startDate = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);

    console.log(`[QUARTERLY] Generating report for period: ${startDate.toISOString()} to ${now.toISOString()}`);

    // Fetch all HDS monitoring reports from last 90 days
    const { data: reports, error: reportsError } = await supabase
      .from('hds_monitoring_reports')
      .select('*')
      .gte('created_at_utc', startDate.toISOString())
      .order('created_at_utc', { ascending: true });

    if (reportsError) {
      throw new Error(`Failed to fetch reports: ${reportsError.message}`);
    }

    if (!reports || reports.length === 0) {
      throw new Error('No monitoring reports found for the last 90 days');
    }

    // Calculate metrics
    const scores = reports.map(r => r.score);
    const avgScore = scores.reduce((sum, s) => sum + s, 0) / scores.length;
    const minScore = Math.min(...scores);
    const maxScore = Math.max(...scores);

    // Rolling averages
    const last30 = reports.slice(-30);
    const last60 = reports.slice(-60);
    const rolling30 = last30.length > 0 
      ? last30.reduce((sum, r) => sum + r.score, 0) / last30.length 
      : avgScore;
    const rolling60 = last60.length > 0 
      ? last60.reduce((sum, r) => sum + r.score, 0) / last60.length 
      : avgScore;

    // Determine compliance status
    let complianceStatus: 'COMPLIANT' | 'AT_RISK' | 'NON_COMPLIANT';
    if (avgScore >= 90) {
      complianceStatus = 'COMPLIANT';
    } else if (avgScore >= 80) {
      complianceStatus = 'AT_RISK';
    } else {
      complianceStatus = 'NON_COMPLIANT';
    }

    // Fetch incidents from last 90 days
    const { data: incidents } = await supabase
      .from('production_alerts')
      .select('*')
      .gte('created_at_utc', startDate.toISOString())
      .eq('severity', 'CRITICAL')
      .order('created_at_utc', { ascending: false })
      .limit(10);

    // Generate recommendations
    const recommendations: string[] = [];
    if (avgScore < 90) {
      recommendations.push('Improve HDS compliance score to meet the 90+ threshold');
    }
    if (minScore < 80) {
      recommendations.push('Investigate periods with scores below 80 to prevent future drops');
    }
    if (incidents && incidents.length > 5) {
      recommendations.push('Reduce critical alert frequency through proactive monitoring');
    }
    if (rolling30 < rolling60) {
      recommendations.push('Recent performance trend is declining - investigate causes');
    }

    const currentQuarter = Math.floor((now.getMonth() + 3) / 3);
    const quarterlyReport: QuarterlyReport = {
      period: {
        start_date: startDate.toISOString(),
        end_date: now.toISOString(),
        quarter: currentQuarter,
        year: now.getFullYear()
      },
      metrics: {
        avg_hds_score: Math.round(avgScore * 100) / 100,
        min_hds_score: minScore,
        max_hds_score: maxScore,
        rolling_avg_30d: Math.round(rolling30 * 100) / 100,
        rolling_avg_60d: Math.round(rolling60 * 100) / 100,
        rolling_avg_90d: Math.round(avgScore * 100) / 100
      },
      compliance_status: complianceStatus,
      incidents: incidents || [],
      recommendations
    };

    console.log('[QUARTERLY] Report generated:', {
      quarter: currentQuarter,
      year: now.getFullYear(),
      avg_score: avgScore,
      status: complianceStatus
    });

    // Archive to storage
    const fileName = `HDS_QUARTERLY_Q${currentQuarter}_${now.getFullYear()}.json`;
    const { error: uploadError } = await supabase.storage
      .from('hds-archive')
      .upload(
        `quarterly/${fileName}`,
        JSON.stringify(quarterlyReport, null, 2),
        {
          contentType: 'application/json',
          upsert: true
        }
      );

    if (uploadError) {
      console.warn('[QUARTERLY] Failed to archive report:', uploadError.message);
    } else {
      console.log(`[QUARTERLY] Report archived: quarterly/${fileName}`);
    }

    // Log to pipeline_events
    await supabase.from('pipeline_events').insert({
      event: 'hds_quarterly_report_generated',
      step: 'report_generation',
      status: 'SUCCESS',
      payload_json: {
        quarter: currentQuarter,
        year: now.getFullYear(),
        avg_score: avgScore,
        compliance_status: complianceStatus,
        file_path: `quarterly/${fileName}`
      }
    });

    return new Response(JSON.stringify(quarterlyReport), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });

  } catch (error: any) {
    console.error('[QUARTERLY] Error:', error);
    return new Response(JSON.stringify({
      error: error.message
    }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
});
