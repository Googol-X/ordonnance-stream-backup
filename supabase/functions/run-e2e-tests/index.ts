import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface E2ETestCase {
  doc_id: string;
  source: 'camera' | 'manual_upload' | 'email_inbox' | 'whatsapp_mms';
  status: 'DONE' | 'REVIEW' | 'FAILED';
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
}

// Minimal test image fixture (1x1 JPEG base64)
const MINIMAL_JPEG_BASE64 = "/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAAEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQH/2wBDAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQH/wAARCAABAAEDAREAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAv/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAAAAX/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwA/wA//2Q==";

async function waitForCompletion(supabase: any, docIds: string[], timeout = 45000) {
  const startWait = Date.now();
  const results = new Map();
  
  while (Date.now() - startWait < timeout) {
    const { data: statuses } = await supabase
      .from('realtime_ingestions')
      .select('doc_id, status, step, runtime_ms, confidence_global, urgence_niveau')
      .in('doc_id', docIds);
    
    for (const status of statuses || []) {
      if (['DONE', 'REVIEW', 'FAILED'].includes(status.status)) {
        results.set(status.doc_id, status);
      }
    }
    
    if (results.size === docIds.length) {
      break;
    }
    
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  
  for (const docId of docIds) {
    if (!results.has(docId)) {
      results.set(docId, { doc_id: docId, status: 'FAILED', step: 'timeout', runtime_ms: timeout });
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
  const caseResult: E2ETestCase = {
    doc_id: docId,
    source: source as any,
    status: completionData?.status || 'FAILED',
    latency_ms: completionData?.runtime_ms || 0,
    confidence: completionData?.confidence_global,
    urgence: completionData?.urgence_niveau,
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

  // Check latency
  caseResult.checks.latency_ok = caseResult.latency_ms < 15000;
  if (!caseResult.checks.latency_ok) {
    caseResult.errors.push(`Latence trop élevée: ${caseResult.latency_ms}ms > 15000ms`);
  }

  // Check confidence
  if (caseResult.confidence !== undefined) {
    caseResult.checks.confidence_ok = caseResult.confidence >= 0.75 || caseResult.status === 'REVIEW';
    if (!caseResult.checks.confidence_ok) {
      caseResult.errors.push(`Confiance faible: ${caseResult.confidence} < 0.75`);
    }
  }

  // Fetch dossier patient
  const { data: dossier } = await supabase
    .from('dossiers_patient')
    .select('dossier_json')
    .eq('doc_id', docId)
    .maybeSingle();

  if (dossier?.dossier_json) {
    const dossierData = dossier.dossier_json as any;
    caseResult.consignes_count = dossierData.consignes?.length || 0;
    
    const messageText = dossierData.message_text || '';
    caseResult.checks.message_ok = messageText.length > 0;
    if (!caseResult.checks.message_ok) {
      caseResult.errors.push('Message patient vide');
    }
    
    caseResult.checks.consignes_ok = caseResult.consignes_count >= 1;
    if (!caseResult.checks.consignes_ok) {
      caseResult.errors.push('Aucune consigne pré-analytique');
    }
  }

  // Check for PII leaks in pipeline_events
  const { data: events } = await supabase
    .from('pipeline_events')
    .select('payload_json')
    .eq('doc_id', docId);

  for (const event of events || []) {
    const payload = JSON.stringify(event.payload_json || {});
    if (payload.match(/@\w+\.\w+|[\+\d]{10,}/)) {
      caseResult.checks.no_pii_leak = false;
      caseResult.errors.push('PII détectée en clair dans logs');
      break;
    }
  }

  // Check notifications
  const { data: notifLog } = await supabase
    .from('notifications_log')
    .select('statut')
    .eq('doc_id', docId)
    .maybeSingle();

  if (notifLog) {
    caseResult.notify_status = notifLog.statut;
  } else {
    caseResult.notify_status = 'SKIPPED';
  }

  return caseResult;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    console.log('🚀 Starting E2E tests for 4 channels...');

    const startTime = Date.now();
    const run_id = `TEST-${Date.now()}-${crypto.randomUUID().substring(0, 8)}`;
    const ts = Date.now();

    const docIds = {
      camera: `ORD-${ts}-CAM`,
      upload: `ORD-${ts}-UP`,
      email: `ORD-${ts}-EM`,
      whatsapp: `ORD-${ts}-WA`
    };

    console.log(`📋 Test Run ID: ${run_id}`);
    console.log(`📄 Doc IDs:`, docIds);

    // Prepare test fixtures in storage
    const imageBuffer = Uint8Array.from(atob(MINIMAL_JPEG_BASE64), c => c.charCodeAt(0));
    
    // Case #1: Camera
    console.log('📷 Testing Camera channel...');
    const cameraPath = `tests/${run_id}/camera.jpg`;
    await supabase.storage.from('ordonnances').upload(cameraPath, imageBuffer, {
      contentType: 'image/jpeg',
      upsert: true
    });

    await supabase.from('intake_sources').insert({
      doc_id: docIds.camera,
      source: 'camera',
      storage_uri: `ordonnances/${cameraPath}`
    });

    await supabase.from('realtime_ingestions').insert({
      doc_id: docIds.camera,
      source: 'camera',
      status: 'WAITING',
      step: 'ingestion'
    });

    // Créer OCR payload mock pour camera
    await supabase.from('ocr_payloads').insert({
      doc_id: docIds.camera,
      payload_json: {
        text: "NFS\nTSH\nGlycémie\nFerritine\nCréatinine\nVitamine D",
        confidence_global: 0.88,
        blocks: [
          { text: "NFS", confidence: 0.90 },
          { text: "TSH", confidence: 0.92 },
          { text: "Glycémie", confidence: 0.85 },
          { text: "Ferritine", confidence: 0.87 },
          { text: "Créatinine", confidence: 0.89 },
          { text: "Vitamine D", confidence: 0.86 }
        ]
      }
    });

    await supabase.functions.invoke('pipeline-orchestrator', {
      body: { doc_id: docIds.camera }
    });

    // Case #2: Upload
    console.log('📤 Testing Upload channel...');
    const uploadPath = `tests/${run_id}/upload.jpg`;
    await supabase.storage.from('ordonnances').upload(uploadPath, imageBuffer, {
      contentType: 'image/jpeg',
      upsert: true
    });

    await supabase.from('intake_sources').insert({
      doc_id: docIds.upload,
      source: 'manual_upload',
      storage_uri: `ordonnances/${uploadPath}`
    });

    await supabase.from('realtime_ingestions').insert({
      doc_id: docIds.upload,
      source: 'manual_upload',
      status: 'WAITING',
      step: 'ingestion'
    });

    // Créer OCR payload mock pour upload
    await supabase.from('ocr_payloads').insert({
      doc_id: docIds.upload,
      payload_json: {
        text: "NFS\nTSH\nGlycémie\nFerritine\nCréatinine\nVitamine D",
        confidence_global: 0.88,
        blocks: [
          { text: "NFS", confidence: 0.90 },
          { text: "TSH", confidence: 0.92 },
          { text: "Glycémie", confidence: 0.85 },
          { text: "Ferritine", confidence: 0.87 },
          { text: "Créatinine", confidence: 0.89 },
          { text: "Vitamine D", confidence: 0.86 }
        ]
      }
    });

    await supabase.functions.invoke('pipeline-orchestrator', {
      body: { doc_id: docIds.upload }
    });

    // Case #3: Email
    console.log('📧 Testing Email channel...');
    const emailPath = `tests/${run_id}/email.png`;
    await supabase.storage.from('ordonnances').upload(emailPath, imageBuffer, {
      contentType: 'image/png',
      upsert: true
    });

    const { data: emailSignedUrl } = await supabase.storage
      .from('ordonnances')
      .createSignedUrl(emailPath, 300);

    const emailResponse = await supabase.functions.invoke('email-intake', {
      body: {
        from: 'test.e2e@exemple.tld',
        to: 'ordonnances@labo.tld',
        subject: 'Test E2E Email',
        attachments: [{
          filename: 'email_test.png',
          content_type: 'image/png',
          url: emailSignedUrl?.signedUrl,
          size_bytes: 450000
        }]
      }
    });

    if (emailResponse.data?.accepted_docs?.[0]) {
      docIds.email = emailResponse.data.accepted_docs[0];
    }

    // Case #4: WhatsApp
    console.log('📱 Testing WhatsApp channel...');
    const whatsappPath = `tests/${run_id}/whatsapp.jpg`;
    await supabase.storage.from('ordonnances').upload(whatsappPath, imageBuffer, {
      contentType: 'image/jpeg',
      upsert: true
    });

    const { data: waSignedUrl } = await supabase.storage
      .from('ordonnances')
      .createSignedUrl(whatsappPath, 300);

    const waResponse = await supabase.functions.invoke('whatsapp-intake', {
      body: {
        from: '+33600000000',
        media_url: waSignedUrl?.signedUrl,
        media_type: 'image/jpeg',
        timestamp: new Date().toISOString()
      }
    });

    if (waResponse.data?.doc_id) {
      docIds.whatsapp = waResponse.data.doc_id;
    }

    // Wait for all tests to complete
    console.log('⏳ Waiting for tests to complete (max 45s)...');
    const completionResults = await waitForCompletion(
      supabase,
      Object.values(docIds),
      45000
    );

    // Build test cases
    console.log('📊 Building test report...');
    const testCases: E2ETestCase[] = [];
    for (const [source, docId] of Object.entries(docIds)) {
      const completionData = completionResults.get(docId);
      const testCase = await createTestCase(supabase, docId, source, completionData);
      testCases.push(testCase);
    }

    // Calculate metrics
    const latencies = testCases.map(c => c.latency_ms).sort((a, b) => a - b);
    const latency_p95 = latencies[Math.floor(latencies.length * 0.95)] || 0;

    const confidences = testCases
      .map(c => c.confidence)
      .filter(c => c !== undefined) as number[];
    const avg_confidence = confidences.length > 0
      ? confidences.reduce((a, b) => a + b, 0) / confidences.length
      : 0;

    const passCount = testCases.filter(c =>
      (c.status === 'DONE' || c.status === 'REVIEW') && c.errors.length === 0
    ).length;

    // Determine final status
    let finalStatus: 'PASS' | 'WARN' | 'FAIL' = 'PASS';
    if (passCount === 4) {
      finalStatus = 'PASS';
    } else if (passCount >= 3) {
      const reviewCount = testCases.filter(c =>
        c.status === 'REVIEW' && c.errors.length === 0
      ).length;
      finalStatus = reviewCount > 0 ? 'WARN' : 'FAIL';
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
      status: finalStatus
    };

    // Save to preprod_reports
    await supabase.from('preprod_reports').insert({
      report_type: 'e2e_4channels',
      status: finalStatus,
      score: (passCount / 4) * 100,
      total_checks: 4,
      passed_checks: passCount,
      failed_checks: 4 - passCount,
      details_json: report,
      environment: 'PREPROD'
    });

    console.log(`✅ Test completed: ${finalStatus} (${passCount}/4)`);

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
