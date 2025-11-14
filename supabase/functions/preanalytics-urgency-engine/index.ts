import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// Prescriber urgency keywords (case-insensitive)
const PRESCRIBER_URGENCY_KEYWORDS = [
  "urgent",
  "urgence",
  "très urgent",
  "stat",
  "asap",
  "à faire aujourd'hui",
  "à faire dans la journée",
  "avant",
  "rapidement",
  "au plus vite"
];

// Technical urgency tests (U2) - normalized patterns
const TECHNICAL_URGENCY_TESTS_U2 = [
  // Troponines
  { patterns: ["troponine", "troponin", "trop", "tropo"], name: "Troponine" },
  // D-dimères
  { patterns: ["ddimere", "d dimere", "dimere", "ddimer", "d dimer"], name: "D-dimères" },
  // INR
  { patterns: ["inr", "temps de quick", "taux de prothrombine", "tp"], name: "INR" },
  // Lactate
  { patterns: ["lactate", "lactat", "acide lactique"], name: "Lactate" },
  // Gaz du sang
  { patterns: ["gaz du sang", "gazometrie", "gds", "ph sanguin", "arteriel"], name: "Gaz du sang" },
  // BHCG urgent
  { patterns: ["bhcg", "b hcg", "hcg", "beta hcg", "gonadotrophine"], name: "BHCG" },
];

/**
 * Normalize text: remove accents, lowercase, remove punctuation and hyphens
 */
function normalizeText(text: string): string {
  if (!text) return '';
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // Remove diacritics
    .replace(/[-_.,;:!()\[\]{}]/g, ' ') // Remove punctuation and hyphens
    .replace(/\s+/g, ' ') // Normalize whitespace
    .trim();
}

/**
 * Check if normalized test name matches any U2 urgency pattern
 */
function matchesU2Test(normalizedTestName: string): { matched: boolean; testName: string } {
  for (const urgentTest of TECHNICAL_URGENCY_TESTS_U2) {
    for (const pattern of urgentTest.patterns) {
      const normalizedPattern = normalizeText(pattern);
      
      // Direct match
      if (normalizedTestName.includes(normalizedPattern)) {
        return { matched: true, testName: urgentTest.name };
      }
      
      // Word-by-word match for multi-word patterns
      const patternWords = normalizedPattern.split(' ').filter(w => w.length > 2);
      if (patternWords.length > 1) {
        const allWordsPresent = patternWords.every(word => normalizedTestName.includes(word));
        if (allWordsPresent) {
          return { matched: true, testName: urgentTest.name };
        }
      }
    }
  }
  
  return { matched: false, testName: '' };
}

interface RequestBody {
  intake_id?: string;
  ocr_job_id?: string;
  parsing_result_id?: string;
}

interface UrgencyEvaluation {
  urgency_level: "U0" | "U1" | "U2";
  detected_prescriber_urgency: boolean;
  detected_technical_urgency: boolean;
  keywords: string[];
  urgent_tests: string[];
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

    const { intake_id, ocr_job_id, parsing_result_id } = body;

