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
 * Structured JSON logging
 */
function logStructured(
  level: 'INFO' | 'WARN' | 'ERROR',
  stage: string,
  data: {
    correlation_id: string;
    intake_id: string;
    ocr_job_id?: string | null;
    parsing_result_id?: string | null;
    urgency_level?: string;
    duration_ms?: number;
    status?: string;
    error?: string;
    [key: string]: any;
  }
) {
  const logEntry = {
    timestamp: new Date().toISOString(),
    level,
    stage,
    service: 'preanalytics-orchestrator',
    ...data
  };
  console.log(JSON.stringify(logEntry));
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
  
  logStructured('INFO', 'request_start', {
    correlation_id: correlationId,
    intake_id: 'unknown',
    method: req.method
  });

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

    logStructured('INFO', 'intake_validation_start', {
      correlation_id: correlationId,
      intake_id
    });

    // Verify intake exists
    const { data: intake, error: intakeError } = await supabase
      .from('document_intake')
      .select('id, intake_id')
      .eq('intake_id', intake_id)
      .single();

    if (intakeError || !intake) {
      logStructured('ERROR', 'intake_not_found', {
        correlation_id: correlationId,
        intake_id,
        error: intakeError?.message || 'Not found'
      });
      
      return new Response(
        JSON.stringify({
          error: 'intake_not_found',
          message: 'Document intake not found',
          correlation_id: correlationId
        }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    logStructured('INFO', 'intake_validated', {
      correlation_id: correlationId,
      intake_id,
      intake_db_id: intake.id
    });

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
    logStructured('INFO', 'ocr_step_start', {
      correlation_id: correlationId,
      intake_id,
      step: 'ocr',
      timeout_ms: STEP_TIMEOUTS.OCR
    });
    
    const { data: existingOcrJob, error: ocrCheckError } = await supabase
      .from('ocr_jobs')
      .select('id, raw_response')
      .eq('intake_id', intake.id)
      .eq('status', 'COMPLETED')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (ocrCheckError) {
      logStructured('WARN', 'ocr_check_error', {
        correlation_id: correlationId,
        intake_id,
        error: ocrCheckError.message
      });
    }

    const hasValidOcrJob = existingOcrJob && 
                          existingOcrJob.raw_response && 
                          Object.keys(existingOcrJob.raw_response).length > 0;

    if (hasValidOcrJob) {
      ocrJobId = existingOcrJob.id;
      ocrCompleted = true;
      
      logStructured('INFO', 'ocr_step_complete', {
        correlation_id: correlationId,
        intake_id,
        ocr_job_id: ocrJobId,
        status: 'existing',
        duration_ms: 0
      });
    } else {
      // Call ocr-processor with timeout
      const startTime = Date.now();
      
      logStructured('INFO', 'ocr_invocation_start', {
        correlation_id: correlationId,
        intake_id,
        timeout_ms: STEP_TIMEOUTS.OCR
      });
      
      const ocrPromise = supabase.functions.invoke('ocr-processor', {
        body: { intake_id, correlation_id: correlationId }
      });
      
      const result = await withTimeout(ocrPromise, STEP_TIMEOUTS.OCR, 'OCR');
      stepDurations.ocr_ms = Date.now() - startTime;

      if (result.timedOut) {
        logStructured('ERROR', 'ocr_timeout', {
          correlation_id: correlationId,
          intake_id,
          timeout_ms: STEP_TIMEOUTS.OCR,
          duration_ms: stepDurations.ocr_ms
        });
        errors.push(`OCR: Timeout after ${STEP_TIMEOUTS.OCR}ms`);
      } else if (result.error) {
        logStructured('ERROR', 'ocr_error', {
          correlation_id: correlationId,
          intake_id,
          error: result.error,
          duration_ms: stepDurations.ocr_ms
        });
        errors.push(`OCR: ${result.error}`);
      } else if (result.data) {
        const { data: ocrData, error: ocrError } = result.data;
        if (ocrError) {
          logStructured('ERROR', 'ocr_processor_error', {
            correlation_id: correlationId,
            intake_id,
            error: ocrError.message || 'Unknown error',
            duration_ms: stepDurations.ocr_ms
          });
          errors.push(`OCR: ${ocrError.message || 'Unknown error'}`);
        } else if (ocrData) {
          ocrJobId = ocrData.ocr_job_id || ocrData.job_id || null;
          ocrCompleted = true;
          
          logStructured('INFO', 'ocr_step_complete', {
            correlation_id: correlationId,
            intake_id,
            ocr_job_id: ocrJobId,
            status: 'new',
            duration_ms: stepDurations.ocr_ms
          });
        }
      }
    }

    // Step 2: Call parse-lab-report-simple with timeout
    const parseStartTime = Date.now();
    
    logStructured('INFO', 'parsing_step_start', {
      correlation_id: correlationId,
      intake_id,
      ocr_job_id: ocrJobId,
      step: 'parsing',
      timeout_ms: STEP_TIMEOUTS.PARSING
    });
    
    const parsePromise = supabase.functions.invoke('parse-lab-report-simple', {
      body: { intake_id, correlation_id: correlationId }
    });
    
    const parseResult = await withTimeout(parsePromise, STEP_TIMEOUTS.PARSING, 'Parsing');
    stepDurations.parsing_ms = Date.now() - parseStartTime;

    if (parseResult.timedOut) {
      logStructured('ERROR', 'parsing_timeout', {
        correlation_id: correlationId,
        intake_id,
        ocr_job_id: ocrJobId,
        timeout_ms: STEP_TIMEOUTS.PARSING,
        duration_ms: stepDurations.parsing_ms
      });
      errors.push(`Parser: Timeout after ${STEP_TIMEOUTS.PARSING}ms`);
    } else if (parseResult.error) {
      logStructured('ERROR', 'parsing_error', {
        correlation_id: correlationId,
        intake_id,
        ocr_job_id: ocrJobId,
        error: parseResult.error,
        duration_ms: stepDurations.parsing_ms
      });
      errors.push(`Parser: ${parseResult.error}`);
    } else if (parseResult.data) {
      const { data: parseData, error: parseError } = parseResult.data;
      if (parseError) {
        logStructured('ERROR', 'parser_processor_error', {
          correlation_id: correlationId,
          intake_id,
          ocr_job_id: ocrJobId,
          error: parseError.message || 'Unknown error',
          duration_ms: stepDurations.parsing_ms
        });
        errors.push(`Parser: ${parseError.message || 'Unknown error'}`);
      } else if (parseData) {
        parsingResultId = parseData.parsing_result_id || parseData.id || null;
        parsingCompleted = true;
        
        logStructured('INFO', 'parsing_step_complete', {
          correlation_id: correlationId,
          intake_id,
          ocr_job_id: ocrJobId,
          parsing_result_id: parsingResultId,
          duration_ms: stepDurations.parsing_ms
        });
      }
    }

    // Step 3: Call preanalytics-engine-simple (only if parsing succeeded)
    if (parsingResultId) {
      const preanalyticsStartTime = Date.now();
      
      logStructured('INFO', 'preanalytics_step_start', {
        correlation_id: correlationId,
        intake_id,
        ocr_job_id: ocrJobId,
        parsing_result_id: parsingResultId,
        step: 'preanalytics',
        timeout_ms: STEP_TIMEOUTS.PREANALYTICS
      });
      
      const preanalyticsPromise = supabase.functions.invoke('preanalytics-engine-simple', {
        body: { parsing_result_id: parsingResultId, correlation_id: correlationId }
      });
      
      const preanalyticsResult = await withTimeout(preanalyticsPromise, STEP_TIMEOUTS.PREANALYTICS, 'Preanalytics');
      stepDurations.preanalytics_ms = Date.now() - preanalyticsStartTime;

      if (preanalyticsResult.timedOut) {
        logStructured('ERROR', 'preanalytics_timeout', {
          correlation_id: correlationId,
          intake_id,
          ocr_job_id: ocrJobId,
          parsing_result_id: parsingResultId,
          timeout_ms: STEP_TIMEOUTS.PREANALYTICS,
          duration_ms: stepDurations.preanalytics_ms
        });
        errors.push(`Preanalytics Instructions: Timeout after ${STEP_TIMEOUTS.PREANALYTICS}ms`);
      } else if (preanalyticsResult.error) {
        logStructured('ERROR', 'preanalytics_error', {
          correlation_id: correlationId,
          intake_id,
          ocr_job_id: ocrJobId,
          parsing_result_id: parsingResultId,
          error: preanalyticsResult.error,
          duration_ms: stepDurations.preanalytics_ms
        });
        errors.push(`Preanalytics Instructions: ${preanalyticsResult.error}`);
      } else if (preanalyticsResult.data) {
        const { data: instructionsData, error: instructionsError } = preanalyticsResult.data;
        if (instructionsError) {
          logStructured('ERROR', 'preanalytics_processor_error', {
            correlation_id: correlationId,
            intake_id,
            ocr_job_id: ocrJobId,
            parsing_result_id: parsingResultId,
            error: instructionsError.message || 'Unknown error',
            duration_ms: stepDurations.preanalytics_ms
          });
          errors.push(`Preanalytics Instructions: ${instructionsError.message || 'Unknown error'}`);
        } else if (instructionsData) {
          preanalyticsInstructions = instructionsData;
          preanalyticsCompleted = true;
          
          logStructured('INFO', 'preanalytics_step_complete', {
            correlation_id: correlationId,
            intake_id,
            ocr_job_id: ocrJobId,
            parsing_result_id: parsingResultId,
            instructions_count: Array.isArray(instructionsData) ? instructionsData.length : 0,
            duration_ms: stepDurations.preanalytics_ms
          });
        }
      }
    } else {
      logStructured('WARN', 'preanalytics_skipped', {
        correlation_id: correlationId,
        intake_id,
        ocr_job_id: ocrJobId,
        reason: 'no_parsing_result_id'
      });
      errors.push('Preanalytics Instructions: Skipped (no parsing result)');
    }

    // Step 4: Call preanalytics-urgency-engine with timeout
    const urgencyStartTime = Date.now();
    
    logStructured('INFO', 'urgency_step_start', {
      correlation_id: correlationId,
      intake_id,
      ocr_job_id: ocrJobId,
      parsing_result_id: parsingResultId,
      step: 'urgency',
      timeout_ms: STEP_TIMEOUTS.URGENCY
    });
    
    const urgencyPromise = supabase.functions.invoke('preanalytics-urgency-engine', {
      body: { intake_id, correlation_id: correlationId }
    });
    
    const urgencyResult = await withTimeout(urgencyPromise, STEP_TIMEOUTS.URGENCY, 'Urgency');
    stepDurations.urgency_ms = Date.now() - urgencyStartTime;

    if (urgencyResult.timedOut) {
      logStructured('ERROR', 'urgency_timeout', {
        correlation_id: correlationId,
        intake_id,
        ocr_job_id: ocrJobId,
        parsing_result_id: parsingResultId,
        timeout_ms: STEP_TIMEOUTS.URGENCY,
        duration_ms: stepDurations.urgency_ms
      });
      errors.push(`Urgency: Timeout after ${STEP_TIMEOUTS.URGENCY}ms`);
    } else if (urgencyResult.error) {
      logStructured('ERROR', 'urgency_error', {
        correlation_id: correlationId,
        intake_id,
        ocr_job_id: ocrJobId,
        parsing_result_id: parsingResultId,
        error: urgencyResult.error,
        duration_ms: stepDurations.urgency_ms
      });
      errors.push(`Urgency: ${urgencyResult.error}`);
    } else if (urgencyResult.data) {
      const { data: urgencyData, error: urgencyError } = urgencyResult.data;
      if (urgencyError) {
        logStructured('ERROR', 'urgency_processor_error', {
          correlation_id: correlationId,
          intake_id,
          ocr_job_id: ocrJobId,
          parsing_result_id: parsingResultId,
          error: urgencyError.message || 'Unknown error',
          duration_ms: stepDurations.urgency_ms
        });
        errors.push(`Urgency: ${urgencyError.message || 'Unknown error'}`);
      } else if (urgencyData) {
        preanalyticsUrgency = {
          urgency_level: urgencyData.urgency_level || 'U0',
          keywords: urgencyData.keywords || [],
          urgent_tests: urgencyData.urgent_tests || []
        };
        urgencyCompleted = true;
        
        logStructured('INFO', 'urgency_step_complete', {
          correlation_id: correlationId,
          intake_id,
          ocr_job_id: ocrJobId,
          parsing_result_id: parsingResultId,
          urgency_level: preanalyticsUrgency.urgency_level,
          keywords_count: preanalyticsUrgency.keywords.length,
          urgent_tests_count: preanalyticsUrgency.urgent_tests.length,
          duration_ms: stepDurations.urgency_ms
        });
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
    
    // Final summary log
    logStructured('INFO', 'orchestration_complete', {
      correlation_id: correlationId,
      intake_id,
      ocr_job_id: ocrJobId,
      parsing_result_id: parsingResultId,
      urgency_level: preanalyticsUrgency?.urgency_level,
      status,
      status_code: statusCode,
      errors_count: errors.length,
      total_duration_ms: (stepDurations.ocr_ms || 0) + (stepDurations.parsing_ms || 0) + (stepDurations.preanalytics_ms || 0) + (stepDurations.urgency_ms || 0),
      step_durations: stepDurations,
      steps_completed: {
        ocr: ocrCompleted,
        parsing: parsingCompleted,
        preanalytics: preanalyticsCompleted,
        urgency: urgencyCompleted
      }
    });

    return new Response(
      JSON.stringify(response),
      { 
        status: statusCode, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    );

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'An unexpected error occurred';
    
    logStructured('ERROR', 'orchestration_error', {
      correlation_id: correlationId,
      intake_id: 'unknown',
      error: errorMessage
    });
    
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
