import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface RequestBody {
  parsing_result_id: string;
}

interface ExtractedTest {
  test_name: string;
  value?: string;
  unit?: string;
  reference_range?: string;
}

interface ParsingResult {
  id: string;
  intake_id: string;
  tests_extracted: ExtractedTest[];
  status: string;
  created_at: string;
}

interface DictionnaireTest {
  test_key: string;
  canonical_name: string;
  categorie?: string;
  analyse?: string;
  libelle_analyse: string;
  conditions_preanalytiques?: string;
  jeun?: string;
  hydratation?: string;
  horaire_prelevement?: string;
  materiel_preleve?: string;
  influence_medicaments?: string;
  commentaires_importants?: string;
}

interface TestInstructions {
  libelle_analyse: string;
  conditions_preanalytiques: string | null;
  jeun: string | null;
  hydratation: string | null;
  horaire_prelevement: string | null;
  materiel_preleve: string | null;
  influence_medicaments: string | null;
  commentaires_importants: string | null;
}

interface PreanalyticsBundle {
  detected_tests: string[];
  unmatched_tests: string[];
  instructions_by_test: Record<string, TestInstructions>;
  global_instructions: string[];
}

/**
 * Normalize text for fuzzy matching
 */
function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // Remove diacritics
    .replace(/[^a-z0-9]/g, "") // Remove punctuation and spaces
    .trim();
}

/**
 * Match a test name against dictionnaire_tests
 */
async function matchTest(
  testName: string,
  supabase: any
): Promise<DictionnaireTest | null> {
  console.log(`[preanalytics] Matching test: ${testName}`);

  // 1. Try exact match on libelle_analyse
  const { data: exactMatch, error: exactError } = await supabase
    .from("dictionnaire_tests")
    .select("*")
    .eq("canonical_name", testName)
    .maybeSingle();

  if (exactError) {
    console.error(`[preanalytics] Error in exact match:`, exactError);
  }

  if (exactMatch) {
    console.log(`[preanalytics] Exact match found: ${exactMatch.canonical_name}`);
    return exactMatch;
  }

  // 2. Try ILIKE pattern match on canonical_name
  const { data: ilikeMatches, error: ilikeError } = await supabase
    .from("dictionnaire_tests")
    .select("*")
    .ilike("canonical_name", `%${testName}%`)
    .limit(1);

  if (ilikeError) {
    console.error(`[preanalytics] Error in ILIKE match:`, ilikeError);
  }

  if (ilikeMatches && ilikeMatches.length > 0) {
    console.log(`[preanalytics] ILIKE match found: ${ilikeMatches[0].canonical_name}`);
    return ilikeMatches[0];
  }

  // 3. Try normalized fuzzy matching
  const normalized = normalizeText(testName);
  console.log(`[preanalytics] Normalized test name: ${normalized}`);

  // Fetch all tests and normalize them client-side
  const { data: allTests, error: allError } = await supabase
    .from("dictionnaire_tests")
    .select("*");

  if (allError) {
    console.error(`[preanalytics] Error fetching all tests:`, allError);
    return null;
  }

  if (allTests) {
    for (const test of allTests) {
      const normalizedCanonical = normalizeText(test.canonical_name);
      if (normalizedCanonical === normalized) {
        console.log(`[preanalytics] Normalized match found: ${test.canonical_name}`);
        return test;
      }
    }
  }

  console.log(`[preanalytics] No match found for: ${testName}`);
  return null;
}

/**
 * Extract pre-analytical instructions from a dictionnaire test
 */
function extractInstructions(test: DictionnaireTest): TestInstructions {
  return {
    libelle_analyse: test.canonical_name,
    conditions_preanalytiques: test.conditions_preanalytiques || null,
    jeun: test.jeun || null,
    hydratation: test.hydratation || null,
    horaire_prelevement: test.horaire_prelevement || null,
    materiel_preleve: test.materiel_preleve || null,
    influence_medicaments: test.influence_medicaments || null,
    commentaires_importants: test.commentaires_importants || null,
  };
}

/**
 * Build global pre-analytical instructions
 */
function buildGlobalInstructions(): string[] {
  return [
    "Déterminer le jeûne selon les tests imposant >8h",
    "S'hydrater normalement",
    "Éviter café / alcool / activité physique si indiqué",
    "Apporter votre ordonnance et votre carte vitale",
    "Signaler les traitements en cours au laboratoire"
  ];
}

/**
 * Check if preanalytics_evaluations table exists
 */
async function tableExists(supabase: any, tableName: string): Promise<boolean> {
  try {
    const { error } = await supabase
      .from(tableName)
      .select("id")
      .limit(0);
    
    return !error;
  } catch (e) {
    return false;
  }
}

