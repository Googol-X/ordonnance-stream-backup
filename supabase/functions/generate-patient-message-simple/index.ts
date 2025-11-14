import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

interface UrgencyEvaluation {
  id: string
  intake_id: string
  parsing_result_id: string
  urgency_level: string
  triggered_rules: any[]
}

interface ParsingResult {
  id: string
  intake_id: string
  ocr_job_id: string | null
  tests_extracted: any[]
  test_count: number
}

interface MessageTemplate {
  message_content: string
  actions: string[]
}

/**
 * Hard-coded message templates by urgency level
 */
const MESSAGE_TEMPLATES: Record<string, MessageTemplate> = {
  U1: {
    message_content: "Vos résultats d'analyse montrent une urgence médicale (niveau U1). Nous vous recommandons de contacter immédiatement le service médical ou le SAMU. Ne restez pas seul(e) et gardez vos résultats à disposition.",
    actions: [
      "Appeler le SAMU (15) ou le service d'urgence",
      "Ne pas rester seul(e)",
      "Garder vos résultats à disposition",
      "Vous rendre aux urgences si recommandé"
    ]
  },
  U2: {
    message_content: "Vos résultats d'analyse nécessitent une consultation médicale rapide (niveau U2). Prenez rendez-vous avec un professionnel de santé dans les 24 à 48 heures et signalez ces résultats.",
    actions: [
      "Prendre rendez-vous rapide avec un médecin (24-48h)",
      "Garder les résultats disponibles",
      "Signaler les valeurs anormales lors de la consultation",
      "Ne pas ignorer les symptômes"
    ]
  },
  U3: {
    message_content: "Vos résultats d'analyse ne montrent pas d'urgence immédiate (niveau U3). Nous vous recommandons d'en discuter avec votre médecin lors de votre prochain rendez-vous.",
    actions: [
      "Suivre les recommandations habituelles de votre médecin",
      "Discuter des résultats lors du prochain rendez-vous",
      "Conserver vos résultats dans votre dossier médical"
    ]
  }
}

/**
 * Build categorized instructions object
 */
function buildCategorizedInstructions(urgencyLevel: string): any {
  const template = MESSAGE_TEMPLATES[urgencyLevel] || MESSAGE_TEMPLATES.U3
  
  return {
    urgency_level: urgencyLevel,
    actions: template.actions,
    timestamp: new Date().toISOString(),
    language: 'fr',
    version: 'simple_v1'
  }
}

/**
 * Get message content for urgency level
 */
function getMessageContent(urgencyLevel: string): string {
  const template = MESSAGE_TEMPLATES[urgencyLevel] || MESSAGE_TEMPLATES.U3
  return template.message_content
}

