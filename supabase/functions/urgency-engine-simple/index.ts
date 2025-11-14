import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

interface ParsedTest {
  test_name: string
  value: number | null
  unit: string | null
  reference_range: string | null
  raw_line: string
}

interface ParsingResult {
  id: string
  intake_id: string
  ocr_job_id: string | null
  tests_extracted: ParsedTest[]
  test_count: number
  status: string
}

interface TriggeredRule {
  test_name: string
  value: number | null
  rule_name: string
  rule_description: string
}

/**
 * Hard-coded urgency rules
 */
const URGENCY_RULES = {
  U1: [
    {
      name: "critical_troponin",
      description: "Troponin > 50 (critical cardiac marker)",
      test_pattern: /troponin/i,
      threshold_min: null,
      threshold_max: 50,
    },
    {
      name: "critical_lactate",
      description: "Lactate > 4 (critical hypoxia indicator)",
      test_pattern: /lactate/i,
      threshold_min: null,
      threshold_max: 4,
    },
    {
      name: "critical_ph_low",
      description: "pH < 7.20 (critical acidosis)",
      test_pattern: /\bph\b/i,
      threshold_min: 7.20,
      threshold_max: null,
    },
    {
      name: "critical_ph_high",
      description: "pH > 7.60 (critical alkalosis)",
      test_pattern: /\bph\b/i,
      threshold_min: null,
      threshold_max: 7.60,
    },
    {
      name: "critical_platelets_low",
      description: "Platelets < 50,000 (critical thrombocytopenia)",
      test_pattern: /platelet/i,
      threshold_min: 50000,
      threshold_max: null,
    },
    {
      name: "critical_hemoglobin_low",
      description: "Hemoglobin < 7 (severe anemia)",
      test_pattern: /hemoglobin|hb\b|hgb/i,
      threshold_min: 7,
      threshold_max: null,
    },
    {
      name: "critical_potassium_high",
      description: "Potassium > 6.0 (dangerous hyperkalemia)",
      test_pattern: /potassium|^k\b/i,
      threshold_min: null,
      threshold_max: 6.0,
    },
    {
      name: "critical_potassium_low",
      description: "Potassium < 2.5 (dangerous hypokalemia)",
      test_pattern: /potassium|^k\b/i,
      threshold_min: 2.5,
      threshold_max: null,
    },
  ],
  U2: [
    {
      name: "elevated_crp",
      description: "CRP > 10 (significant inflammation)",
      test_pattern: /\bcrp\b|c-reactive protein/i,
      threshold_min: null,
      threshold_max: 10,
    },
    {
      name: "abnormal_tsh",
      description: "TSH > 5.0 or < 0.4 (thyroid dysfunction)",
      test_pattern: /\btsh\b/i,
      threshold_min: 0.4,
      threshold_max: 5.0,
    },
    {
      name: "elevated_ddimer",
      description: "D-dimer > 500 (elevated clotting risk)",
      test_pattern: /d-dimer|ddimer/i,
      threshold_min: null,
      threshold_max: 500,
    },
    {
      name: "elevated_wbc",
      description: "White Blood Cells > 11,000 (leukocytosis)",
      test_pattern: /white blood cell|wbc|leukocyte/i,
      threshold_min: null,
      threshold_max: 11000,
    },
    {
      name: "low_wbc",
      description: "White Blood Cells < 4,000 (leukopenia)",
      test_pattern: /white blood cell|wbc|leukocyte/i,
      threshold_min: 4000,
      threshold_max: null,
    },
  ]
}

/**
 * Check if reference range indicates abnormal value
 */
function isOutOfRange(value: number, referenceRange: string | null): boolean {
  if (!referenceRange) return false
  
  // Try to parse ranges like "12.0-16.0" or "4000-11000"
  const rangeMatch = referenceRange.match(/([\d\.]+)\s*-\s*([\d\.]+)/)
  if (rangeMatch) {
    const min = parseFloat(rangeMatch[1])
    const max = parseFloat(rangeMatch[2])
    return value < min || value > max
  }
  
  return false
}

/**
 * Evaluate urgency based on test results
 */
