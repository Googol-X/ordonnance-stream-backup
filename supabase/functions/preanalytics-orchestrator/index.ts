import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// Timeout configuration per step (in milliseconds)
const STEP_TIMEOUTS = {
  OCR: 30000,        // 30s
  PARSING: 20000,    // 20s
  PREANALYTICS: 15000, // 15s
  URGENCY: 10000     // 10s
};

interface RequestBody {
  intake_id: string;
}

interface OrchestratorResponse {
  correlation_id: string;
  intake_id: string;
  ocr_job_id: string | null;
  parsing_result_id: string | null;
  preanalytics_instructions: any;
  preanalytics_urgency: {
    urgency_level: "U0" | "U1" | "U2";
    keywords: string[];
    urgent_tests: string[];
  } | null;
  status: "COMPLETED" | "PARTIAL_OCR_FAILED" | "PARTIAL_PARSING_FAILED" | "PARTIAL_PREANALYTICS_FAILED" | "PARTIAL_URGENCY_FAILED" | "FAILED";
  errors?: string[];
  step_durations?: {
    ocr_ms?: number;
    parsing_ms?: number;
    preanalytics_ms?: number;
    urgency_ms?: number;
  };
}

/**
 * Generate a correlation ID for tracking
 */
function generateCorrelationId(): string {
  return crypto.randomUUID();
}

/**
 * Wrapper to add timeout to async operations
 */
async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  stepName: string
): Promise<{ data: T | null; timedOut: boolean; error?: string }> {
  const timeoutPromise = new Promise<never>((_, reject) => {
    setTimeout(() => reject(new Error(`${stepName} timeout after ${timeoutMs}ms`)), timeoutMs);
  });

  try {
    const data = await Promise.race([promise, timeoutPromise]);
    return { data, timedOut: false };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    const isTimeout = errorMessage.includes('timeout');
    return { 
      data: null, 
      timedOut: isTimeout, 
      error: errorMessage 
    };
  }
}

serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  const correlationId = generateCorrelationId();
  console.log(`[Orchestrator] Started with correlation_id=${correlationId}`);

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
          message: 'Request body must be valid JSON',
          correlation_id: correlationId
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
          message: 'Must provide intake_id',
          correlation_id: correlationId
        }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    console.log(`[Orchestrator] ${correlationId} - Processing intake_id=${intake_id}`);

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
          message: 'Document intake not found',
          correlation_id: correlationId
        }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const errors: string[] = [];
    const stepDurations: { ocr_ms?: number; parsing_ms?: number; preanalytics_ms?: number; urgency_ms?: number } = {};
    let ocrJobId: string | null = null;
    let parsingResultId: string | null = null;
    let preanalyticsInstructions: any = null;
    let preanalyticsUrgency: any = null;
    
    // Track which steps completed
    let ocrCompleted = false;
    let parsingCompleted = false;
    let preanalyticsCompleted = false;
    let urgencyCompleted = false;

    // Step 1: Check if OCR job already exists, otherwise call ocr-processor
    console.log(`[Orchestrator] ${correlationId} - Step 1: Checking for existing OCR job`);
    
    const { data: existingOcrJob, error: ocrCheckError } = await supabase
      .from('ocr_jobs')
      .select('id, raw_response')
      .eq('intake_id', intake.id)
      .eq('status', 'COMPLETED')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (ocrCheckError) {
      console.error(`[Orchestrator] ${correlationId} - Error checking existing OCR job:`, ocrCheckError);
    }

    const hasValidOcrJob = existingOcrJob && 
                          existingOcrJob.raw_response && 
                          Object.keys(existingOcrJob.raw_response).length > 0;

    if (hasValidOcrJob) {
      ocrJobId = existingOcrJob.id;
      ocrCompleted = true;
      console.log(`[Orchestrator] ${correlationId} - Existing OCR job found: job_id=${ocrJobId}`);
    } else {
      // Call ocr-processor with timeout
      const startTime = Date.now();
      console.log(`[Orchestrator] ${correlationId} - Calling ocr-processor (timeout: ${STEP_TIMEOUTS.OCR}ms)`);
      
      const ocrPromise = supabase.functions.invoke('ocr-processor', {
        body: { intake_id, correlation_id: correlationId }
      });
      
      const result = await withTimeout(ocrPromise, STEP_TIMEOUTS.OCR, 'OCR');
      stepDurations.ocr_ms = Date.now() - startTime;

      if (result.timedOut) {
        console.error(`[Orchestrator] ${correlationId} - OCR timeout after ${STEP_TIMEOUTS.OCR}ms`);
        errors.push(`OCR: Timeout after ${STEP_TIMEOUTS.OCR}ms`);
      } else if (result.error) {
        console.error(`[Orchestrator] ${correlationId} - OCR error:`, result.error);
        errors.push(`OCR: ${result.error}`);
      } else if (result.data) {
        const { data: ocrData, error: ocrError } = result.data;
        if (ocrError) {
          console.error(`[Orchestrator] ${correlationId} - OCR processor error:`, ocrError);
          errors.push(`OCR: ${ocrError.message || 'Unknown error'}`);
        } else if (ocrData) {
          ocrJobId = ocrData.ocr_job_id || ocrData.job_id || null;
          ocrCompleted = true;
          console.log(`[Orchestrator] ${correlationId} - OCR completed: job_id=${ocrJobId} (${stepDurations.ocr_ms}ms)`);
        }
      }
    }

    // Step 2: Call parse-lab-report-simple with timeout
    const parseStartTime = Date.now();
    console.log(`[Orchestrator] ${correlationId} - Step 2: Calling parse-lab-report-simple (timeout: ${STEP_TIMEOUTS.PARSING}ms)`);
    
    const parsePromise = supabase.functions.invoke('parse-lab-report-simple', {
      body: { intake_id, correlation_id: correlationId }
    });
    
    const parseResult = await withTimeout(parsePromise, STEP_TIMEOUTS.PARSING, 'Parsing');
    stepDurations.parsing_ms = Date.now() - parseStartTime;

    if (parseResult.timedOut) {
      console.error(`[Orchestrator] ${correlationId} - Parsing timeout after ${STEP_TIMEOUTS.PARSING}ms`);
      errors.push(`Parser: Timeout after ${STEP_TIMEOUTS.PARSING}ms`);
    } else if (parseResult.error) {
      console.error(`[Orchestrator] ${correlationId} - Parser error:`, parseResult.error);
      errors.push(`Parser: ${parseResult.error}`);
    } else if (parseResult.data) {
      const { data: parseData, error: parseError } = parseResult.data;
      if (parseError) {
        console.error(`[Orchestrator] ${correlationId} - Parser error:`, parseError);
        errors.push(`Parser: ${parseError.message || 'Unknown error'}`);
      } else if (parseData) {
        parsingResultId = parseData.parsing_result_id || parseData.id || null;
        parsingCompleted = true;
        console.log(`[Orchestrator] ${correlationId} - Parsing completed: parsing_result_id=${parsingResultId} (${stepDurations.parsing_ms}ms)`);
      }
    }

    // Step 3: Call preanalytics-engine-simple (only if parsing succeeded)
    if (parsingResultId) {
      const preanalyticsStartTime = Date.now();
      console.log(`[Orchestrator] ${correlationId} - Step 3: Calling preanalytics-engine-simple (timeout: ${STEP_TIMEOUTS.PREANALYTICS}ms)`);
      
      const preanalyticsPromise = supabase.functions.invoke('preanalytics-engine-simple', {
        body: { parsing_result_id: parsingResultId, correlation_id: correlationId }
      });
      
      const preanalyticsResult = await withTimeout(preanalyticsPromise, STEP_TIMEOUTS.PREANALYTICS, 'Preanalytics');
      stepDurations.preanalytics_ms = Date.now() - preanalyticsStartTime;

      if (preanalyticsResult.timedOut) {
        console.error(`[Orchestrator] ${correlationId} - Preanalytics timeout after ${STEP_TIMEOUTS.PREANALYTICS}ms`);
        errors.push(`Preanalytics Instructions: Timeout after ${STEP_TIMEOUTS.PREANALYTICS}ms`);
      } else if (preanalyticsResult.error) {
        console.error(`[Orchestrator] ${correlationId} - Preanalytics error:`, preanalyticsResult.error);
        errors.push(`Preanalytics Instructions: ${preanalyticsResult.error}`);
      } else if (preanalyticsResult.data) {
        const { data: instructionsData, error: instructionsError } = preanalyticsResult.data;
        if (instructionsError) {
          console.error(`[Orchestrator] ${correlationId} - Preanalytics engine error:`, instructionsError);
          errors.push(`Preanalytics Instructions: ${instructionsError.message || 'Unknown error'}`);
        } else if (instructionsData) {
          preanalyticsInstructions = instructionsData;
          preanalyticsCompleted = true;
          console.log(`[Orchestrator] ${correlationId} - Preanalytics instructions generated (${stepDurations.preanalytics_ms}ms)`);
        }
      }
    } else {
      console.warn(`[Orchestrator] ${correlationId} - Skipping preanalytics-engine-simple: no parsing_result_id`);
      errors.push('Preanalytics Instructions: Skipped (no parsing result)');
    }

    // Step 4: Call preanalytics-urgency-engine with timeout
    const urgencyStartTime = Date.now();
    console.log(`[Orchestrator] ${correlationId} - Step 4: Calling preanalytics-urgency-engine (timeout: ${STEP_TIMEOUTS.URGENCY}ms)`);
    
    const urgencyPromise = supabase.functions.invoke('preanalytics-urgency-engine', {
      body: { intake_id, correlation_id: correlationId }
    });
    
    const urgencyResult = await withTimeout(urgencyPromise, STEP_TIMEOUTS.URGENCY, 'Urgency');
    stepDurations.urgency_ms = Date.now() - urgencyStartTime;

    if (urgencyResult.timedOut) {
      console.error(`[Orchestrator] ${correlationId} - Urgency timeout after ${STEP_TIMEOUTS.URGENCY}ms`);
      errors.push(`Urgency: Timeout after ${STEP_TIMEOUTS.URGENCY}ms`);
    } else if (urgencyResult.error) {
      console.error(`[Orchestrator] ${correlationId} - Urgency error:`, urgencyResult.error);
      errors.push(`Urgency: ${urgencyResult.error}`);
    } else if (urgencyResult.data) {
      const { data: urgencyData, error: urgencyError } = urgencyResult.data;
      if (urgencyError) {
        console.error(`[Orchestrator] ${correlationId} - Urgency engine error:`, urgencyError);
        errors.push(`Urgency: ${urgencyError.message || 'Unknown error'}`);
      } else if (urgencyData) {
        preanalyticsUrgency = {
          urgency_level: urgencyData.urgency_level || 'U0',
          keywords: urgencyData.keywords || [],
          urgent_tests: urgencyData.urgent_tests || []
        };
        urgencyCompleted = true;
        console.log(`[Orchestrator] ${correlationId} - Urgency evaluated: ${preanalyticsUrgency.urgency_level} (${stepDurations.urgency_ms}ms)`);
      }
    }

    // Determine precise status based on which steps completed/failed
    let status: OrchestratorResponse['status'];
    
    if (errors.length === 0) {
      status = "COMPLETED";
    } else {
      // Determine which critical step failed first
      if (!ocrCompleted && !parsingCompleted) {
        status = "FAILED";
      } else if (!parsingCompleted) {
        status = "PARTIAL_PARSING_FAILED";
      } else if (!preanalyticsCompleted && parsingResultId) {
        status = "PARTIAL_PREANALYTICS_FAILED";
      } else if (!urgencyCompleted) {
        status = "PARTIAL_URGENCY_FAILED";
      } else if (!ocrCompleted) {
        status = "PARTIAL_OCR_FAILED";
      } else {
        status = "FAILED";
      }
    }

    const response: OrchestratorResponse = {
      correlation_id: correlationId,
      intake_id,
      ocr_job_id: ocrJobId,
      parsing_result_id: parsingResultId,
      preanalytics_instructions: preanalyticsInstructions,
      preanalytics_urgency: preanalyticsUrgency,
      status,
      step_durations: stepDurations,
      ...(errors.length > 0 && { errors })
    };

    const statusCode = status === "FAILED" ? 500 : 200;
    
    console.log(`[Orchestrator] ${correlationId} - Completed with status=${status} (${statusCode})`);

    return new Response(
      JSON.stringify(response),
      { 
        status: statusCode, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    );

  } catch (error) {
    console.error(`[Orchestrator] ${correlationId} - Internal error:`, error);
    const errorMessage = error instanceof Error ? error.message : 'An unexpected error occurred';
    return new Response(
      JSON.stringify({
        error: 'internal_error',
        message: errorMessage,
        correlation_id: correlationId
      }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