serve(async (req) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders })
  }

  try {
    console.log('[generate-patient-message-simple] Processing message generation request')

    // Initialize Supabase client
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const supabase = createClient(supabaseUrl, supabaseKey)

    // Parse request body
    let requestBody: any
    try {
      requestBody = await req.json()
    } catch (parseError) {
      console.error('[generate-patient-message-simple] Invalid JSON:', parseError)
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

    const { urgency_evaluation_id, parsing_result_id } = requestBody

    if (!urgency_evaluation_id && !parsing_result_id) {
      return new Response(
        JSON.stringify({
          error: 'missing_parameters',
          message: 'Either urgency_evaluation_id or parsing_result_id is required'
        }),
        {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      )
    }

    // Resolve context
    let urgencyEvaluation: UrgencyEvaluation | null = null
    let parsingResult: ParsingResult | null = null
    let intakeId: string | null = null
    let urgencyLevel = 'U3' // Default

    try {
      // Case 1: urgency_evaluation_id provided
      if (urgency_evaluation_id) {
        const { data, error } = await supabase
          .from('urgency_evaluations')
          .select('*')
          .eq('id', urgency_evaluation_id)
          .maybeSingle()

        if (error) {
          console.error('[generate-patient-message-simple] Error loading urgency evaluation:', error)
          throw error
        }

        if (!data) {
          return new Response(
            JSON.stringify({
              error: 'context_not_found',
              message: 'No urgency evaluation found for the provided ID'
            }),
            {
              status: 404,
              headers: { ...corsHeaders, 'Content-Type': 'application/json' }
            }
          )
        }

        urgencyEvaluation = data as UrgencyEvaluation
        intakeId = urgencyEvaluation.intake_id
        urgencyLevel = urgencyEvaluation.urgency_level

        console.log('[generate-patient-message-simple] Loaded urgency evaluation:', urgencyEvaluation.id, 'level:', urgencyLevel)
      }
      // Case 2: parsing_result_id provided
      else if (parsing_result_id) {
        // Load parsing result
        const { data: parsingData, error: parsingError } = await supabase
          .from('parsing_results')
          .select('*')
          .eq('id', parsing_result_id)
          .maybeSingle()

        if (parsingError) {
          console.error('[generate-patient-message-simple] Error loading parsing result:', parsingError)
          throw parsingError
        }

        if (!parsingData) {
          return new Response(
            JSON.stringify({
              error: 'context_not_found',
              message: 'No parsing result found for the provided ID'
            }),
            {
              status: 404,
              headers: { ...corsHeaders, 'Content-Type': 'application/json' }
            }
          )
        }

        parsingResult = parsingData as ParsingResult
        intakeId = parsingResult.intake_id

        console.log('[generate-patient-message-simple] Loaded parsing result:', parsingResult.id)

        // Try to find most recent urgency evaluation for this parsing result
        const { data: urgencyData, error: urgencyError } = await supabase
          .from('urgency_evaluations')
          .select('*')
          .eq('parsing_result_id', parsing_result_id)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle()

        if (!urgencyError && urgencyData) {
          urgencyEvaluation = urgencyData as UrgencyEvaluation
          urgencyLevel = urgencyEvaluation.urgency_level
          console.log('[generate-patient-message-simple] Found associated urgency evaluation:', urgencyLevel)
        } else {
          console.log('[generate-patient-message-simple] No urgency evaluation found, defaulting to U3')
          urgencyLevel = 'U3'
        }
      }

    } catch (dbError) {
      console.error('[generate-patient-message-simple] Database error:', dbError)
      return new Response(
        JSON.stringify({
          error: 'database_error',
          message: dbError instanceof Error ? dbError.message : 'Failed to load context'
        }),
        {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      )
    }

    if (!intakeId) {
      return new Response(
        JSON.stringify({
          error: 'context_not_found',
          message: 'Could not determine intake_id from provided context'
        }),
        {
          status: 404,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      )
    }

    // Generate message content and instructions
    const messageContent = getMessageContent(urgencyLevel)
    const categorizedInstructions = buildCategorizedInstructions(urgencyLevel)

    console.log('[generate-patient-message-simple] Generated message for urgency level:', urgencyLevel)

    // Insert into patient_messages
    try {
      const { data: patientMessage, error: insertError } = await supabase
        .from('patient_messages')
        .insert({
          intake_id: intakeId,
          parsing_result_id: parsingResult?.id || urgencyEvaluation?.parsing_result_id || null,
          urgency_evaluation_id: urgencyEvaluation?.id || null,
          message_content: messageContent,
          message_type: 'instructions',
          categorized_instructions: categorizedInstructions,
          delivery_channel: null,
          delivery_status: 'PENDING',
          error_message: null,
        })
        .select()
        .single()

      if (insertError) {
        console.error('[generate-patient-message-simple] Failed to insert patient message:', insertError)
        throw new Error(`Database insert failed: ${insertError.message}`)
      }

      console.log('[generate-patient-message-simple] Patient message created successfully:', patientMessage.id)

      // Return success response
      return new Response(
        JSON.stringify({
          patient_message_id: patientMessage.id,
          intake_id: intakeId,
          urgency_level: urgencyLevel,
          message_content: messageContent,
          categorized_instructions: categorizedInstructions,
          status: 'CREATED'
        }),
        {
          status: 200,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      )

    } catch (insertError) {
      console.error('[generate-patient-message-simple] Insert error:', insertError)
      return new Response(
        JSON.stringify({
          error: 'message_creation_failed',
          message: insertError instanceof Error ? insertError.message : 'Failed to create patient message'
        }),
        {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      )
    }

  } catch (error) {
    console.error('[generate-patient-message-simple] Unexpected error:', error)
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
