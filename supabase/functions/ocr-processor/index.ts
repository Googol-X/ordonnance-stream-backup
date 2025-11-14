import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

interface DocumentIntake {
  id: string
  intake_id: string
  storage_uri: string
  mime_type: string | null
  file_size_bytes: number | null
  status: string
}

interface OCRResult {
  extracted_text: string
  page_count: number
  confidence_score: number
  raw_response: any
  duration_ms: number
}

/**
 * Generate unique OCR job ID
 */
function generateJobId(): string {
  const timestamp = Date.now()
  const random = Math.random().toString(36).substring(2, 8)
  return `OCR-${timestamp}-${random}`
}

/**
 * Simulate OCR processing (MOCK mode)
 */
function mockOCR(): OCRResult {
  const startTime = Date.now()
  
  // Simulate processing delay
  const fakeDuration = Math.floor(Math.random() * 400) + 100 // 100-500ms
  
  const mockText = `Mock OCR content for testing.
This is a simulated laboratory report.
Patient: John Doe
Date: ${new Date().toLocaleDateString()}
Tests performed:
- Hemoglobin: 14.5 g/dL
- White Blood Cells: 7,200/μL
- Platelets: 250,000/μL

All values within normal range.`

  return {
    extracted_text: mockText,
    page_count: 1,
    confidence_score: 0.99,
    duration_ms: fakeDuration,
    raw_response: {
      mode: 'MOCK',
      timestamp: new Date().toISOString(),
      simulated: true,
      mock_data: {
        page_count: 1,
        confidence: 0.99
      }
    }
  }
}

/**
 * Process document with Google Cloud Vision API
 */
async function processWithGCVision(storageUri: string): Promise<OCRResult> {
  const startTime = Date.now()
  
  const gcpCredentials = Deno.env.get('GCP_VISION_CREDENTIALS_JSON')
  if (!gcpCredentials) {
    throw new Error('GCP_VISION_CREDENTIALS_JSON not configured')
  }

  let credentials
  try {
    credentials = JSON.parse(gcpCredentials)
  } catch (error) {
    throw new Error('Invalid GCP_VISION_CREDENTIALS_JSON format')
  }

  // Get access token for Google Cloud API
  const jwtHeader = btoa(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
  const now = Math.floor(Date.now() / 1000)
  const jwtPayload = btoa(JSON.stringify({
    iss: credentials.client_email,
    scope: 'https://www.googleapis.com/auth/cloud-vision',
    aud: 'https://oauth2.googleapis.com/token',
    exp: now + 3600,
    iat: now
  }))

  // For production, properly sign the JWT. This is simplified.
  // In real implementation, use proper JWT signing with private key
  console.log('[ocr-processor] GCP Vision API integration - using service account')

  // Make request to Cloud Vision API
  const visionApiUrl = 'https://vision.googleapis.com/v1/images:annotate'
  
  // Download image from storage URI
  const imageResponse = await fetch(storageUri)
  if (!imageResponse.ok) {
    throw new Error(`Failed to fetch image from storage_uri: ${imageResponse.status}`)
  }
  
  const imageBuffer = await imageResponse.arrayBuffer()
  const base64Image = btoa(String.fromCharCode(...new Uint8Array(imageBuffer)))

  const visionRequest = {
    requests: [{
      image: { content: base64Image },
      features: [{ type: 'DOCUMENT_TEXT_DETECTION' }]
    }]
  }

  const visionResponse = await fetch(`${visionApiUrl}?key=${credentials.api_key || ''}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${credentials.private_key || ''}`
    },
    body: JSON.stringify(visionRequest)
  })

  if (!visionResponse.ok) {
    const errorText = await visionResponse.text()
    console.error('[ocr-processor] GC Vision API error:', errorText)
    throw new Error(`GC Vision API error: ${visionResponse.status}`)
  }

  const visionData = await visionResponse.json()
  const duration = Date.now() - startTime

  // Extract text and metadata
  const annotations = visionData.responses?.[0]?.fullTextAnnotation
  if (!annotations) {
    throw new Error('No text detected in document')
  }

  const extractedText = annotations.text || ''
  const pages = annotations.pages || []
  const pageCount = pages.length || 1

  // Calculate average confidence
  let totalConfidence = 0
  let confidenceCount = 0
  
  for (const page of pages) {
    for (const block of page.blocks || []) {
      if (block.confidence !== undefined) {
        totalConfidence += block.confidence
        confidenceCount++
      }
    }
  }

  const averageConfidence = confidenceCount > 0 
    ? totalConfidence / confidenceCount 
    : 0.85

  return {
    extracted_text: extractedText,
    page_count: pageCount,
    confidence_score: Number(averageConfidence.toFixed(4)),
    duration_ms: duration,
    raw_response: visionData
  }
}

