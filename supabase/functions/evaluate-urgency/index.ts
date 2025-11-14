import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.3';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface UrgencyRule {
  id: string;
  rule_name: string;
  rule_type: 'test_match' | 'keyword' | 'panel' | 'combination';
  test_key: string | null;
  keyword: string | null;
  urgency_level: 'U1' | 'U2' | 'U3' | 'NORMAL';
  priority: number;
  reason: string | null;
  active: boolean;
}

interface TestResult {
  test_key?: string;
  canonical_name?: string;
  raw_label?: string;
  match_type?: string;
  confidence?: number;
}

interface EvaluateUrgencyRequest {
  intake_id?: string;
  parsing_result_id?: string;
  tests?: TestResult[];
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    const body: EvaluateUrgencyRequest = await req.json();
    const { intake_id, parsing_result_id, tests } = body;

    console.log('[evaluate-urgency] Request:', { intake_id, parsing_result_id, tests_count: tests?.length });

    if (!intake_id && !parsing_result_id && !tests) {
      throw new Error('Either intake_id, parsing_result_id, or tests array must be provided');
    }

    // Load tests if not provided
    let testsToEvaluate: TestResult[] = tests || [];

    if (!tests && (intake_id || parsing_result_id)) {
      let query = supabase
        .from('parsing_results')
        .select('tests_extracted, intake_id');

      if (parsing_result_id) {
        query = query.eq('id', parsing_result_id);
      } else if (intake_id) {
        query = query.eq('intake_id', intake_id);
      }

      const { data: parsingData, error: parsingError } = await query.single();

      if (parsingError) {
        throw new Error(`Failed to load parsing results: ${parsingError.message}`);
      }

      testsToEvaluate = Array.isArray(parsingData.tests_extracted) 
        ? parsingData.tests_extracted 
        : [];

      console.log('[evaluate-urgency] Loaded tests from parsing_results:', testsToEvaluate.length);
    }

    // Load active urgency rules
    const { data: rules, error: rulesError } = await supabase
      .from('urgency_rules')
      .select('*')
      .eq('active', true)
      .order('priority', { ascending: true });

    if (rulesError) {
      throw new Error(`Failed to load urgency rules: ${rulesError.message}`);
    }

    console.log('[evaluate-urgency] Loaded active rules:', rules?.length || 0);

    // Evaluate urgency
    const matchedRules: Array<UrgencyRule & { matched_test?: TestResult }> = [];
    let highestUrgencyLevel: 'U1' | 'U2' | 'U3' | 'NORMAL' = 'NORMAL';

    for (const rule of (rules || [])) {
      if (rule.rule_type === 'test_match' && rule.test_key) {
        // Check if any test matches this rule
        const matchingTest = testsToEvaluate.find(test => 
          test.test_key === rule.test_key ||
          test.canonical_name?.toLowerCase().includes(rule.test_key.toLowerCase())
        );

        if (matchingTest) {
          matchedRules.push({ ...rule, matched_test: matchingTest });
          
          // Update highest urgency level
          const urgencyOrder: Record<string, number> = { 'U1': 1, 'U2': 2, 'U3': 3, 'NORMAL': 4 };
          if (urgencyOrder[rule.urgency_level] < urgencyOrder[highestUrgencyLevel]) {
            highestUrgencyLevel = rule.urgency_level as 'U1' | 'U2' | 'U3' | 'NORMAL';
          }
        }
      } else if (rule.rule_type === 'keyword' && rule.keyword) {
        // Check if any test label contains the keyword
        const matchingTest = testsToEvaluate.find(test => 
          test.raw_label?.toLowerCase().includes(rule.keyword!.toLowerCase()) ||
          test.canonical_name?.toLowerCase().includes(rule.keyword!.toLowerCase())
        );

        if (matchingTest) {
          matchedRules.push({ ...rule, matched_test: matchingTest });
          
          const urgencyOrder: Record<string, number> = { 'U1': 1, 'U2': 2, 'U3': 3, 'NORMAL': 4 };
          if (urgencyOrder[rule.urgency_level] < urgencyOrder[highestUrgencyLevel]) {
            highestUrgencyLevel = rule.urgency_level as 'U1' | 'U2' | 'U3' | 'NORMAL';
          }
        }
      }
    }

    console.log('[evaluate-urgency] Matched rules:', matchedRules.length);
    console.log('[evaluate-urgency] Highest urgency level:', highestUrgencyLevel);

    // Prepare evaluation details
    const evaluationDetails = {
      total_tests: testsToEvaluate.length,
      matched_rules_count: matchedRules.length,
      evaluation_timestamp: new Date().toISOString(),
      rules_applied: matchedRules.map(r => ({
        rule_id: r.id,
        rule_name: r.rule_name,
        urgency_level: r.urgency_level,
        reason: r.reason,
        matched_test_key: r.matched_test?.test_key,
        matched_test_name: r.matched_test?.canonical_name
      }))
    };

    // Save urgency evaluation
    if (intake_id) {
      const { data: evaluation, error: evalError } = await supabase
        .from('urgency_evaluations')
        .insert({
          intake_id,
          parsing_result_id: parsing_result_id || null,
          urgency_level: highestUrgencyLevel,
          matched_rules: matchedRules.map(r => ({
            rule_id: r.id,
            rule_name: r.rule_name,
            urgency_level: r.urgency_level,
            reason: r.reason
          })),
          evaluation_details: evaluationDetails
        })
        .select()
        .single();

      if (evalError) {
        console.error('[evaluate-urgency] Failed to save evaluation:', evalError);
        throw new Error(`Failed to save urgency evaluation: ${evalError.message}`);
      }

      console.log('[evaluate-urgency] Evaluation saved:', evaluation.id);

      return new Response(
        JSON.stringify({
          success: true,
          evaluation_id: evaluation.id,
          urgency_level: highestUrgencyLevel,
          matched_rules: matchedRules.length,
          details: evaluationDetails
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Return evaluation without saving (if no intake_id)
    return new Response(
      JSON.stringify({
        success: true,
        urgency_level: highestUrgencyLevel,
        matched_rules: matchedRules.length,
        details: evaluationDetails
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error) {
    console.error('[evaluate-urgency] Error:', error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    return new Response(
      JSON.stringify({
        success: false,
        error: errorMessage
      }),
      { 
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      }
    );
  }
});