serve(async (req) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    console.log(`[preanalytics] Request received: ${req.method} ${req.url}`);

    // Initialize Supabase client
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

    if (!supabaseUrl || !supabaseKey) {
      console.error('[preanalytics] Missing Supabase credentials');
      return new Response(
        JSON.stringify({ 
          error: 'configuration_error',
          message: 'Missing Supabase configuration'
        }),
        { 
          status: 500, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      );
    }

    const supabase = createClient(supabaseUrl, supabaseKey);

    // Parse request body
    let body: RequestBody;
    try {
      body = await req.json();
    } catch (e) {
      console.error('[preanalytics] Invalid JSON:', e);
      return new Response(
        JSON.stringify({ 
          error: 'invalid_json',
          message: 'Request body must be valid JSON'
        }),
        { 
          status: 400, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      );
    }

    // Validate required parameters
    if (!body.parsing_result_id) {
      console.error('[preanalytics] Missing parsing_result_id');
      return new Response(
        JSON.stringify({ 
          error: 'missing_parameters',
          message: 'parsing_result_id is required'
        }),
        { 
          status: 400, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      );
    }

    console.log(`[preanalytics] Processing parsing_result_id: ${body.parsing_result_id}`);

    // Load parsing_results
    const { data: parsingResult, error: parsingError } = await supabase
      .from('parsing_results')
      .select('*')
      .eq('id', body.parsing_result_id)
      .maybeSingle();

    if (parsingError) {
      console.error('[preanalytics] Database error loading parsing_results:', parsingError);
      return new Response(
        JSON.stringify({ 
          error: 'database_error',
          message: 'Failed to load parsing results',
          details: parsingError.message
        }),
        { 
          status: 500, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      );
    }

    if (!parsingResult) {
      console.error('[preanalytics] Parsing result not found');
      return new Response(
        JSON.stringify({ 
          error: 'parsing_result_not_found',
          message: `No parsing result found for id: ${body.parsing_result_id}`
        }),
        { 
          status: 404, 
          headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
        }
      );
    }

    console.log(`[preanalytics] Found parsing result with ${(parsingResult.tests_extracted as ExtractedTest[])?.length || 0} tests`);

    // Extract tests
    const testsExtracted: ExtractedTest[] = parsingResult.tests_extracted as ExtractedTest[] || [];
    const detectedTests: string[] = [];
    const unmatchedTests: string[] = [];
    const instructionsByTest: Record<string, TestInstructions> = {};

    // Match each test against dictionnaire_tests
    for (const test of testsExtracted) {
      const testName = test.test_name;
      
      if (!testName) {
        console.warn('[preanalytics] Skipping test with no name');
        continue;
      }

      const matchedTest = await matchTest(testName, supabase);

      if (matchedTest) {
        detectedTests.push(testName);
        instructionsByTest[testName] = extractInstructions(matchedTest);
      } else {
        unmatchedTests.push(testName);
      }
    }

    console.log(`[preanalytics] Matched ${detectedTests.length} tests, ${unmatchedTests.length} unmatched`);

    // Build pre-analytical bundle
    const bundle: PreanalyticsBundle = {
      detected_tests: detectedTests,
      unmatched_tests: unmatchedTests,
      instructions_by_test: instructionsByTest,
      global_instructions: buildGlobalInstructions()
    };

    // Check if preanalytics_evaluations table exists
    const hasTable = await tableExists(supabase, 'preanalytics_evaluations');
    let evaluationId: string | null = null;

    if (hasTable) {
      console.log('[preanalytics] Table preanalytics_evaluations exists, inserting record');
      
      // Insert into preanalytics_evaluations
      const { data: evaluation, error: insertError } = await supabase
        .from('preanalytics_evaluations')
        .insert({
          intake_id: parsingResult.intake_id,
          parsing_result_id: body.parsing_result_id,
          instructions_by_test: bundle.instructions_by_test,
          unmatched_tests: bundle.unmatched_tests,
          global_instructions: bundle.global_instructions,
          status: 'COMPLETED'
        })
        .select()
        .single();

      if (insertError) {
        console.error('[preanalytics] Insert failed:', insertError);
        return new Response(
          JSON.stringify({ 
            error: 'insert_failed',
            message: 'Failed to insert preanalytics evaluation',
            details: insertError.message
          }),
          { 
            status: 500, 
            headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
          }
        );
      }

      evaluationId = evaluation.id;
      console.log(`[preanalytics] Evaluation created with id: ${evaluationId}`);
    } else {
      console.log('[preanalytics] Table preanalytics_evaluations does not exist, returning data only');
    }

    // Return success response
    return new Response(
      JSON.stringify({
        preanalytics_evaluation_id: evaluationId,
        instructions_by_test: bundle.instructions_by_test,
        unmatched_tests: bundle.unmatched_tests,
        global_instructions: bundle.global_instructions,
        status: 'COMPLETED'
      }),
      { 
        status: 200, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    );

  } catch (error) {
    console.error('[preanalytics] Unexpected error:', error);
    return new Response(
      JSON.stringify({ 
        error: 'internal_error',
        message: 'An unexpected error occurred',
        details: error instanceof Error ? error.message : String(error)
      }),
      { 
        status: 500, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    );
  }
});