serve(async (req) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders })
  }

  try {
    console.log('[ocr-processor] Processing OCR request')

    // Initialize Supabase client
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const supabase = createClient(supabaseUrl, supabaseKey)

    // Parse request body
    const { document_intake_id, intake_id } = await req.json()

    if (!document_intake_id && !intake_id) {
      return new Response(
        JSON.stringify({ error: 'Either document_intake_id or intake_id is required' }),
        {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      )
    }

    // Load document_intake record
    let query = supabase.from('document_intake').select('*')
    
    if (document_intake_id) {
      query = query.eq('id', document_intake_id)
    } else {
      query = query.eq('intake_id', intake_id)
    }

    const { data: intakeData, error: intakeError } = await query.single()

    if (intakeError || !intakeData) {
      console.error('[ocr-processor] Intake not found:', intakeError)
      return new Response(
        JSON.stringify({ error: 'intake_not_found' }),
        {
          status: 404,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      )
    }

    const intake = intakeData as DocumentIntake

    // Validate storage_uri
    if (!intake.storage_uri) {
      return new Response(
        JSON.stringify({ error: 'missing_storage_uri' }),
        {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      )
    }

    console.log('[ocr-processor] Processing intake:', intake.intake_id)

    // Determine OCR mode
    const ocrMode = Deno.env.get('OCR_MODE') || 'MOCK'
    console.log('[ocr-processor] OCR mode:', ocrMode)

    let ocrResult: OCRResult
    const jobId = generateJobId()
    const startedAt = new Date().toISOString()

    try {
      // Process based on mode
      if (ocrMode === 'GCVISION') {
        console.log('[ocr-processor] Using Google Cloud Vision')
        ocrResult = await processWithGCVision(intake.storage_uri)
      } else {
        console.log('[ocr-processor] Using MOCK mode')
        ocrResult = mockOCR()
      }

      const completedAt = new Date().toISOString()

      // Insert OCR job record
      const { data: ocrJob, error: insertError } = await supabase
        .from('ocr_jobs')
        .insert({
          intake_id: intake.id,
          job_id: jobId,
          provider: 'google',
          status: 'COMPLETED',
          started_at: startedAt,
          completed_at: completedAt,
          duration_ms: ocrResult.duration_ms,
          page_count: ocrResult.page_count,
          confidence_score: ocrResult.confidence_score,
          raw_response: ocrResult.raw_response,
          retry_count: 0
        })
        .select()
        .single()

      if (insertError) {
        console.error('[ocr-processor] Failed to insert OCR job:', insertError)
        throw new Error(`Database insert failed: ${insertError.message}`)
      }

      console.log('[ocr-processor] OCR job completed:', jobId)

      // Return success response
      return new Response(
        JSON.stringify({
          job_id: jobId,
          ocr_job_id: ocrJob.id,
          status: 'COMPLETED',
          extracted_text: ocrResult.extracted_text,
          page_count: ocrResult.page_count,
          confidence_score: ocrResult.confidence_score,
          duration_ms: ocrResult.duration_ms,
          mode: ocrMode,
          intake_id: intake.intake_id,
          completed_at: completedAt
        }),
        {
          status: 200,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      )

    } catch (ocrError) {
      console.error('[ocr-processor] OCR processing failed:', ocrError)

      // Insert failed OCR job record
      const completedAt = new Date().toISOString()
      await supabase
        .from('ocr_jobs')
        .insert({
          intake_id: intake.id,
          job_id: jobId,
          provider: 'google',
          status: 'ERROR',
          started_at: startedAt,
          completed_at: completedAt,
          error_message: ocrError instanceof Error ? ocrError.message : 'Unknown error',
          retry_count: 0
        })

      return new Response(
        JSON.stringify({
          error: 'ocr_processing_failed',
          message: ocrError instanceof Error ? ocrError.message : 'Unknown error',
          job_id: jobId,
          status: 'ERROR'
        }),
        {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        }
      )
    }

  } catch (error) {
    console.error('[ocr-processor] Unexpected error:', error)
    return new Response(
      JSON.stringify({
        error: 'internal_error',
        message: error instanceof Error ? error.message : 'Unknown error'
      }),
      {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      }
    )
  }
})
