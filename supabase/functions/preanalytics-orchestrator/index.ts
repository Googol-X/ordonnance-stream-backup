import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface RequestBody {
  intake_id: string;
}

interface OrchestratorResponse {
  intake_id: string;
  ocr_job_id: string | null;
  parsing_result_id: string | null;
  preanalytics_instructions: any;
  preanalytics_urgency: {
    urgency_level: "U0" | "U1" | "U2";
    keywords: string[];
    urgent_tests: string[];
  } | null;
  status: "COMPLETED" | "PARTIAL" | "FAILED";
  errors?: string[];
}

serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

    if (!supabaseUrl || !supabaseKey) {
      throw new Error('Missing Supabase environment variables');
    }

    const supabase = createClient(supabaseUrl, supabaseKey);

    // Parse request body
    let body: RequestBody;
    try {
      body = await req.json();
    } catch (error) {
      return new Response(
        JSON.stringify({
          error: 'invalid_json',
          message: 'Request body must be valid JSON'
        }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const { intake_id } = body;

    // Validate input
    if (!intake_id) {
      return new Response(
        JSON.stringify({
          error: 'missing_parameters',
          message: 'Must provide intake_id'
        }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Verify intake exists
    const { data: intake, error: intakeError } = await supabase
      .from('document_intake')
      .select('id, intake_id')
      .eq('intake_id', intake_id)
      .single();

    if (intakeError || !intake) {
      return new Response(
        JSON.stringify({
          error: 'intake_not_found',
          message: 'Document intake not found'
        }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const errors: string[] = [];
    let ocrJobId: string | null = null;
    let parsingResultId: string | null = null;
    let preanalyticsInstructions: any = null;
    let preanalyticsUrgency: any = null;

    // Step 1: Check if OCR job already exists, otherwise call ocr-processor
    console.log(`[Orchestrator] Step 1: Checking for existing OCR job for intake_id=${intake_id}`);
    
    // Check for existing COMPLETED OCR job
    const { data: existingOcrJob, error: ocrCheckError } = await supabase
      .from('ocr_jobs')
      .select('id, raw_response')
      .eq('intake_id', intake.id)
      .eq('status', 'COMPLETED')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (ocrCheckError) {
      console.error('[Orchestrator] Error checking existing OCR job:', ocrCheckError);
    }

    // Validate existing OCR job has content
    const hasValidOcrJob = existingOcrJob && 
                          existingOcrJob.raw_response && 
                          Object.keys(existingOcrJob.raw_response).length > 0;

    if (hasValidOcrJob) {
      // Use existing OCR job
      ocrJobId = existingOcrJob.id;
      console.log(`[Orchestrator] Existing OCR job found, skipping OCR step: job_id=${ocrJobId}`);
    } else {
      // Call ocr-processor
      if (existingOcrJob && !hasValidOcrJob) {
        console.log('[Orchestrator] Existing OCR job incomplete, running OCR step');
      } else {
        console.log(`[Orchestrator] No existing OCR job found, calling ocr-processor for intake_id=${intake_id}`);
      }
      
      try {
        const { data: ocrData, error: ocrError } = await supabase.functions.invoke('ocr-processor', {
          body: { intake_id }
        });

        if (ocrError) {
          console.error('[Orchestrator] OCR processor error:', ocrError);
          errors.push(`OCR: ${ocrError.message || 'Unknown error'}`);
        } else if (ocrData) {
          ocrJobId = ocrData.ocr_job_id || ocrData.job_id || null;
          console.log(`[Orchestrator] OCR completed: job_id=${ocrJobId}`);
        }
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : 'OCR invocation failed';
        console.error('[Orchestrator] OCR exception:', errorMessage);
        errors.push(`OCR: ${errorMessage}`);
      }
    }

    // Step 2: Call parse-lab-report-simple
    console.log(`[Orchestrator] Step 2: Calling parse-lab-report-simple for intake_id=${intake_id}`);
    try {
      const { data: parseData, error: parseError } = await supabase.functions.invoke('parse-lab-report-simple', {
        body: { intake_id }
      });

      if (parseError) {
        console.error('[Orchestrator] Parser error:', parseError);
        errors.push(`Parser: ${parseError.message || 'Unknown error'}`);
      } else if (parseData) {
        parsingResultId = parseData.parsing_result_id || parseData.id || null;
        console.log(`[Orchestrator] Parsing completed: parsing_result_id=${parsingResultId}`);
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Parser invocation failed';
      console.error('[Orchestrator] Parser exception:', errorMessage);
      errors.push(`Parser: ${errorMessage}`);
    }

    // Step 3: Call preanalytics-engine-simple (only if parsing succeeded)
    if (parsingResultId) {
      console.log(`[Orchestrator] Step 3: Calling preanalytics-engine-simple for parsing_result_id=${parsingResultId}`);
      try {
        const { data: instructionsData, error: instructionsError } = await supabase.functions.invoke('preanalytics-engine-simple', {
          body: { parsing_result_id: parsingResultId }
        });

        if (instructionsError) {
          console.error('[Orchestrator] Preanalytics engine error:', instructionsError);
          errors.push(`Preanalytics Instructions: ${instructionsError.message || 'Unknown error'}`);
        } else if (instructionsData) {
          preanalyticsInstructions = instructionsData;
          console.log('[Orchestrator] Preanalytics instructions generated');
        }
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : 'Preanalytics engine invocation failed';
        console.error('[Orchestrator] Preanalytics engine exception:', errorMessage);
        errors.push(`Preanalytics Instructions: ${errorMessage}`);
      }
    } else {
      console.warn('[Orchestrator] Skipping preanalytics-engine-simple: no parsing_result_id');
      errors.push('Preanalytics Instructions: Skipped (no parsing result)');
    }

    // Step 4: Call preanalytics-urgency-engine
    console.log(`[Orchestrator] Step 4: Calling preanalytics-urgency-engine for intake_id=${intake_id}`);
    try {
      const { data: urgencyData, error: urgencyError } = await supabase.functions.invoke('preanalytics-urgency-engine', {
        body: { intake_id }
      });

      if (urgencyError) {
        console.error('[Orchestrator] Urgency engine error:', urgencyError);
        errors.push(`Urgency: ${urgencyError.message || 'Unknown error'}`);
      } else if (urgencyData) {
        preanalyticsUrgency = {
          urgency_level: urgencyData.urgency_level || 'U0',
          keywords: urgencyData.keywords || [],
          urgent_tests: urgencyData.urgent_tests || []
        };
        console.log(`[Orchestrator] Urgency evaluated: ${preanalyticsUrgency.urgency_level}`);
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Urgency engine invocation failed';
      console.error('[Orchestrator] Urgency engine exception:', errorMessage);
      errors.push(`Urgency: ${errorMessage}`);
    }

    // Build unified response
    const status: "COMPLETED" | "PARTIAL" | "FAILED" = 
      errors.length === 0 ? "COMPLETED" :
      (ocrJobId || parsingResultId || preanalyticsInstructions || preanalyticsUrgency) ? "PARTIAL" :
      "FAILED";

    const response: OrchestratorResponse = {
      intake_id,
      ocr_job_id: ocrJobId,
      parsing_result_id: parsingResultId,
      preanalytics_instructions: preanalyticsInstructions,
      preanalytics_urgency: preanalyticsUrgency,
      status,
      ...(errors.length > 0 && { errors })
    };

    const statusCode = status === "FAILED" ? 500 : 200;

    return new Response(
      JSON.stringify(response),
      { 
        status: statusCode, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    );

  } catch (error) {
    console.error('[Orchestrator] Internal error:', error);
    const errorMessage = error instanceof Error ? error.message : 'An unexpected error occurred';
    return new Response(
      JSON.stringify({
        error: 'internal_error',
        message: errorMessage
      }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
