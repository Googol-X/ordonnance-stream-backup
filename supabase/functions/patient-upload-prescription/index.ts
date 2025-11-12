import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('authorization');
    if (!authHeader) {
      throw new Error('Missing authorization header');
    }

    // Client for user authentication (with user JWT)
    const supabaseAuth = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      {
        global: {
          headers: { Authorization: authHeader }
        }
      }
    );

    // Client for privileged operations (service role, bypasses RLS)
    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    // Verify user is authenticated
    const { data: { user }, error: authError } = await supabaseAuth.auth.getUser();
    if (authError || !user) {
      throw new Error('Unauthorized');
    }

    // Verify user has patient role
    const { data: roleData } = await supabaseAuth
      .from('user_roles')
      .select('role')
      .eq('user_id', user.id)
      .eq('role', 'patient')
      .maybeSingle();

    if (!roleData) {
      throw new Error('Only patients can upload prescriptions');
    }

    const { fileName, docId, email, telephone, consentement } = await req.json();

    if (!fileName || !docId) {
      throw new Error('Missing fileName or docId');
    }

    if (!email || !telephone) {
      throw new Error('Missing patient contact information');
    }

    const storageUri = `ordonnances/${fileName}`;

    // Create ingestion record with admin client (bypasses RLS)
    const { error: ingestionError } = await supabaseAdmin
      .from('ingestions')
      .insert({
        doc_id: docId,
        storage_uri: storageUri,
        status: 'PENDING',
        ocr_vendor: 'google',
      });

    if (ingestionError) throw ingestionError;

    // Create OCR placeholder for pipeline to fill
    const { error: ocrPlaceholderError } = await supabaseAdmin
      .from('ocr_payloads')
      .insert({
        doc_id: docId,
        payload_json: {
          status: 'pending',
          provider: 'google',
          message: 'OCR will be processed by pipeline'
        },
        created_at_utc: new Date().toISOString()
      });

    if (ocrPlaceholderError) {
      console.error('[patient-upload] Failed to create OCR placeholder:', ocrPlaceholderError);
      throw new Error('Failed to create OCR placeholder');
    }

    // Create document access with admin client (bypasses RLS)
    const { error: accessError } = await supabaseAdmin
      .from('document_access')
      .insert({
        doc_id: docId,
        user_id: user.id,
        access_type: 'review',
        role: 'review',
      });

    if (accessError) throw accessError;

    // Create intake source with admin client (bypasses RLS)
    const { error: intakeError } = await supabaseAdmin
      .from('intake_sources')
      .insert({
        doc_id: docId,
        source: 'manual_upload',
        storage_uri: storageUri,
        metadata_json: {
          uploaded_by: user.id,
          uploaded_at: new Date().toISOString(),
        }
      });

    if (intakeError) throw intakeError;

    // Check if patient exists by email, then update or insert
    const { data: existingPatient, error: checkError } = await supabaseAdmin
      .from('patients')
      .select('patient_id, email')
      .eq('email', email)
      .maybeSingle();

    if (checkError && checkError.code !== 'PGRST116') {
      console.error('[patient-upload] Failed to check existing patient:', checkError);
      throw checkError;
    }

    if (existingPatient) {
      // Update existing patient with new doc_id
      const { error: updateError } = await supabaseAdmin
        .from('patients')
        .update({
          doc_id: docId,
          telephone,
          consentement_notification: consentement,
          consentement_notification_history: [{
            timestamp: new Date().toISOString(),
            consentement: consentement,
            doc_id: docId
          }],
          updated_at_utc: new Date().toISOString()
        })
        .eq('patient_id', existingPatient.patient_id);

      if (updateError) {
        console.error('[patient-upload] Failed to update patient:', updateError);
        throw updateError;
      }
      console.log(`[patient-upload] Patient updated: ${email} with doc_id: ${docId}`);
    } else {
      // Insert new patient
      const { error: insertError } = await supabaseAdmin
        .from('patients')
        .insert({
          email,
          telephone,
          consentement_notification: consentement,
          doc_id: docId,
          consentement_notification_history: [{
            timestamp: new Date().toISOString(),
            consentement: consentement,
            doc_id: docId
          }]
        });

      if (insertError) {
        console.error('[patient-upload] Failed to insert patient:', insertError);
        throw insertError;
      }
      console.log(`[patient-upload] New patient created: ${email} with doc_id: ${docId}`);
    }

    console.log(`[patient-upload] Document ${docId} uploaded by user ${user.id}, patient contact: ${email}`);

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const internalKey = Deno.env.get("INTERNAL_API_KEY")!;

    // Trigger OCR and pipeline in background (non-blocking)
    console.log(`[patient-upload] Starting background OCR and pipeline for ${docId}`);
    
    // Launch OCR and pipeline asynchronously - don't wait for completion
    (async () => {
      try {
        console.log(`[patient-upload] Triggering OCR for ${docId}`);
        const ocrResponse = await fetch(`${supabaseUrl}/functions/v1/ocr-dispatcher`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`
          },
          body: JSON.stringify({ 
            doc_id: docId,
            storage_uri: storageUri,
            provider: 'google'
          }),
        });

        if (!ocrResponse.ok) {
          const ocrError = await ocrResponse.text();
          console.error(`[patient-upload] OCR failed for ${docId}:`, ocrError);
          
          // Update status to OCR_FAILED
          await supabaseAdmin
            .from('ingestions')
            .update({ status: 'OCR_FAILED' })
            .eq('doc_id', docId);
          
          return;
        }

        const ocrResult = await ocrResponse.json();
        console.log(`[patient-upload] OCR completed for ${docId}, confidence: ${ocrResult.confidence}`);

        // Then trigger pipeline
        const pipelineResponse = await fetch(`${supabaseUrl}/functions/v1/pipeline-orchestrator`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-internal-key": internalKey
          },
          body: JSON.stringify({ doc_id: docId }),
        });

        if (!pipelineResponse.ok) {
          console.error(`[patient-upload] Pipeline trigger failed for ${docId}`);
        }
      } catch (err) {
        console.error(`[patient-upload] Background processing error for ${docId}:`, err);
      }
    })();

    return new Response(
      JSON.stringify({ 
        success: true, 
        doc_id: docId,
        message: 'Document uploaded successfully'
      }),
      { 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200 
      }
    );
  } catch (error: any) {
    console.error('[patient-upload] Error:', error);
    return new Response(
      JSON.stringify({ 
        error: error.message || 'Upload failed',
        details: error.toString()
      }),
      { 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 400 
      }
    );
  }
});
