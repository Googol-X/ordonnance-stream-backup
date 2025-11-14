import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.80.0";
import { z } from "https://deno.land/x/zod@v3.22.4/mod.ts";
import { getParserConfig } from './parser-config.ts';
import { loadTestDictionary, matchTests } from './test-matcher.ts';
import { extractTestLines, cleanTestLine } from './line-extractor.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-api-key',
};

// Request validation schema
const RequestSchema = z.object({
  intake_id: z.string().uuid().optional(),
  ocr_job_id: z.string().optional(),
  ocr_text: z.string().optional(),
}).refine(
  data => data.intake_id || data.ocr_job_id || data.ocr_text,
  { message: "Either intake_id, ocr_job_id, or ocr_text must be provided" }
);

/**
 * Get OCR text from job
 */
async function getOCRTextFromJob(
  supabase: any,
  jobId: string
): Promise<string> {
  const { data, error } = await supabase
    .from('ocr_jobs')
    .select('raw_response')
    .eq('job_id', jobId)
    .single();

  if (error || !data) {
    throw new Error(`Failed to find OCR job: ${jobId}`);
  }

  // Extract text from raw_response
  // Format depends on provider (MOCK has direct text, GCVISION needs extraction)
  if (data.raw_response?.text) {
    return data.raw_response.text;
  }

  // For GCVISION format
  if (data.raw_response?.responses?.[0]?.fullTextAnnotation?.text) {
    return data.raw_response.responses[0].fullTextAnnotation.text;
  }

  throw new Error('No text found in OCR response');
}

/**
 * Get OCR text from intake
 */
async function getOCRTextFromIntake(
  supabase: any,
  intakeId: string
): Promise<{ text: string; ocrJobId: string | null }> {
  // Find the most recent completed OCR job for this intake
  const { data, error } = await supabase
    .from('ocr_jobs')
    .select('job_id, raw_response')
    .eq('intake_id', intakeId)
    .eq('status', 'COMPLETED')
    .order('completed_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error || !data) {
    throw new Error(`No completed OCR job found for intake: ${intakeId}`);
  }

  const text = await getOCRTextFromJob(supabase, data.job_id);
  return { text, ocrJobId: data.job_id };
}

/**
 * Parse lab report
 */
async function parseLabReport(
  supabase: any,
  ocrText: string,
  intakeId: string | undefined,
  ocrJobId: string | undefined
): Promise<{
  tests_extracted: any[];
  test_count: number;
  low_confidence_count: number;
  stats: any;
}> {
  const config = getParserConfig();

  console.log('[parse-lab-report] Starting parsing:', {
    text_length: ocrText.length,
    intake_id: intakeId,
    ocr_job_id: ocrJobId,
  });

  // Load test dictionary
  const dictionary = await loadTestDictionary(supabase);
  console.log('[parse-lab-report] Loaded dictionary:', dictionary.length, 'tests');

  // Extract test lines from OCR text
  const extractedLines = extractTestLines(ocrText);
  console.log('[parse-lab-report] Extracted lines:', extractedLines.length);

  // Clean and prepare test labels
  const potentialTests = extractedLines
    .filter(line => line.is_potential_test || line.confidence > 0.6)
    .map(line => cleanTestLine(line.line))
    .filter(line => line.length > 2);

  console.log('[parse-lab-report] Potential tests:', potentialTests.length);

  // Match against dictionary
  const { matched, unmatched } = matchTests(
    potentialTests,
    dictionary,
    config.enable_fuzzy_matching
  );

  console.log('[parse-lab-report] Matched:', matched.length, 'Unmatched:', unmatched.length);

  // Limit to max tests
  const finalTests = matched.slice(0, config.max_tests_per_document);

  // Calculate stats
  const lowConfidenceCount = finalTests.filter(
    t => t.confidence < config.min_confidence_threshold
  ).length;

  const stats = {
    total_lines_extracted: extractedLines.length,
    potential_tests_found: potentialTests.length,
    matched_tests: matched.length,
    unmatched_tests: unmatched.length,
    low_confidence_count: lowConfidenceCount,
    match_types: {
      exact: matched.filter(t => t.match_type === 'exact').length,
      synonym: matched.filter(t => t.match_type === 'synonym').length,
      fuzzy: matched.filter(t => t.match_type === 'fuzzy').length,
    },
    avg_confidence: matched.length > 0
      ? matched.reduce((sum, t) => sum + t.confidence, 0) / matched.length
      : 0,
  };

  return {
    tests_extracted: finalTests.map(t => ({
      test_key: t.test_key,
      canonical_name: t.canonical_name,
      raw_label: t.raw_label,
      confidence: t.confidence,
      match_type: t.match_type,
      panel_id: t.panel_id,
    })),
    test_count: finalTests.length,
    low_confidence_count: lowConfidenceCount,
    stats,
  };
}

/**
 * Store parsing results
 */
async function storeParsingResults(
  supabase: any,
  intakeId: string | undefined,
  ocrJobId: string | undefined,
  results: any
): Promise<string> {
  const { data, error } = await supabase
    .from('parsing_results')
    .insert({
      intake_id: intakeId,
      ocr_job_id: ocrJobId,
      status: 'COMPLETED',
      tests_extracted: results.tests_extracted,
      test_count: results.test_count,
      low_confidence_count: results.low_confidence_count,
      stats: results.stats,
      parsed_at: new Date().toISOString(),
    })
    .select('id')
    .single();

  if (error) {
    console.error('[parse-lab-report] Failed to store results:', error);
    throw new Error(`Failed to store parsing results: ${error.message}`);
  }

  return data.id;
}

serve(async (req) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    console.log('[parse-lab-report] Processing request');

    // Initialize Supabase client
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    // Parse and validate request
    const body = await req.json();
    const validated = RequestSchema.parse(body);

    // Get OCR text
    let ocrText: string;
    let ocrJobId: string | undefined = validated.ocr_job_id;
    let intakeId: string | undefined = validated.intake_id;

    if (validated.ocr_text) {
      ocrText = validated.ocr_text;
    } else if (validated.ocr_job_id) {
      ocrText = await getOCRTextFromJob(supabase, validated.ocr_job_id);
    } else if (validated.intake_id) {
      const result = await getOCRTextFromIntake(supabase, validated.intake_id);
      ocrText = result.text;
      ocrJobId = result.ocrJobId || undefined;
    } else {
      throw new Error('No OCR text source provided');
    }

    // Parse lab report
    const results = await parseLabReport(
      supabase,
      ocrText,
      intakeId,
      ocrJobId
    );

    // Store results
    const resultId = await storeParsingResults(
      supabase,
      intakeId,
      ocrJobId,
      results
    );

    console.log('[parse-lab-report] Parsing completed:', resultId);

    // Return results
    return new Response(
      JSON.stringify({
        success: true,
        result_id: resultId,
        tests_extracted: results.tests_extracted,
        test_count: results.test_count,
        low_confidence_count: results.low_confidence_count,
        stats: results.stats,
        status: 'COMPLETED',
      }),
      {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );

  } catch (error) {
    console.error('[parse-lab-report] Error:', error);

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
