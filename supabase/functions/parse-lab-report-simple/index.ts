import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

interface OCRJob {
  id: string
  intake_id: string
  job_id: string
  provider: string
  status: string
  confidence_score: number | null
  raw_response: any
}

interface ParsedTest {
  test_name: string
  value: number | null
  unit: string | null
  reference_range: string | null
  raw_line: string
}

/**
 * Extract text from OCR raw_response
 */
function extractText(rawResponse: any): string | null {
  // Try Google Vision format first
  if (rawResponse?.fullTextAnnotation?.text) {
    return rawResponse.fullTextAnnotation.text
  }
  
  // Try direct extracted_text field (from mock OCR)
  if (rawResponse?.extracted_text) {
    return rawResponse.extracted_text
  }
  
  // Try responses array format
  if (rawResponse?.responses?.[0]?.fullTextAnnotation?.text) {
    return rawResponse.responses[0].fullTextAnnotation.text
  }
  
  return null
}

/**
 * Parse text line-by-line to extract test results
 */
function parseLabText(text: string): ParsedTest[] {
  const lines = text.split('\n')
  const tests: ParsedTest[] = []
  
  // Pattern to match: TEST_NAME  VALUE  UNIT  (optional range)
  // Example: "Hemoglobin  14.5  g/dL  (12.0-16.0)"
  const testPattern = /^([A-Za-z0-9\-\_ ]+?)\s+([\d\.]+)\s*([A-Za-zµ\/%]+)?\s*(?:\(([^)]+)\))?/
  
  for (const line of lines) {
    const trimmedLine = line.trim()
    if (!trimmedLine) continue
    
    const match = testPattern.exec(trimmedLine)
    if (match) {
      const [_, testName, valueStr, unit, range] = match
      
      tests.push({
        test_name: testName.trim(),
        value: parseFloat(valueStr),
        unit: unit?.trim() || null,
        reference_range: range?.trim() || null,
        raw_line: trimmedLine
      })
    }
  }
  
  return tests
}

