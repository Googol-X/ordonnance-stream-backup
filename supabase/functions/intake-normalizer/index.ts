import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.80.0";
import { z } from "https://deno.land/x/zod@v3.22.4/mod.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// Validation schemas for different intake sources
const CameraUploadSchema = z.object({
  source: z.literal('camera'),
  file: z.instanceof(File),
  patient_id: z.string().uuid().optional(),
  metadata: z.record(z.unknown()).optional(),
});

const ManualUploadSchema = z.object({
  source: z.literal('manual'),
  file: z.instanceof(File),
  patient_id: z.string().uuid().optional(),
  metadata: z.record(z.unknown()).optional(),
});

const EmailIntakeSchema = z.object({
  source: z.literal('email'),
  from_address: z.string().email(),
  subject: z.string().optional(),
  body: z.string().optional(),
  attachments: z.array(z.object({
    filename: z.string(),
    content_type: z.string(),
    size: z.number(),
    storage_path: z.string(),
  })),
  patient_id: z.string().uuid().optional(),
  metadata: z.record(z.unknown()).optional(),
});

const WhatsAppIntakeSchema = z.object({
  source: z.literal('whatsapp'),
  from_number: z.string(),
  message_sid: z.string().optional(),
  media_url: z.string().url().optional(),
  media_content_type: z.string().optional(),
  patient_id: z.string().uuid().optional(),
  metadata: z.record(z.unknown()).optional(),
});

interface NormalizedIntake {
  intake_id: string;
  source_type: string;
  source_metadata: Record<string, unknown>;
  patient_id?: string;
  storage_uri: string;
  file_size_bytes?: number;
  mime_type?: string;
  original_filename?: string;
}

/**
 * Generate unique intake ID with prefix
 */
function generateIntakeId(source: string): string {
  const timestamp = Date.now();
  const random = Math.random().toString(36).substring(2, 8);
  return `INTAKE-${source.toUpperCase()}-${timestamp}-${random}`;
}

/**
 * Upload file to Supabase Storage
 */
async function uploadToStorage(
  supabase: any,
  file: File,
  intakeId: string
): Promise<{ path: string; publicUrl: string }> {
  const timestamp = Date.now();
  const sanitizedFilename = file.name.replace(/[^a-zA-Z0-9.-]/g, '_');
  const storagePath = `intakes/${intakeId}/${timestamp}-${sanitizedFilename}`;

  const { data, error } = await supabase.storage
    .from('ordonnances')
    .upload(storagePath, file, {
      contentType: file.type,
      upsert: false,
    });

  if (error) {
    console.error('[intake-normalizer] Storage upload error:', error);
    throw new Error(`Storage upload failed: ${error.message}`);
  }

  const { data: { publicUrl } } = supabase.storage
    .from('ordonnances')
    .getPublicUrl(storagePath);

  return { path: storagePath, publicUrl };
}

/**
 * Handle camera upload
 */
async function handleCameraUpload(
  supabase: any,
  formData: FormData
): Promise<NormalizedIntake> {
  const file = formData.get('file') as File;
  const patientId = formData.get('patient_id') as string | null;
  const metadataStr = formData.get('metadata') as string | null;

  if (!file) {
    throw new Error('No file provided');
  }

  const intakeId = generateIntakeId('camera');
  const { path, publicUrl } = await uploadToStorage(supabase, file, intakeId);

  const metadata = metadataStr ? JSON.parse(metadataStr) : {};

  return {
    intake_id: intakeId,
    source_type: 'camera',
    source_metadata: {
      ...metadata,
      captured_at: new Date().toISOString(),
    },
    patient_id: patientId || undefined,
    storage_uri: publicUrl,
    file_size_bytes: file.size,
    mime_type: file.type,
    original_filename: file.name,
  };
}

/**
 * Handle manual upload
 */
async function handleManualUpload(
  supabase: any,
  formData: FormData
): Promise<NormalizedIntake> {
  const file = formData.get('file') as File;
  const patientId = formData.get('patient_id') as string | null;
  const metadataStr = formData.get('metadata') as string | null;

  if (!file) {
    throw new Error('No file provided');
  }

  const intakeId = generateIntakeId('manual');
  const { path, publicUrl } = await uploadToStorage(supabase, file, intakeId);

  const metadata = metadataStr ? JSON.parse(metadataStr) : {};

  return {
    intake_id: intakeId,
    source_type: 'upload',
    source_metadata: {
      ...metadata,
      uploaded_at: new Date().toISOString(),
    },
    patient_id: patientId || undefined,
    storage_uri: publicUrl,
    file_size_bytes: file.size,
    mime_type: file.type,
    original_filename: file.name,
  };
}

/**
 * Handle email intake
 */
