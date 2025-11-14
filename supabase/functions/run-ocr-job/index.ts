import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.80.0";
import { z } from "https://deno.land/x/zod@v3.22.4/mod.ts";
import { getOCRConfig, MOCK_OCR_RESPONSE, isValidProvider, type OCRProvider } from "./ocr-config.ts";
import { processWithGCVision } from "./gcvision.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-api-key',
};

// Request validation schema
const RequestSchema = z.object({
  intake_id: z.string().uuid().optional(),
  file_url: z.string().url().optional(),
  provider: z.enum(['MOCK', 'GCVISION']).optional(),
}).refine(
  data => data.intake_id || data.file_url,
  { message: "Either intake_id or file_url must be provided" }
);

/**
 * Generate unique job ID
 */
function generateJobId(provider: OCRProvider): string {
  const timestamp = Date.now();
  const random = Math.random().toString(36).substring(2, 8);
  return `OCR-${provider}-${timestamp}-${random}`;
}

/**
 * Process with MOCK OCR
 */
async function processWithMock(): Promise<{
  text: string;
  confidence: number;
  page_count: number;
  raw_response: any;
}> {
  console.log('[mock-ocr] Using mock OCR response');
  
  // Simulate processing delay
  await new Promise(resolve => setTimeout(resolve, 500));

  return {
    text: MOCK_OCR_RESPONSE.text,
    confidence: MOCK_OCR_RESPONSE.confidence,
    page_count: MOCK_OCR_RESPONSE.page_count,
    raw_response: {
      provider: 'MOCK',
      language: MOCK_OCR_RESPONSE.language,
      timestamp: new Date().toISOString(),
    },
  };
}

/**
 * Run OCR job
 */
async function runOCRJob(
  supabase: any,
  intakeId: string | undefined,
  fileUrl: string,
  provider: OCRProvider
): Promise<{
  job_id: string;
  text: string;
  confidence: number;
  page_count: number;
}> {
  const jobId = generateJobId(provider);
  const startTime = Date.now();

  console.log('[run-ocr-job] Starting OCR:', { jobId, provider, intakeId, fileUrl });

  // Insert initial job record
  const { error: insertError } = await supabase
    .from('ocr_jobs')
    .insert({
      job_id: jobId,
      intake_id: intakeId,
      provider: provider.toLowerCase(),
      status: 'PROCESSING',
      started_at: new Date().toISOString(),
      retry_count: 0,
    });

  if (insertError) {
    console.error('[run-ocr-job] Failed to insert job:', insertError);
    throw new Error(`Failed to create OCR job: ${insertError.message}`);
  }

  try {
    // Process based on provider
    let result;
    
    if (provider === 'MOCK') {
      result = await processWithMock();
    } else if (provider === 'GCVISION') {
      result = await processWithGCVision(fileUrl);
    } else {
      throw new Error(`Unsupported provider: ${provider}`);
    }

    const duration = Date.now() - startTime;

    // Update job with results
    const { error: updateError } = await supabase
      .from('ocr_jobs')
      .update({
        status: 'COMPLETED',
        completed_at: new Date().toISOString(),
        duration_ms: duration,
        page_count: result.page_count,
        confidence_score: result.confidence,
        raw_response: result.raw_response,
      })
      .eq('job_id', jobId);

    if (updateError) {
      console.error('[run-ocr-job] Failed to update job:', updateError);
      throw new Error(`Failed to update OCR job: ${updateError.message}`);
    }

    console.log('[run-ocr-job] OCR completed:', {
      jobId,
      duration,
      confidence: result.confidence,
      textLength: result.text.length,
    });

    return {
      job_id: jobId,
      text: result.text,
      confidence: result.confidence,
      page_count: result.page_count,
    };

  } catch (error) {
    const duration = Date.now() - startTime;
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';

    console.error('[run-ocr-job] OCR failed:', error);

    // Update job with failure
    await supabase
      .from('ocr_jobs')
      .update({
        status: 'FAILED',
        completed_at: new Date().toISOString(),
        duration_ms: duration,
        error_message: errorMessage,
      })
      .eq('job_id', jobId);

    throw error;
  }
}

/**
 * Get file URL from intake
 */
async function getFileUrlFromIntake(
  supabase: any,
  intakeId: string
): Promise<string> {
  const { data, error } = await supabase
    .from('document_intake')
    .select('storage_uri')
    .eq('intake_id', intakeId)
    .single();

  if (error || !data) {
    throw new Error(`Failed to find intake: ${intakeId}`);
  }

  return data.storage_uri;
}

serve(async (req) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    console.log('[run-ocr-job] Processing request');

    // Initialize Supabase client
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    // Parse and validate request
    const body = await req.json();
    const validated = RequestSchema.parse(body);

    // Get OCR config
    const config = getOCRConfig();
    const provider = validated.provider || config.provider;

    if (!isValidProvider(provider)) {
      throw new Error(`Invalid provider: ${provider}`);
    }

    // Get file URL
    let fileUrl: string;
    
    if (validated.file_url) {
      fileUrl = validated.file_url;
    } else if (validated.intake_id) {
      fileUrl = await getFileUrlFromIntake(supabase, validated.intake_id);
    } else {
      throw new Error('No file URL or intake_id provided');
    }

    // Run OCR job
    const result = await runOCRJob(
      supabase,
      validated.intake_id,
      fileUrl,
      provider
    );

    // Return results
    return new Response(
      JSON.stringify({
        success: true,
        job_id: result.job_id,
        provider,
        text: result.text,
        confidence: result.confidence,
        page_count: result.page_count,
        status: 'COMPLETED',
      }),
      {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );

  } catch (error) {
    console.error('[run-ocr-job] Error:', error);

    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    const isValidationError = error instanceof z.ZodError;

    return new Response(
      JSON.stringify({
        success: false,
        error: errorMessage,
        details: isValidationError ? error.errors : undefined,
      }),
      {
        status: isValidationError ? 400 : 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  }
});
