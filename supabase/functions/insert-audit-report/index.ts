import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.80.0";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface AuditReportPayload {
  score: number;
  points_forts: string[];
  points_faibles: string[];
  metadata?: Record<string, unknown>;
}

serve(async (req) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  const startTime = Date.now();
  console.log('📊 Inserting audit report...');

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    // Get authorization header
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(
        JSON.stringify({ error: 'Missing authorization header' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Get user from JWT
    const { data: { user }, error: authError } = await supabase.auth.getUser(
      authHeader.replace('Bearer ', '')
    );

    if (authError || !user) {
      return new Response(
        JSON.stringify({ error: 'Unauthorized' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Parse request body
    const payload: AuditReportPayload = await req.json();

    if (!payload.score || payload.score < 0 || payload.score > 100) {
      return new Response(
        JSON.stringify({ error: 'Invalid score: must be between 0 and 100' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Insert audit report
    const { data: report, error: insertError } = await supabase
      .from('audit_reports')
      .insert({
        score: payload.score,
        points_forts: payload.points_forts || [],
        points_faibles: payload.points_faibles || [],
        reviewer_id: user.id,
        metadata_json: payload.metadata || {},
      })
      .select()
      .single();

    if (insertError) {
      console.error('❌ Error inserting audit report:', insertError);
      
      // Log failure to audit_logs
      await supabase.from('audit_logs').insert({
        event: 'audit_report_creation_failed',
        action: 'insert',
        function_name: 'insert-audit-report',
        actor_user_id: user.id,
        success: false,
        error_message: insertError.message,
        duration_ms: Date.now() - startTime,
        details_json: {
          score: payload.score,
          error: insertError.message,
          _sanitized: true,
          _redactions: 0,
        },
      });

      return new Response(
        JSON.stringify({ error: insertError.message }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const duration = Date.now() - startTime;
    console.log(`✅ Audit report inserted successfully in ${duration}ms`);

    // Log success to audit_logs
    await supabase.from('audit_logs').insert({
      event: 'audit_report_created',
      action: 'insert',
      function_name: 'insert-audit-report',
      actor_user_id: user.id,
      success: true,
      duration_ms: duration,
      details_json: {
        report_id: report.report_id,
        score: payload.score,
        points_forts_count: payload.points_forts?.length || 0,
        points_faibles_count: payload.points_faibles?.length || 0,
        _sanitized: true,
        _redactions: 0,
      },
      metadata_json: {
        timestamp: new Date().toISOString(),
      },
    });

    // Log to system_alerts for high/low scores
    if (payload.score >= 95) {
      await supabase.from('system_alerts').insert({
        alert_type: 'audit_high_score',
        severity: 'info',
        message: `Excellent HDS compliance score: ${payload.score}/100`,
        metadata_json: {
          report_id: report.report_id,
          score: payload.score,
        },
      });
    } else if (payload.score < 80) {
      await supabase.from('system_alerts').insert({
        alert_type: 'audit_low_score',
        severity: 'warning',
        message: `Low HDS compliance score: ${payload.score}/100. Review required.`,
        metadata_json: {
          report_id: report.report_id,
          score: payload.score,
          points_faibles: payload.points_faibles,
        },
      });
    }

    return new Response(
      JSON.stringify({
        success: true,
        report,
        duration_ms: duration,
      }),
      { 
        status: 200, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    );

  } catch (error) {
    console.error('💥 Unexpected error:', error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    
    return new Response(
      JSON.stringify({ 
        success: false, 
        error: errorMessage,
        duration_ms: Date.now() - startTime,
      }),
      { 
        status: 500, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    );
  }
});
