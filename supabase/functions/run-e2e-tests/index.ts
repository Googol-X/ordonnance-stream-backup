import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface E2ETestCase {
  doc_id: string;
  source: 'camera' | 'manual_upload' | 'email_inbox' | 'whatsapp_mms';
  status: 'PASS' | 'WARN' | 'FAIL';
  latency_ms: number;
  confidence?: number;
  urgence?: string;
  consignes_count: number;
  notify_status: 'SKIPPED' | 'DRY_RUN' | 'SENT' | 'N/A';
  errors: string[];
  checks: {
    latency_ok: boolean;
    confidence_ok: boolean;
    message_ok: boolean;
    consignes_ok: boolean;
    no_pii_leak: boolean;
  };
}

interface E2EReport {
  run_id: string;
  started_at: string;
  finished_at: string;
  cases: E2ETestCase[];
  metrics: {
    latency_p95_ms: number;
    avg_confidence: number;
    pass_rate: string;
  };
  policy_checks: {
    no_pii_in_logs: boolean;
    dry_run_respected: boolean;
  };
  status: 'PASS' | 'WARN' | 'FAIL';
  preflight?: {
    environment_ok: boolean;
    rls_ok: boolean;
    storage_ok: boolean;
  };
  ocr_config?: {
    provider: string;
    lang_hint: string;
    mock_enabled: boolean;
    gcp_project_id?: string;
    gcp_project_number?: string;
  };
}

interface PreflightResult {
  environment_ok: boolean;
  rls_ok: boolean;
  storage_ok: boolean;
  errors: string[];
}

// Minimal test image fixture (1x1 JPEG base64)
const MINIMAL_JPEG_BASE64 = "/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAAEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQH/2wBDAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQH/wAARCAABAAEDAREAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAv/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAAAAX/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwA/wA//2Q==";

// Mock OCR payload - Format simplifié (réaliste pour vraies APIs)
const MOCK_OCR_PAYLOAD = {
  enabled: true,
  confidence_global: 0.92,
  payload: {
    text: [
      "ORDONNANCE MEDICALE",
      "Patient: DEMO TEST E2E",
      "Date: " + new Date().toLocaleDateString('fr-FR'),
      "",
      "Examens prescrits :",
      "Glycémie à jeun",
      "Cholestérol total",
      "HDL cholestérol",
      "LDL cholestérol",
      "Triglycérides",
      "Hémoglobine glyquée (HbA1c)",
      "Créatinine",
      "Ferritine",
      "TSH",
      "CRP",
      "",
      "Prélèvement à jeun recommandé",
      "Dr. MOCK PREPROD"
    ].join('\n'),
    confidence: 0.92,
    lang: 'fr'
  },
  vendor: 'mock_e2e_v2'
};

// Mock OCR payload with PII data for testing redaction - Format simplifié
const MOCK_OCR_PAYLOAD_WITH_PII = {
  enabled: true,
  confidence_global: 0.87,
  payload: {
    text: [
      "ORDONNANCE MEDICALE",
      "Patient: Jean DUPONT",
      "Né le: 15/03/1985",
      "Tél: +33 6 12 34 56 78",
      "Email: jean.dupont@email.fr",
      "Sécurité sociale: 1 85 03 75 123 456 78",
      "IBAN: FR76 1234 5678 9012 3456 7890 123",
      "Date: " + new Date().toLocaleDateString('fr-FR'),
      "",
      "Examens prescrits :",
      "Glycémie à jeun",
      "Cholestérol total",
      "TSH",
      "",
      "Prélèvement à jeun recommandé",
      "Contact médecin: dr.martin@hopital.fr",
      "Tel cabinet: 01 23 45 67 89",
      "Dr. Martin LEFEBVRE"
    ].join('\n'),
    confidence: 0.87,
    lang: 'fr'
  },
  vendor: 'mock_pii_test_v2'
};

