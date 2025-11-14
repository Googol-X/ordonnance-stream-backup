import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.3';
import { sanitizePII } from "../_shared/secure-logger.ts";
import { corsHeaders } from "../_shared/cors.ts";

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );

    console.log('[SANITIZE-RETROACTIVE] Starting retroactive sanitization of audit_logs...');

    // 1. Fetch all unsanitized logs
    const { data: unsanitizedLogs, error: fetchError } = await supabase
      .from('audit_logs')
      .select('id, details_json, metadata_json, event, actor_user_id')
      .or('_sanitized.is.null,_sanitized.eq.false')
      .order('created_at_utc', { ascending: false })
      .limit(1000);

    if (fetchError) {
      console.error('[SANITIZE-RETROACTIVE] Error fetching logs:', fetchError);
      throw fetchError;
    }

    const totalToSanitize = unsanitizedLogs?.length || 0;
    console.log(`[SANITIZE-RETROACTIVE] Found ${totalToSanitize} logs to sanitize`);

    if (totalToSanitize === 0) {
      return new Response(JSON.stringify({
        success: true,
        message: 'No logs to sanitize',
        logs_sanitized: 0,
        total_redactions: 0,
        timestamp: new Date().toISOString()
      }), { 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      });
    }

    let sanitizedCount = 0;
    let totalRedactions = 0;
    let errorCount = 0;

    // 2. Sanitize each log and update
    for (const log of unsanitizedLogs || []) {
      try {
        // Sanitize details_json
        const detailsStr = JSON.stringify(log.details_json || {});
        const { text: sanitizedDetailsStr, redactions: r1 } = sanitizePII(detailsStr);
        
        // Sanitize metadata_json
        const metadataStr = JSON.stringify(log.metadata_json || {});
        const { text: sanitizedMetadataStr, redactions: r2 } = sanitizePII(metadataStr);
        
        const totalRed = r1 + r2;
        totalRedactions += totalRed;

        let sanitizedDetails;
        let sanitizedMetadata;
        
        try {
          sanitizedDetails = JSON.parse(sanitizedDetailsStr);
        } catch {
          sanitizedDetails = { sanitized_content: sanitizedDetailsStr };
        }
        
        try {
          sanitizedMetadata = JSON.parse(sanitizedMetadataStr);
        } catch {
          sanitizedMetadata = { sanitized_content: sanitizedMetadataStr };
        }

        // Add sanitization metadata
        sanitizedDetails._sanitized = true;
        sanitizedDetails._redactions = totalRed;
        sanitizedDetails._retroactive_sanitization = true;
        sanitizedDetails._sanitized_at = new Date().toISOString();

        // Update the log
        const { error: updateError } = await supabase
          .from('audit_logs')
          .update({
            details_json: sanitizedDetails,
            metadata_json: sanitizedMetadata
          })
          .eq('id', log.id);

        if (updateError) {
          console.error(`[SANITIZE-RETROACTIVE] Error updating log ${log.id}:`, updateError);
          errorCount++;
        } else {
          sanitizedCount++;
          if (sanitizedCount % 100 === 0) {
            console.log(`[SANITIZE-RETROACTIVE] Progress: ${sanitizedCount}/${totalToSanitize} sanitized`);
          }
        }
      } catch (error) {
        console.error(`[SANITIZE-RETROACTIVE] Error processing log ${log.id}:`, error);
        errorCount++;
      }
    }

    console.log(`[SANITIZE-RETROACTIVE] Completed: ${sanitizedCount} sanitized, ${errorCount} errors, ${totalRedactions} total redactions`);

    // 3. Insert completion audit log (will be auto-sanitized by trigger after deployment)
    const completionDetails = {
      logs_sanitized: sanitizedCount,
      total_redactions: totalRedactions,
      errors: errorCount,
      completion_timestamp: new Date().toISOString(),
      _sanitized: true,
      _redactions: 0
    };

    await supabase.from('audit_logs').insert({
      event: 'pii.retroactive_sanitization_completed',
      actor_user_id: null,
      success: true,
      details_json: completionDetails
    }).select().single();

    return new Response(JSON.stringify({
      success: true,
      message: 'Retroactive sanitization completed',
      logs_sanitized: sanitizedCount,
      total_redactions: totalRedactions,
      errors: errorCount,
      timestamp: new Date().toISOString()
    }), { 
      headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
    });

  } catch (error) {
    console.error('[SANITIZE-RETROACTIVE] Fatal error:', error);
    
    const errorMessage = error instanceof Error ? error.message : String(error);
    
    return new Response(JSON.stringify({
      success: false,
      error: errorMessage,
      timestamp: new Date().toISOString()
    }), { 
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
    });
  }
});