function evaluateUrgency(tests: ParsedTest[]): {
  urgency_level: string
  triggered_rules: TriggeredRule[]
} {
  const triggered: TriggeredRule[] = []
  
  // Check U1 critical rules first
  for (const test of tests) {
    if (test.value === null) continue
    
    for (const rule of URGENCY_RULES.U1) {
      if (!rule.test_pattern.test(test.test_name)) continue
      
      let triggers = false
      
      // Check threshold_min (value must be >= threshold_min)
      if (rule.threshold_min !== null && test.value < rule.threshold_min) {
        triggers = true
      }
      
      // Check threshold_max (value must be <= threshold_max)
      if (rule.threshold_max !== null && test.value > rule.threshold_max) {
        triggers = true
      }
      
      if (triggers) {
        triggered.push({
          test_name: test.test_name,
          value: test.value,
          rule_name: rule.name,
          rule_description: rule.description,
        })
      }
    }
  }
  
  // If any U1 rule triggered, return U1
  if (triggered.length > 0) {
    return {
      urgency_level: 'U1',
      triggered_rules: triggered,
    }
  }
  
  // Check U2 intermediate rules
  for (const test of tests) {
    if (test.value === null) continue
    
    for (const rule of URGENCY_RULES.U2) {
      if (!rule.test_pattern.test(test.test_name)) continue
      
      let triggers = false
      
      // Check threshold_min (value must be >= threshold_min)
      if (rule.threshold_min !== null && test.value < rule.threshold_min) {
        triggers = true
      }
      
      // Check threshold_max (value must be <= threshold_max)
      if (rule.threshold_max !== null && test.value > rule.threshold_max) {
        triggers = true
      }
      
      if (triggers) {
        triggered.push({
          test_name: test.test_name,
          value: test.value,
          rule_name: rule.name,
          rule_description: rule.description,
        })
      }
    }
    
    // Also check reference range violations
    if (test.reference_range && isOutOfRange(test.value, test.reference_range)) {
      triggered.push({
        test_name: test.test_name,
        value: test.value,
        rule_name: 'out_of_reference_range',
        rule_description: `Value outside reference range: ${test.reference_range}`,
      })
    }
  }
  
  // If any U2 rule triggered, return U2
  if (triggered.length > 0) {
    return {
      urgency_level: 'U2',
      triggered_rules: triggered,
    }
  }
  
  // Default to U3 (normal)
  return {
    urgency_level: 'U3',
    triggered_rules: [],
  }
}

serve(async (req) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders })
  }

  try {
    console.log('[urgency-engine-simple] Processing urgency evaluation request')

    // Initialize Supabase client
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const supabase = createClient(supabaseUrl, supabaseKey)

    // Parse request body
    let requestBody: any
    try {
      requestBody = await req.json()
    } catch (parseError) {
      console.error('[urgency-engine-simple] Invalid JSON:', parseError)
      return new Response(
        JSON.stringify({
          error: 'invalid_json',
          message: 'Request body must be valid JSON'
        }),
        {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      )
    }

    const { parsing_result_id } = requestBody

    if (!parsing_result_id) {
      return new Response(
        JSON.stringify({
          error: 'missing_parameter',
          message: 'parsing_result_id is required'
        }),
        {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      )
    }

    // Load parsing result
    let parsingResult: ParsingResult | null = null

    try {
      const { data, error } = await supabase
        .from('parsing_results')
        .select('*')
        .eq('id', parsing_result_id)
        .maybeSingle()

      if (error) {
        console.error('[urgency-engine-simple] Error loading parsing result:', error)
        throw error
      }

      if (!data) {
        console.log('[urgency-engine-simple] Parsing result not found')
        return new Response(
          JSON.stringify({
            error: 'parsing_result_not_found',
            message: 'No parsing result found for the provided ID'
          }),
          {
            status: 404,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' }
          }
        )
      }

      parsingResult = data as ParsingResult
      console.log('[urgency-engine-simple] Loaded parsing result:', parsingResult.id)

    } catch (dbError) {
      console.error('[urgency-engine-simple] Database error:', dbError)
      return new Response(
        JSON.stringify({
          error: 'database_error',
          message: dbError instanceof Error ? dbError.message : 'Failed to load parsing result'
        }),
        {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      )
    }

    // Extract tests
    const tests = parsingResult.tests_extracted || []
    console.log('[urgency-engine-simple] Evaluating', tests.length, 'tests')

    // Evaluate urgency
    const evaluation = evaluateUrgency(tests)
    console.log('[urgency-engine-simple] Evaluation result:', evaluation.urgency_level, 'with', evaluation.triggered_rules.length, 'triggered rules')

    // Insert into urgency_evaluations
    try {
      const { data: urgencyEvaluation, error: insertError } = await supabase
        .from('urgency_evaluations')
        .insert({
          intake_id: parsingResult.intake_id,
          parsing_result_id: parsingResult.id,
          urgency_level: evaluation.urgency_level,
          rules_version: 'simple_v1',
          triggered_rules: evaluation.triggered_rules,
          error_message: null,
          evaluated_at: new Date().toISOString(),
        })
        .select()
        .single()

      if (insertError) {
        console.error('[urgency-engine-simple] Failed to insert urgency evaluation:', insertError)
        throw new Error(`Database insert failed: ${insertError.message}`)
      }

      console.log('[urgency-engine-simple] Urgency evaluation completed successfully')

      // Return success response
      return new Response(
        JSON.stringify({
          urgency_evaluation_id: urgencyEvaluation.id,
          urgency_level: evaluation.urgency_level,
          triggered_rules: evaluation.triggered_rules,
          status: 'COMPLETED'
        }),
        {
          status: 200,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      )

    } catch (insertError) {
      console.error('[urgency-engine-simple] Insert error:', insertError)
      return new Response(
        JSON.stringify({
          error: 'evaluation_failed',
          message: insertError instanceof Error ? insertError.message : 'Failed to save urgency evaluation'
        }),
        {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      )
    }

  } catch (error) {
    console.error('[urgency-engine-simple] Unexpected error:', error)
    return new Response(
      JSON.stringify({
        error: 'internal_error',
        message: error instanceof Error ? error.message : 'An unexpected error occurred'
      }),
      {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      }
    )
  }
})