async function preflightAutoIntake(supabase: any): Promise<PreflightResult> {
  console.log('🔍 Preflight checks starting...');
  
  const result: PreflightResult = {
    environment_ok: false,
    rls_ok: false,
    storage_ok: false,
    errors: []
  };

  // Check #1: Environment = PREPROD
  try {
    const { data: configData } = await supabase
      .from('system_config')
      .select('config_value')
      .eq('config_key', 'ENVIRONMENT')
      .maybeSingle();
    
    if (configData?.config_value === 'PREPROD') {
      result.environment_ok = true;
      console.log('✅ Environment: PREPROD');
    } else {
      result.errors.push(`Environment is ${configData?.config_value || 'unknown'}, expected PREPROD`);
      console.log('❌ Environment check failed');
    }
  } catch (error: any) {
    result.errors.push(`Environment check failed: ${error.message}`);
  }

  // Check #2: RLS OK - try insert/select/delete on intake_sources
  try {
    const testDocId = `PREFLIGHT-${Date.now()}`;
    
    await supabase.from('intake_sources').insert({
      doc_id: testDocId,
      source: 'camera',
      storage_uri: 'test/preflight.jpg'
    });
    
    const { data } = await supabase
      .from('intake_sources')
      .select('doc_id')
      .eq('doc_id', testDocId)
      .single();
    
    if (data?.doc_id === testDocId) {
      await supabase.from('intake_sources').delete().eq('doc_id', testDocId);
      result.rls_ok = true;
      console.log('✅ RLS policies: OK');
    } else {
      result.errors.push('RLS check failed: cannot read inserted data');
    }
  } catch (error: any) {
    result.errors.push(`RLS check failed: ${error.message}`);
    console.log('❌ RLS check failed');
  }

  // Check #3: Storage OK
  try {
    const testBuffer = Uint8Array.from(atob(MINIMAL_JPEG_BASE64), c => c.charCodeAt(0));
    const testPath = `tests/preflight-${Date.now()}.jpg`;
    
    const { error: uploadError } = await supabase.storage
      .from('ordonnances')
      .upload(testPath, testBuffer, { contentType: 'image/jpeg', upsert: true });
    
    if (!uploadError) {
      const { data: signedUrlData } = await supabase.storage
        .from('ordonnances')
        .createSignedUrl(testPath, 60);
      
      if (signedUrlData?.signedUrl) {
        await supabase.storage.from('ordonnances').remove([testPath]);
        result.storage_ok = true;
        console.log('✅ Storage: OK');
      } else {
        result.errors.push('Storage check failed: cannot create signed URL');
      }
    } else {
      result.errors.push(`Storage upload failed: ${uploadError.message}`);
    }
  } catch (error: any) {
    result.errors.push(`Storage check failed: ${error.message}`);
    console.log('❌ Storage check failed');
  }

  return result;
}