    // Validate input
    if (!intake_id && !ocr_job_id && !parsing_result_id) {
      return new Response(
        JSON.stringify({
          error: 'missing_parameters',
          message: 'Must provide intake_id, ocr_job_id, or parsing_result_id'
        }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    let ocrText = '';
    let testsExtracted: any[] = [];
    let finalIntakeId = intake_id;

    // Load OCR text and tests based on input type
    if (parsing_result_id) {
      // Load from parsing_results
      const { data: parsingResult, error: parsingError } = await supabase
        .from('parsing_results')
        .select('intake_id, tests_extracted')
        .eq('id', parsing_result_id)
        .single();

      if (parsingError || !parsingResult) {
        return new Response(
          JSON.stringify({
            error: 'parsing_result_not_found',
            message: 'Parsing result not found'
          }),
          { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      finalIntakeId = parsingResult.intake_id;
      testsExtracted = parsingResult.tests_extracted || [];

      // Load intake to get OCR job
      const { data: intake, error: intakeError } = await supabase
        .from('document_intake')
        .select('id')
        .eq('intake_id', finalIntakeId)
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

      // Load latest OCR job for this intake
      const { data: ocrJob, error: ocrError } = await supabase
        .from('ocr_jobs')
        .select('raw_response')
        .eq('intake_id', intake.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .single();

      if (ocrJob && ocrJob.raw_response) {
        ocrText = extractTextFromOCR(ocrJob.raw_response);
      }

    } else if (ocr_job_id) {
      // Load from ocr_jobs
      const { data: ocrJob, error: ocrError } = await supabase
        .from('ocr_jobs')
        .select('raw_response, intake_id')
        .eq('id', ocr_job_id)
        .single();

      if (ocrError || !ocrJob) {
        return new Response(
          JSON.stringify({
            error: 'ocr_job_not_found',
            message: 'OCR job not found'
          }),
          { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      ocrText = extractTextFromOCR(ocrJob.raw_response);

      // Get intake_id
      const { data: intake, error: intakeError } = await supabase
        .from('document_intake')
        .select('intake_id')
        .eq('id', ocrJob.intake_id)
        .single();

      if (intake) {
        finalIntakeId = intake.intake_id;
      }

      // Load tests from parsing_results if available
      const { data: parsingResult } = await supabase
        .from('parsing_results')
        .select('tests_extracted')
        .eq('intake_id', ocrJob.intake_id)
        .order('created_at', { ascending: false })
        .limit(1)
        .single();

      if (parsingResult) {
        testsExtracted = parsingResult.tests_extracted || [];
      }

    } else if (intake_id) {
      // Load from intake_id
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

      finalIntakeId = intake.intake_id;

      // Load latest OCR job
      const { data: ocrJob } = await supabase
        .from('ocr_jobs')
        .select('raw_response')
        .eq('intake_id', intake.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .single();

      if (ocrJob && ocrJob.raw_response) {
        ocrText = extractTextFromOCR(ocrJob.raw_response);
      }

      // Load tests from parsing_results
      const { data: parsingResult } = await supabase
        .from('parsing_results')
        .select('tests_extracted')
        .eq('intake_id', intake.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .single();

      if (parsingResult) {
        testsExtracted = parsingResult.tests_extracted || [];
      }
    }

    // Evaluate urgency
    const evaluation = evaluateUrgency(ocrText, testsExtracted);

    // Optionally insert into patient_messages as metadata
    if (finalIntakeId) {
      try {
        await supabase.from('patient_messages').insert({
          intake_id: finalIntakeId,
          message_type: 'preanalytics_urgency',
          message_content: `Urgence pré-analytique détectée: ${evaluation.urgency_level}`,
          categorized_instructions: {
            urgency_level: evaluation.urgency_level,
            detected_prescriber_urgency: evaluation.detected_prescriber_urgency,
            detected_technical_urgency: evaluation.detected_technical_urgency,
            keywords: evaluation.keywords,
            urgent_tests: evaluation.urgent_tests,
            preanalytics_version: 'urgency_v1',
            evaluated_at: new Date().toISOString()
          },
          delivery_status: 'PENDING'
        });
      } catch (insertError) {
        console.error('Failed to insert into patient_messages:', insertError);
        // Continue anyway - this is optional
      }
    }

    // Return evaluation
    return new Response(
      JSON.stringify(evaluation),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error) {
    console.error('Internal error:', error);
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

/**
 * Extract text from OCR raw response
 */
function extractTextFromOCR(rawResponse: any): string {
  if (!rawResponse) return '';

  try {
    // Handle different OCR response formats
    if (typeof rawResponse === 'string') {
      return rawResponse;
    }

    // Google Vision API format
    if (rawResponse.responses && Array.isArray(rawResponse.responses)) {
      return rawResponse.responses
        .map((r: any) => r.fullTextAnnotation?.text || '')
        .join(' ');
    }

    // Alternative format
    if (rawResponse.fullTextAnnotation?.text) {
      return rawResponse.fullTextAnnotation.text;
    }

    // Fallback: stringify
    return JSON.stringify(rawResponse);
  } catch (error) {
    console.error('Error extracting OCR text:', error);
    return '';
  }
}

/**
 * Evaluate urgency based on OCR text and extracted tests
 */
function evaluateUrgency(ocrText: string, testsExtracted: any[]): UrgencyEvaluation {
  const normalizedOcrText = normalizeText(ocrText);
  const detectedKeywords: string[] = [];
  const urgentTests: string[] = [];

  // 1. Detect prescriber urgency (U1)
  let prescriberUrgency = false;
  for (const keyword of PRESCRIBER_URGENCY_KEYWORDS) {
    const normalizedKeyword = normalizeText(keyword);
    if (normalizedOcrText.includes(normalizedKeyword)) {
      prescriberUrgency = true;
      detectedKeywords.push(keyword);
    }
  }

  // 2. Detect technical urgency (U2) - improved matching
  let technicalUrgency = false;
  const detectedTests = new Set<string>();
  
  for (const test of testsExtracted) {
    const testName = test.test_name || '';
    const normalizedTestName = normalizeText(testName);
    
    const matchResult = matchesU2Test(normalizedTestName);
    if (matchResult.matched) {
      technicalUrgency = true;
      detectedTests.add(matchResult.testName);
      if (!urgentTests.includes(testName)) {
        urgentTests.push(testName);
      }
    }
  }

  // 3. Assign urgency level based on priority
  let urgencyLevel: "U0" | "U1" | "U2" = "U0";
  if (prescriberUrgency) {
    urgencyLevel = "U1";
  } else if (technicalUrgency) {
    urgencyLevel = "U2";
  }

  return {
    urgency_level: urgencyLevel,
    detected_prescriber_urgency: prescriberUrgency,
    detected_technical_urgency: technicalUrgency,
    keywords: detectedKeywords,
    urgent_tests: urgentTests
  };
}