async function handleEmailIntake(
  supabase: any,
  payload: any
): Promise<NormalizedIntake> {
  const validated = EmailIntakeSchema.parse(payload);
  const intakeId = generateIntakeId('email');

  // Use first attachment as primary document
  if (validated.attachments.length === 0) {
    throw new Error('No attachments in email');
  }

  const primaryAttachment = validated.attachments[0];

  return {
    intake_id: intakeId,
    source_type: 'email',
    source_metadata: {
      from_address: validated.from_address,
      subject: validated.subject,
      body: validated.body,
      attachment_count: validated.attachments.length,
      received_at: new Date().toISOString(),
      ...validated.metadata,
    },
    patient_id: validated.patient_id,
    storage_uri: primaryAttachment.storage_path,
    file_size_bytes: primaryAttachment.size,
    mime_type: primaryAttachment.content_type,
    original_filename: primaryAttachment.filename,
  };
}

/**
 * Handle WhatsApp intake
 */
async function handleWhatsAppIntake(
  supabase: any,
  payload: any
): Promise<NormalizedIntake> {
  const validated = WhatsAppIntakeSchema.parse(payload);
  const intakeId = generateIntakeId('whatsapp');

  if (!validated.media_url) {
    throw new Error('No media URL in WhatsApp message');
  }

  return {
    intake_id: intakeId,
    source_type: 'whatsapp',
    source_metadata: {
      from_number: validated.from_number,
      message_sid: validated.message_sid,
      media_content_type: validated.media_content_type,
      received_at: new Date().toISOString(),
      ...validated.metadata,
    },
    patient_id: validated.patient_id,
    storage_uri: validated.media_url,
    mime_type: validated.media_content_type,
  };
}

/**
 * Insert normalized intake into database
 */
async function insertIntake(
  supabase: any,
  intake: NormalizedIntake
): Promise<void> {
  const { error } = await supabase
    .from('document_intake')
    .insert({
      intake_id: intake.intake_id,
      source_type: intake.source_type,
      source_metadata: intake.source_metadata,
      patient_id: intake.patient_id,
      storage_uri: intake.storage_uri,
      file_size_bytes: intake.file_size_bytes,
      mime_type: intake.mime_type,
      original_filename: intake.original_filename,
      status: 'RECEIVED',
      received_at: new Date().toISOString(),
    });

  if (error) {
    console.error('[intake-normalizer] Database insert error:', error);
    throw new Error(`Failed to insert intake: ${error.message}`);
  }
}

serve(async (req) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    console.log('[intake-normalizer] Processing request:', req.method);

    // Initialize Supabase client
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    let normalizedIntake: NormalizedIntake;

    // Determine content type and route accordingly
    const contentType = req.headers.get('content-type') || '';

    if (contentType.includes('multipart/form-data')) {
      // Handle file upload (camera or manual)
      const formData = await req.formData();
      const source = formData.get('source') as string;

      if (source === 'camera') {
        console.log('[intake-normalizer] Processing camera upload');
        normalizedIntake = await handleCameraUpload(supabase, formData);
      } else if (source === 'manual' || !source) {
        console.log('[intake-normalizer] Processing manual upload');
        normalizedIntake = await handleManualUpload(supabase, formData);
      } else {
        throw new Error(`Unknown source type: ${source}`);
      }
    } else if (contentType.includes('application/json')) {
      // Handle JSON payloads (email, whatsapp)
      const payload = await req.json();

      if (payload.source === 'email') {
        console.log('[intake-normalizer] Processing email intake');
        normalizedIntake = await handleEmailIntake(supabase, payload);
      } else if (payload.source === 'whatsapp') {
        console.log('[intake-normalizer] Processing WhatsApp intake');
        normalizedIntake = await handleWhatsAppIntake(supabase, payload);
      } else {
        throw new Error(`Unknown source type: ${payload.source}`);
      }
    } else {
      throw new Error(`Unsupported content type: ${contentType}`);
    }

    // Insert into database
    await insertIntake(supabase, normalizedIntake);

    console.log('[intake-normalizer] Successfully normalized intake:', normalizedIntake.intake_id);

    // Return standardized response
    return new Response(
      JSON.stringify({
        intake_id: normalizedIntake.intake_id,
        source_channel: normalizedIntake.source_type,
        file_url: normalizedIntake.storage_uri,
        status: 'RECEIVED',
        received_at: new Date().toISOString(),
      }),
      {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  } catch (error) {
    console.error('[intake-normalizer] Error:', error);

    return new Response(
      JSON.stringify({
        error: error instanceof Error ? error.message : 'Unknown error',
        details: error instanceof Error ? error.stack : undefined,
      }),
      {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  }
});
