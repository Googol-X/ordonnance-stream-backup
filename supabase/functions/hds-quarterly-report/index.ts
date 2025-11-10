import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import { corsHeaders } from "../_shared/cors.ts";
import { requireInternalKey } from '../_shared/api-key.ts';
import { z } from 'https://deno.land/x/zod@v3.22.4/mod.ts';

// ✅ Validation schema for quarterly report request
const QuarterlyReportRequestSchema = z.object({
  custom_start_date: z.string().datetime().optional()
    .describe('Custom start date in ISO 8601 format (e.g., 2025-01-01T00:00:00Z)'),
  custom_end_date: z.string().datetime().optional()
    .describe('Custom end date in ISO 8601 format (e.g., 2025-03-31T23:59:59Z)'),
  include_incidents: z.boolean().optional().default(true)
    .describe('Whether to include critical incidents in the report'),
  incident_limit: z.number().int().min(1).max(50).optional().default(10)
    .describe('Maximum number of incidents to include (1-50)'),
}).strict();

type QuarterlyReportRequest = z.infer<typeof QuarterlyReportRequestSchema>;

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

    // ✅ Parse and validate request body
    const body = await req.json().catch(() => ({}));
    const validated = QuarterlyReportRequestSchema.parse(body);
    
    console.log('[QUARTERLY] Request parameters:', {
      has_custom_dates: !!(validated.custom_start_date || validated.custom_end_date),
      include_incidents: validated.include_incidents,
      incident_limit: validated.incident_limit
    });

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    // Use custom dates if provided, otherwise default to last 90 days
    const now = new Date();
    const startDate = validated.custom_start_date 
      ? new Date(validated.custom_start_date)
      : new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
    const endDate = validated.custom_end_date 
      ? new Date(validated.custom_end_date)
      : now;

    // Validate date range
    if (startDate >= endDate) {
      throw new Error('start_date must be before end_date');
    }

    const daysDiff = Math.ceil((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24));
    if (daysDiff > 365) {
      throw new Error('Date range cannot exceed 365 days');
    }

    console.log(`[QUARTERLY] Generating report for period: ${startDate.toISOString()} to ${endDate.toISOString()}`);
    console.log(`[QUARTERLY] Period: ${daysDiff} days`);

    // Fetch all HDS monitoring reports for the specified period
    const { data: reports, error: reportsError } = await supabase
      .from('hds_monitoring_reports')
      .select('*')
      .gte('created_at_utc', startDate.toISOString())
      .lte('created_at_utc', endDate.toISOString())
      .order('created_at_utc', { ascending: true });

    if (reportsError) {
      throw new Error(`Failed to fetch reports: ${reportsError.message}`);
    }

    if (!reports || reports.length === 0) {
      throw new Error(`No monitoring reports found for the period ${startDate.toISOString()} to ${endDate.toISOString()}`);
    }

    console.log(`[QUARTERLY] Found ${reports.length} monitoring reports`);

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

    // Fetch incidents based on parameters
    let incidents = [];
    if (validated.include_incidents) {
      const { data: incidentsData } = await supabase
        .from('production_alerts')
        .select('*')
        .gte('created_at_utc', startDate.toISOString())
        .lte('created_at_utc', endDate.toISOString())
        .eq('severity', 'CRITICAL')
        .order('created_at_utc', { ascending: false })
        .limit(validated.incident_limit);
      
      incidents = incidentsData || [];
      console.log(`[QUARTERLY] Found ${incidents.length} critical incidents`);
    } else {
      console.log('[QUARTERLY] Incidents excluded from report by request');
    }

    // Generate recommendations
    const recommendations: string[] = [];
    if (avgScore < 90) {
      recommendations.push('Improve HDS compliance score to meet the 90+ threshold');
    }
    if (minScore < 80) {
      recommendations.push('Investigate periods with scores below 80 to prevent future drops');
    }
    if (validated.include_incidents && incidents.length > 5) {
      recommendations.push(`Reduce critical alert frequency through proactive monitoring (${incidents.length} incidents in period)`);
    }
    if (rolling30 < rolling60) {
      recommendations.push('Recent performance trend is declining - investigate causes');
    }
    if (daysDiff < 30) {
      recommendations.push('Consider a longer reporting period (minimum 30 days) for more reliable trends');
    }

    const currentQuarter = Math.floor((endDate.getMonth() + 3) / 3);
    const quarterlyReport: QuarterlyReport = {
      period: {
        start_date: startDate.toISOString(),
        end_date: endDate.toISOString(),
        quarter: currentQuarter,
        year: endDate.getFullYear()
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
      incidents: incidents,
      recommendations
    };

    console.log('[QUARTERLY] Report generated:', {
      quarter: currentQuarter,
      year: endDate.getFullYear(),
      avg_score: avgScore,
      status: complianceStatus,
      period_days: daysDiff,
      custom_dates: !!(validated.custom_start_date || validated.custom_end_date)
    });

    // Archive to storage with timestamp for custom reports
    const isCustomReport = !!(validated.custom_start_date || validated.custom_end_date);
    const fileName = isCustomReport
      ? `HDS_CUSTOM_${startDate.toISOString().split('T')[0]}_to_${endDate.toISOString().split('T')[0]}.json`
      : `HDS_QUARTERLY_Q${currentQuarter}_${endDate.getFullYear()}.json`;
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
      doc_id: 'QUARTERLY_REPORT',
      payload_json: {
        quarter: currentQuarter,
        year: endDate.getFullYear(),
        avg_score: avgScore,
        compliance_status: complianceStatus,
        file_path: `quarterly/${fileName}`,
        custom_report: isCustomReport,
        period_days: daysDiff,
        incidents_included: validated.include_incidents,
        incidents_count: incidents.length
      }
    });

    return new Response(JSON.stringify(quarterlyReport), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });

  } catch (error: any) {
    console.error('[QUARTERLY] Error:', error);
    
    // Handle Zod validation errors with detailed messages
    if (error.name === 'ZodError') {
      return new Response(JSON.stringify({
        error: 'Invalid request parameters',
        details: error.errors.map((e: any) => ({
          field: e.path.join('.'),
          message: e.message
        }))
      }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }
    
    return new Response(JSON.stringify({
      error: error.message
    }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
});
