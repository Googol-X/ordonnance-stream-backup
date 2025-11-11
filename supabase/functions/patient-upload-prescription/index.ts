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

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
      {
        global: {
          headers: { Authorization: authHeader }
        }
      }
    );

    // Verify user is authenticated
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      throw new Error('Unauthorized');
    }

    // Verify user has patient role
    const { data: roleData } = await supabase
      .from('user_roles')
      .select('role')
      .eq('user_id', user.id)
      .eq('role', 'patient')
      .maybeSingle();

    if (!roleData) {
      throw new Error('Only patients can upload prescriptions');
    }

    const { fileName, docId } = await req.json();

    if (!fileName || !docId) {
      throw new Error('Missing fileName or docId');
    }

    const storageUri = `ordonnances/${fileName}`;

    // Create ingestion record with service role
    const { error: ingestionError } = await supabase
      .from('ingestions')
      .insert({
        doc_id: docId,
        storage_uri: storageUri,
        status: 'PENDING',
        ocr_vendor: 'pending',
        user_id: user.id,
      });

    if (ingestionError) throw ingestionError;

    // Create document access
    const { error: accessError } = await supabase
      .from('document_access')
      .insert({
        doc_id: docId,
        user_id: user.id,
        access_type: 'review',
        role: 'patient',
      });

    if (accessError) throw accessError;

    // Create intake source
    const { error: intakeError } = await supabase
      .from('intake_sources')
      .insert({
        doc_id: docId,
        source: 'patient_upload',
        storage_uri: storageUri,
        metadata_json: {
          uploaded_by: user.id,
          uploaded_at: new Date().toISOString(),
        }
      });

    if (intakeError) throw intakeError;

    console.log(`[patient-upload] Document ${docId} uploaded by user ${user.id}`);

    // Trigger pipeline in background
    supabase.functions.invoke('pipeline-orchestrator', {
      body: { doc_id: docId },
    }).catch(err => {
      console.error(`[patient-upload] Pipeline trigger failed for ${docId}:`, err);
    });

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