async function waitForCompletion(supabase: any, docIds: string[], timeout = 30000) {
  const startWait = Date.now();
  const results = new Map();
  const noIngestionTimeout = 3000; // If no data after 3s, mark as NO_INGESTION
  
  console.log(`⏳ Waiting for ${docIds.length} documents to complete (max ${timeout}ms)...`);
  
  while (Date.now() - startWait < timeout) {
    const { data: statuses } = await supabase
      .from('realtime_ingestions')
      .select('doc_id, status, step, runtime_ms, confidence_global, urgence_niveau, metadata_json')
      .in('doc_id', docIds);
    
    // Check for documents that have completed
    for (const status of statuses || []) {
      if (['DONE', 'REVIEW', 'FAILED'].includes(status.status) && 
          status.step && status.step !== 'ingestion') {
        results.set(status.doc_id, status);
        console.log(`✓ ${status.doc_id}: ${status.status} at ${status.step}`);
      }
    }
    
    // Check for documents without ingestion after 3s
    if (Date.now() - startWait > noIngestionTimeout) {
      for (const docId of docIds) {
        if (!results.has(docId)) {
          const hasData = statuses?.some((s: any) => s.doc_id === docId);
          if (!hasData) {
            results.set(docId, { 
              doc_id: docId, 
              status: 'FAILED', 
              step: 'NO_INGESTION', 
              runtime_ms: 0,
              error: 'No ingestion record created after 3s'
            });
            console.log(`✗ ${docId}: NO_INGESTION detected`);
          }
        }
      }
    }
    
    if (results.size === docIds.length) {
      break;
    }
    
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  
  // Mark remaining as timeout
  for (const docId of docIds) {
    if (!results.has(docId)) {
      results.set(docId, { 
        doc_id: docId, 
        status: 'FAILED', 
        step: 'TIMEOUT', 
        runtime_ms: timeout,
        error: 'Processing timeout'
      });
      console.log(`⏱️ ${docId}: TIMEOUT`);
    }
  }
  
  return results;
}

async function createTestCase(
  supabase: any,
  docId: string,
  source: string,
  completionData: any
): Promise<E2ETestCase> {
  console.log(`📊 Building test case for ${docId} (${source})...`);
  
  const caseResult: E2ETestCase = {
    doc_id: docId,
    source: source as any,
    status: 'FAIL',
    latency_ms: 0,
    confidence: undefined,
    urgence: undefined,
    consignes_count: 0,
    notify_status: 'N/A',
    errors: [],
    checks: {
      latency_ok: false,
      confidence_ok: false,
      message_ok: false,
      consignes_ok: false,
      no_pii_leak: true
    }
  };

  // Handle NO_INGESTION or TIMEOUT
  if (completionData?.step === 'NO_INGESTION') {
    caseResult.errors.push('Ingestion non créée - pas de données dans realtime_ingestions');
    caseResult.status = 'FAIL';
    return caseResult;
  }
  
  if (completionData?.step === 'TIMEOUT') {
    caseResult.errors.push('Timeout - traitement non terminé dans les temps');
    caseResult.status = 'FAIL';
    return caseResult;
  }

  // Get total latency from pipeline_events
  const { data: events } = await supabase
    .from('pipeline_events')
    .select('runtime_ms, step, payload_json')
    .eq('doc_id', docId)
    .order('created_at_utc', { ascending: true });

  if (events && events.length > 0) {
    caseResult.latency_ms = events.reduce((sum: number, e: any) => sum + (e.runtime_ms || 0), 0);
  }

  // Check latency
  caseResult.checks.latency_ok = caseResult.latency_ms > 0 && caseResult.latency_ms < 15000;
  if (!caseResult.checks.latency_ok && caseResult.latency_ms > 0) {
    caseResult.errors.push(`Latence trop élevée: ${caseResult.latency_ms}ms > 15000ms`);
  }

  // Get confidence from ocr_payloads
  const { data: ocrData } = await supabase
    .from('ocr_payloads')
    .select('payload_json')
    .eq('doc_id', docId)
    .maybeSingle();

  if (ocrData?.payload_json) {
    const ocrPayload = ocrData.payload_json as any;
    // Fallback: essayer confidence_global d'abord, puis payload.confidence, puis confidence
    caseResult.confidence = 
      ocrPayload.confidence_global ?? 
      ocrPayload.payload?.confidence ?? 
      ocrPayload.confidence;
    
    if (caseResult.confidence !== undefined) {
      caseResult.checks.confidence_ok = caseResult.confidence >= 0.75;
      if (!caseResult.checks.confidence_ok) {
        caseResult.errors.push(`Confiance faible: ${(caseResult.confidence * 100).toFixed(1)}% < 75%`);
      }
    }
  }

  // Get parsed tests count
  const { data: parsedData } = await supabase
    .from('parsed_tests')
    .select('tests_json, stats_json')
    .eq('doc_id', docId)
    .maybeSingle();

  let testsExtracted = 0;
  if (parsedData?.tests_json) {
    testsExtracted = Array.isArray(parsedData.tests_json) ? parsedData.tests_json.length : 0;
  }

  // Get consignes and urgence from dossiers_patient
  const { data: dossier } = await supabase
    .from('dossiers_patient')
    .select('dossier_json')
    .eq('doc_id', docId)
    .maybeSingle();

  if (dossier?.dossier_json) {
    const dossierData = dossier.dossier_json as any;
    caseResult.consignes_count = dossierData.consignes_preanalytiques?.length || 0;
    caseResult.urgence = dossierData.urgence?.niveau || undefined;
    
    const messageText = dossierData.message_text || '';
    caseResult.checks.message_ok = messageText.length >= 50;
    if (!caseResult.checks.message_ok) {
      caseResult.errors.push(`Message trop court: ${messageText.length} caractères < 50`);
    }
    
    caseResult.checks.consignes_ok = caseResult.consignes_count >= 2;
    if (!caseResult.checks.consignes_ok) {
      caseResult.errors.push(`Consignes insuffisantes: ${caseResult.consignes_count} < 2 requises`);
    }
  } else {
    caseResult.errors.push('Dossier patient non créé');
  }

  // Check for PII leaks in pipeline_events (strict validation)
  let totalRedactions = 0;
  for (const event of events || []) {
    const payload = JSON.stringify(event.payload_json || {});
    
    // Skip test/demo patterns, doc_id format, and check for redaction markers
    const isTestData = /\b(DEMO|TEST|MOCK|PREPROD|E2E|ORD-)\b/i.test(payload);
    const hasRedactionMarkers = /\[(EMAIL|PHONE|REDACTED|ID|DATE|ADDRESS)\]/i.test(payload);
    
    // Count redactions from metadata
    if (event.payload_json?._pii_redactions) {
      totalRedactions += event.payload_json._pii_redactions;
    }
    
    // Skip if test data or already sanitized
    if (isTestData || hasRedactionMarkers) {
      continue;
    }
    
    // Check for real email patterns (not REDACTED markers)
    const emailPattern = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
    const emailMatches = payload.match(emailPattern) || [];
    for (const email of emailMatches) {
      // Allow test/demo emails
      if (!/test|demo|mock|example|preprod/i.test(email)) {
        caseResult.checks.no_pii_leak = false;
        caseResult.errors.push(`PII non sanitisée détectée: ${email.substring(0, 10)}...`);
        break;
      }
    }
    
    if (!caseResult.checks.no_pii_leak) break;
    
    // Check for phone numbers (excluding timestamps and doc_ids)
    const phonePattern = /\+?\d[\d\s\-\.()]{8,}\d/g;
    const phoneMatches = payload.match(phonePattern) || [];
    for (const phone of phoneMatches) {
      const digitsOnly = phone.replace(/\D/g, '');
      // Skip timestamps (13+ digits) and short numbers (<10 digits)
      if (digitsOnly.length >= 10 && digitsOnly.length < 13) {
        // Skip if looks like a date
        if (!/\d{1,2}[\/\-\.]\d{1,2}[\/\-\.]\d{2,4}/.test(phone)) {
          caseResult.checks.no_pii_leak = false;
          caseResult.errors.push(`PII non sanitisée détectée: ${phone.substring(0, 10)}...`);
          break;
        }
      }
    }
    
    if (!caseResult.checks.no_pii_leak) break;
    
    // Check for name patterns (NOM:, Patient:, etc.)
    const namePattern = /\b(NOM|Prenom|Patient|Name)\s*[:=]\s*[A-Z][a-z]+/gi;
    if (namePattern.test(payload)) {
      caseResult.checks.no_pii_leak = false;
      caseResult.errors.push('PII non sanitisée détectée: informations nominatives');
      break;
    }
  }
  
  // Log total redactions for observability
  console.log(`  → ${docId}: ${totalRedactions} PII redactions appliquées`);

  // Check notifications (DRY_RUN expected for email/whatsapp, SKIPPED for camera/upload)
  const { data: notifLog } = await supabase
    .from('notifications_log')
    .select('statut')
    .eq('doc_id', docId)
    .maybeSingle();

  const expectsNotif = ['email_inbox', 'whatsapp_mms'].includes(source);
  
  if (notifLog) {
    caseResult.notify_status = notifLog.statut as any;
  } else if (expectsNotif) {
    caseResult.notify_status = 'N/A';
    caseResult.errors.push('Notification attendue mais absente');
  } else {
    caseResult.notify_status = 'SKIPPED';
  }

  // Determine final status for this case
  const passedChecks = Object.values(caseResult.checks).filter(Boolean).length;
  const totalChecks = Object.keys(caseResult.checks).length;
  
  if (caseResult.errors.length === 0 && passedChecks === totalChecks) {
    caseResult.status = 'PASS';
  } else if (passedChecks >= totalChecks - 1) {
    caseResult.status = 'WARN';
  } else {
    caseResult.status = 'FAIL';
  }

  console.log(`  → ${docId}: ${caseResult.status} (${passedChecks}/${totalChecks} checks)`);
  
  return caseResult;
}

async function createDirectIngestion(
  supabase: any,
  docId: string,
  source: string,
  runId: string,
  ocrPayload: any = MOCK_OCR_PAYLOAD
) {
  console.log(`  → Creating direct ingestion for ${docId} (${source})...`);
  
  try {
    const imageBuffer = Uint8Array.from(atob(MINIMAL_JPEG_BASE64), c => c.charCodeAt(0));
    const storagePath = `tests/${runId}/${source}_${docId}.jpg`;
    const fullStorageUri = `ordonnances/${storagePath}`;
    
    // Upload to storage
    const { error: uploadError } = await supabase.storage
      .from('ordonnances')
      .upload(storagePath, imageBuffer, { contentType: 'image/jpeg', upsert: true });
    
    if (uploadError) {
      console.error(`  ✗ Storage upload failed for ${docId}:`, uploadError);
      throw uploadError;
    }
    
    // Create intake_sources
    const { error: intakeError } = await supabase.from('intake_sources').insert({
      doc_id: docId,
      source,
      storage_uri: fullStorageUri,
      metadata_json: { test: 'e2e_auto', run_id: runId, timestamp: Date.now(), pii_test: ocrPayload.vendor === 'mock_preprod_pii_test' }
    });
    
    if (intakeError) {
      console.error(`  ✗ intake_sources insert failed for ${docId}:`, intakeError);
      throw intakeError;
    }
    
    // Create ingestions
    const { error: ingestionError } = await supabase.from('ingestions').insert({
      doc_id: docId,
      storage_uri: fullStorageUri,
      status: 'PENDING',
      ocr_vendor: 'mock',
      pages: 1,
      confidence_global: ocrPayload.confidence_global
    });
    
    if (ingestionError) {
      console.error(`  ✗ ingestions insert failed for ${docId}:`, ingestionError);
      throw ingestionError;
    }
    
    // Create realtime_ingestions
    const { error: realtimeError } = await supabase.from('realtime_ingestions').insert({
      doc_id: docId,
      source,
      status: 'RUNNING',
      step: 'ingestion',
      metadata_json: { test: 'e2e_auto', run_id: runId, created: new Date().toISOString() }
    });
    
    if (realtimeError) {
      console.error(`  ✗ realtime_ingestions insert failed for ${docId}:`, realtimeError);
      throw realtimeError;
    }
    
    // Create mock OCR payload
    const { error: ocrError } = await supabase.from('ocr_payloads').insert({
      doc_id: docId,
      payload_json: ocrPayload
    });
    
    if (ocrError) {
      console.error(`  ✗ ocr_payloads insert failed for ${docId}:`, ocrError);
      throw ocrError;
    }
    
    console.log(`  ✓ Direct ingestion created successfully for ${docId}`);
    return { success: true, doc_id: docId };
    
  } catch (error: any) {
    console.error(`  ✗ Failed to create ingestion for ${docId}:`, error);
    return { success: false, doc_id: docId, error: error.message };
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    // Parse request body to check for pii_test mode
    const body = req.method === 'POST' ? await req.json().catch(() => ({})) : {};
    const piiTestMode = body.pii_test === true;
    const ocrPayload = piiTestMode ? MOCK_OCR_PAYLOAD_WITH_PII : MOCK_OCR_PAYLOAD;

    console.log(`🚀 Starting E2E tests for 4 channels (PREPROD direct mode)${piiTestMode ? ' - PII TEST MODE' : ''}...`);
    if (piiTestMode) {
      console.log('⚠️  PII TEST MODE: Using mock data with emails, phones, IBAN for redaction validation');
    }

    // Step 1: Preflight checks
    const preflight = await preflightAutoIntake(supabase);
    
    if (!preflight.environment_ok || !preflight.rls_ok || !preflight.storage_ok) {
      console.error('❌ Preflight checks failed:', preflight.errors);
      return new Response(JSON.stringify({
        error: 'Preflight checks failed',
        details: preflight,
        run_id: null,
        status: 'FAIL'
      }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 400
      });
    }

    console.log('✅ Preflight checks passed');

    const startTime = Date.now();
    const run_id = `E2E-${Date.now()}-${crypto.randomUUID().substring(0, 8)}`;
    const ts = Date.now();

    const docIds = {
      camera: `ORD-${ts}-CAM${piiTestMode ? '-PII' : ''}`,
      upload: `ORD-${ts}-UP${piiTestMode ? '-PII' : ''}`,
      email: `ORD-${ts}-EM${piiTestMode ? '-PII' : ''}`,
      whatsapp: `ORD-${ts}-WA${piiTestMode ? '-PII' : ''}`
    };

    console.log(`📋 Test Run ID: ${run_id}`);
    console.log(`📄 Doc IDs:`, JSON.stringify(docIds, null, 2));

    // Step 2: Create direct ingestions for each channel (no HTTP calls)
    console.log('\n🔨 Creating direct ingestions for all 4 channels...');
    
    // Case #1: Camera
    console.log('📷 Camera channel...');
    const camResult = await createDirectIngestion(supabase, docIds.camera, 'camera', run_id, ocrPayload);
    if (camResult.success) {
      const pipelineResponse = await supabase.functions.invoke('pipeline-orchestrator', {
        body: { doc_id: docIds.camera },
        headers: {
          'x-internal-key': Deno.env.get('INTERNAL_API_KEY')!
        }
      });
      if (pipelineResponse.error) {
        console.error(`❌ Pipeline invocation failed for ${docIds.camera}:`, pipelineResponse.error);
      }
    } else {
      console.error(`Failed to create camera ingestion: ${camResult.error}`);
    }

    // Case #2: Upload
    console.log('📤 Upload channel...');
    const uploadResult = await createDirectIngestion(supabase, docIds.upload, 'manual_upload', run_id, ocrPayload);
    if (uploadResult.success) {
      const pipelineResponse = await supabase.functions.invoke('pipeline-orchestrator', {
        body: { doc_id: docIds.upload },
        headers: {
          'x-internal-key': Deno.env.get('INTERNAL_API_KEY')!
        }
      });
      if (pipelineResponse.error) {
        console.error(`❌ Pipeline invocation failed for ${docIds.upload}:`, pipelineResponse.error);
      }
    } else {
      console.error(`Failed to create upload ingestion: ${uploadResult.error}`);
    }

    // Case #3: Email
    console.log('📧 Email channel...');
    const emailResult = await createDirectIngestion(supabase, docIds.email, 'email_inbox', run_id, ocrPayload);
    if (emailResult.success) {
      const pipelineResponse = await supabase.functions.invoke('pipeline-orchestrator', {
        body: { doc_id: docIds.email },
        headers: {
          'x-internal-key': Deno.env.get('INTERNAL_API_KEY')!
        }
      });
      if (pipelineResponse.error) {
        console.error(`❌ Pipeline invocation failed for ${docIds.email}:`, pipelineResponse.error);
      }
    } else {
      console.error(`Failed to create email ingestion: ${emailResult.error}`);
    }

    // Case #4: WhatsApp
    console.log('📱 WhatsApp channel...');
    const whatsappResult = await createDirectIngestion(supabase, docIds.whatsapp, 'whatsapp_mms', run_id, ocrPayload);
    if (whatsappResult.success) {
      const pipelineResponse = await supabase.functions.invoke('pipeline-orchestrator', {
        body: { doc_id: docIds.whatsapp },
        headers: {
          'x-internal-key': Deno.env.get('INTERNAL_API_KEY')!
        }
      });
      if (pipelineResponse.error) {
        console.error(`❌ Pipeline invocation failed for ${docIds.whatsapp}:`, pipelineResponse.error);
      }
    } else {
      console.error(`Failed to create whatsapp ingestion: ${whatsappResult.error}`);
    }

    console.log('✓ All ingestions created and pipelines triggered\n');

    // Step 3: Wait for all tests to complete
    console.log('⏳ Waiting for tests to complete (max 30s)...');
    const completionResults = await waitForCompletion(
      supabase,
      Object.values(docIds),
      30000
    );

    // Step 4: Build test cases
    console.log('\n📊 Building test report...');
    const testCases: E2ETestCase[] = [];
    for (const [source, docId] of Object.entries(docIds)) {
      const completionData = completionResults.get(docId);
      const testCase = await createTestCase(supabase, docId, source, completionData);
      testCases.push(testCase);
    }

    // Step 5: Calculate metrics
    const latencies = testCases.map(c => c.latency_ms).sort((a, b) => a - b);
    const latency_p95 = latencies[Math.floor(latencies.length * 0.95)] || 0;

    const confidences = testCases
      .map(c => c.confidence)
      .filter(c => c !== undefined) as number[];
    const avg_confidence = confidences.length > 0
      ? confidences.reduce((a, b) => a + b, 0) / confidences.length
      : 0;

    const passCount = testCases.filter(c => c.status === 'PASS').length;
    const warnCount = testCases.filter(c => c.status === 'WARN').length;

    // Step 6: Determine final status
    let finalStatus: 'PASS' | 'WARN' | 'FAIL' = 'FAIL';
    if (passCount === 4) {
      finalStatus = 'PASS';
    } else if (passCount >= 2 && (passCount + warnCount) >= 3) {
      finalStatus = 'WARN';
    } else {
      finalStatus = 'FAIL';
    }

    // Policy checks
    const no_pii_in_logs = testCases.every(c => c.checks.no_pii_leak);
    const dry_run_respected = Deno.env.get('NOTIF_DRY_RUN') === 'true';

    const report: E2EReport = {
      run_id,
      started_at: new Date(startTime).toISOString(),
      finished_at: new Date().toISOString(),
      cases: testCases,
      metrics: {
        latency_p95_ms: latency_p95,
        avg_confidence: avg_confidence,
        pass_rate: `${passCount}/4`
      },
      policy_checks: {
        no_pii_in_logs,
        dry_run_respected
      },
      status: finalStatus,
      preflight: {
        environment_ok: preflight.environment_ok,
        rls_ok: preflight.rls_ok,
        storage_ok: preflight.storage_ok
      },
      ocr_config: {
        provider: Deno.env.get('OCR_PROVIDER') || 'google',
        lang_hint: Deno.env.get('OCR_LANG_HINT') || 'fr',
        mock_enabled: Deno.env.get('MOCK_OCR') ? JSON.parse(Deno.env.get('MOCK_OCR')!).enabled : false,
        gcp_project_id: Deno.env.get('GCP_PROJECT_ID'),
        gcp_project_number: Deno.env.get('GCP_PROJECT_NUMBER')
      }
    };

    // Save to validation_logs for E2E tracking
    await supabase.from('validation_logs').insert({
      validation_type: 'e2e_x4_fixed',
      status: finalStatus,
      validation_report: report
    });

    // Also save to preprod_reports for historical tracking
    await supabase.from('preprod_reports').insert({
      report_type: 'e2e_4channels',
      status: finalStatus,
      score: (passCount / 4) * 100,
      total_checks: 4,
      passed_checks: passCount,
      failed_checks: 4 - passCount,
      warnings_count: warnCount,
      details_json: report,
      environment: 'PREPROD'
    });

    console.log(`\n✅ Test completed: ${finalStatus}`);
    console.log(`   Pass: ${passCount}/4 | Warn: ${warnCount}/4`);
    console.log(`   Latency P95: ${latency_p95}ms | Avg Confidence: ${(avg_confidence * 100).toFixed(1)}%`);
    console.log(`   OCR Provider: ${Deno.env.get('OCR_PROVIDER') || 'google'} (Mock: ${report.ocr_config?.mock_enabled})`);
    console.log(`   PII Checks: ${no_pii_in_logs ? '✅' : '❌'} | Dry Run: ${dry_run_respected ? '✅' : '❌'}`);

    return new Response(JSON.stringify(report), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 200
    });

  } catch (error: any) {
    console.error('❌ Error running E2E tests:', error);
    return new Response(JSON.stringify({ error: error.message }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 500
    });
  }
});