serve(async (req) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders })
  }

  try {
    console.log('[parse-lab-report-simple] Processing parsing request')

    // Initialize Supabase client
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const supabase = createClient(supabaseUrl, supabaseKey)

    // Parse request body
    let requestBody: any
    try {
      requestBody = await req.json()
    } catch (parseError) {
      console.error('[parse-lab-report-simple] Invalid JSON:', parseError)
      return new Response(
        JSON.stringify({
          status: 'ERROR',
          error: 'invalid_json',
          message: 'Request body must be valid JSON'
        }),
        {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      )
    }

    const { ocr_job_id, intake_id } = requestBody

    if (!ocr_job_id && !intake_id) {
      return new Response(
        JSON.stringify({
          status: 'ERROR',
          error: 'missing_parameters',
          message: 'Either ocr_job_id or intake_id is required'
        }),
        {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      )
    }

    // Resolve intake_id to UUID if needed (accept both UUID and string intake_id)
    let resolvedIntakeUuid: string | null = null
    
    if (intake_id && !ocr_job_id) {
      try {
        // Check if intake_id looks like a UUID (format: xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx)
        const isUuidFormat = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(intake_id)
        
        let intakeData = null
        let intakeError = null

        if (isUuidFormat) {
          // Try as UUID first
          const result = await supabase
            .from('document_intake')
            .select('id')
            .eq('id', intake_id)
            .maybeSingle()
          
          intakeData = result.data
          intakeError = result.error
        }

        // If not found or not a UUID format, try as intake_id string
        if (!intakeData && !intakeError) {
          const result = await supabase
            .from('document_intake')
            .select('id')
            .eq('intake_id', intake_id)
            .maybeSingle()
          
          intakeData = result.data
          intakeError = result.error
        }

        if (intakeError) {
          console.error('[parse-lab-report-simple] Error resolving intake_id:', intakeError)
          throw intakeError
        }

        if (intakeData) {
          resolvedIntakeUuid = intakeData.id
          console.log(`[parse-lab-report-simple] Resolved intake_id to UUID: ${resolvedIntakeUuid}`)
        } else {
          console.log('[parse-lab-report-simple] No document_intake found for provided intake_id')
          return new Response(
            JSON.stringify({
              status: 'ERROR',
              error: 'intake_not_found',
              message: 'No document intake found for the provided intake_id'
            }),
            {
              status: 404,
              headers: { ...corsHeaders, 'Content-Type': 'application/json' }
            }
          )
        }
      } catch (resolveError) {
        console.error('[parse-lab-report-simple] Error during intake resolution:', resolveError)
        return new Response(
          JSON.stringify({
            status: 'ERROR',
            error: 'resolution_error',
            message: 'Failed to resolve intake_id'
          }),
          {
            status: 500,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' }
          }
        )
      }
    }

    // Load OCR job
    let ocrJob: OCRJob | null = null

    try {
      if (ocr_job_id) {
        // Load specific OCR job by ID
        const { data, error } = await supabase
          .from('ocr_jobs')
          .select('*')
          .eq('id', ocr_job_id)
          .maybeSingle()

        if (error) {
          console.error('[parse-lab-report-simple] Error loading OCR job:', error)
          throw error
        }

        ocrJob = data as OCRJob | null
      } else if (resolvedIntakeUuid) {
        // Find most recent OCR job for this intake using resolved UUID
        const { data, error } = await supabase
          .from('ocr_jobs')
          .select('*')
          .eq('intake_id', resolvedIntakeUuid)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle()

        if (error) {
          console.error('[parse-lab-report-simple] Error loading OCR job by intake:', error)
          throw error
        }

        ocrJob = data as OCRJob | null
      }

      if (!ocrJob) {
        console.log('[parse-lab-report-simple] OCR job not found')
        return new Response(
          JSON.stringify({
            status: 'ERROR',
            error: 'ocr_not_found',
            message: 'No OCR job found for the provided parameters'
          }),
          {
            status: 404,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' }
          }
        )
      }

      console.log('[parse-lab-report-simple] Found OCR job:', ocrJob.job_id)

    } catch (dbError) {
      console.error('[parse-lab-report-simple] Database error:', dbError)
      return new Response(
        JSON.stringify({
          status: 'ERROR',
          error: 'database_error',
          message: dbError instanceof Error ? dbError.message : 'Failed to load OCR job'
        }),
        {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      )
    }

    // Extract text from raw_response
    const extractedText = extractText(ocrJob.raw_response)
    
    if (!extractedText) {
      console.error('[parse-lab-report-simple] No text available in raw_response')
      return new Response(
        JSON.stringify({
          status: 'ERROR',
          error: 'no_text_available',
          message: 'No extractable text found in OCR response'
        }),
        {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      )
    }

    console.log('[parse-lab-report-simple] Extracted text length:', extractedText.length)

    // Parse the text
    const parsedTests = parseLabText(extractedText)
    console.log('[parse-lab-report-simple] Parsed tests count:', parsedTests.length)

    // Insert into parsing_results
    try {
      const { data: parsingResult, error: insertError } = await supabase
        .from('parsing_results')
        .insert({
          intake_id: ocrJob.intake_id,
          ocr_job_id: ocrJob.id,
          tests_extracted: parsedTests,
          test_count: parsedTests.length,
          low_confidence_count: 0,
          stats: {},
          status: 'COMPLETED',
          parsed_at: new Date().toISOString()
        })
        .select()
        .single()

      if (insertError) {
        console.error('[parse-lab-report-simple] Failed to insert parsing result:', insertError)
        throw new Error(`Database insert failed: ${insertError.message}`)
      }

      console.log('[parse-lab-report-simple] Parsing completed successfully')

      // Return success response
      return new Response(
        JSON.stringify({
          parsing_result_id: parsingResult.id,
          status: 'COMPLETED',
          test_count: parsedTests.length,
          tests_extracted: parsedTests
        }),
        {
          status: 200,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      )

    } catch (insertError) {
      console.error('[parse-lab-report-simple] Insert error:', insertError)
      return new Response(
        JSON.stringify({
          status: 'ERROR',
          error: 'insert_failed',
          message: insertError instanceof Error ? insertError.message : 'Failed to save parsing results'
        }),
        {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      )
    }

  } catch (error) {
    console.error('[parse-lab-report-simple] Unexpected error:', error)
    return new Response(
      JSON.stringify({
        status: 'ERROR',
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
