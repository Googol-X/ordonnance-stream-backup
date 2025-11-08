/**
 * Edge Function: run-pilot-shadow
 * 
 * Orchestration du pilote shadow mode:
 * - Exécute un batch de documents avec MOCK_OCR et NOTIF_DRY_RUN
 * - Suivi temps réel via table pilot_shadow_runs
 * - Comparaison vs Oracle métier (si fourni)
 * - Calcul KPIs globaux et Go/No-Go
 * - Génération rapport JSON complet
 */

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface BatchDoc {
  doc_id: string;
  source: string; // 'camera', 'upload', 'email', 'whatsapp'
  file_url?: string;
}

interface OracleData {
  doc_id: string;
  expected_tests: string[];
  expected_consignes: string[];
}

interface PilotConfig {
  use_frozen_dict?: boolean;
  use_frozen_rules?: boolean;
  mock_ocr?: boolean;
  dry_run_notif?: boolean;
}

interface RequestBody {
  batch_docs: BatchDoc[];
  oracle_data?: OracleData[];
  pilot_config?: PilotConfig;
  pilot_name?: string;
}

serve(async (req) => {
  // Handle CORS
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  );

  try {
    const body: RequestBody = await req.json();
    const {
      batch_docs,
      oracle_data,
      pilot_config = {
        use_frozen_dict: true,
        use_frozen_rules: true,
        mock_ocr: true,
        dry_run_notif: true
      },
      pilot_name = `Pilot-${new Date().toISOString().split('T')[0]}`
    } = body;

    console.log(`[PILOT] Starting: ${pilot_name}, batch size: ${batch_docs.length}`);

    // Validate batch
    if (!batch_docs || batch_docs.length === 0) {
      throw new Error("batch_docs vide ou absent");
    }

    if (batch_docs.length > 50) {
      throw new Error("Batch size limité à 50 documents");
    }

    // ==================================================
    // PHASE 1: Charger les configs figées
    // ==================================================
    let frozenDict: any = null;
    let frozenRules: any = null;
    let frozenSanitization: any = null;

    if (pilot_config.use_frozen_dict) {
      const { data: dictConfig } = await supabase
        .from('frozen_configs')
        .select('*')
        .eq('config_name', 'DICT_v1.0')
        .order('frozen_at', { ascending: false })
        .limit(1)
        .single();
      
      frozenDict = dictConfig;
      console.log(`[PILOT] Loaded frozen dict: ${dictConfig?.config_version || 'N/A'}`);
    }

    if (pilot_config.use_frozen_rules) {
      const { data: rulesConfig } = await supabase
        .from('frozen_configs')
        .select('*')
        .eq('config_name', 'RULES_v1.0')
        .order('frozen_at', { ascending: false })
        .limit(1)
        .single();
      
      frozenRules = rulesConfig;
      console.log(`[PILOT] Loaded frozen rules: ${rulesConfig?.config_version || 'N/A'}`);
    }

    if (pilot_config.use_frozen_dict) {
      const { data: sanitConfig } = await supabase
        .from('frozen_configs')
        .select('*')
        .eq('config_name', 'SANITIZATION_v1.0')
        .order('frozen_at', { ascending: false })
        .limit(1)
        .single();
      
      frozenSanitization = sanitConfig;
      console.log(`[PILOT] Loaded frozen sanitization: ${sanitConfig?.config_version || 'N/A'}`);
    }

    // ==================================================
    // PHASE 2: Créer le run dans pilot_shadow_runs
    // ==================================================
    const { data: newRun, error: insertError } = await supabase
      .from('pilot_shadow_runs')
      .insert({
        pilot_name,
        batch_size: batch_docs.length,
        frozen_dict_version: frozenDict?.config_version,
        frozen_rules_version: frozenRules?.config_version,
        frozen_sanitization_version: frozenSanitization?.config_version,
        oracle_provided: !!oracle_data && oracle_data.length > 0,
        final_status: 'RUNNING',
        docs_processing: batch_docs.map(d => ({
          doc_id: d.doc_id,
          source: d.source,
          status: 'PENDING',
          started_at: null,
          finished_at: null,
          error: null
        })),
        environment: Deno.env.get('ENVIRONMENT') || 'PREPROD',
        executed_by: 'system'
      })
      .select()
      .single();

    if (insertError) {
      throw new Error(`Erreur création run: ${insertError.message}`);
    }

    const runId = newRun.run_id;
    console.log(`[PILOT] Created run: ${runId}`);

    // ==================================================
    // PHASE 3: Traiter chaque document séquentiellement
    // ==================================================
    const results: any[] = [];
    const channelStats: Record<string, any> = {
      camera: { docs: 0, pass: 0, fail: 0, latencies: [] },
      upload: { docs: 0, pass: 0, fail: 0, latencies: [] },
      email: { docs: 0, pass: 0, fail: 0, latencies: [] },
      whatsapp: { docs: 0, pass: 0, fail: 0, latencies: [] }
    };

    for (const doc of batch_docs) {
      const docStartTime = Date.now();
      
      // Mettre à jour status: PROCESSING
      await updateDocStatus(supabase, runId, doc.doc_id, 'PROCESSING', docStartTime);

      try {
        console.log(`[PILOT] Processing doc: ${doc.doc_id} (${doc.source})`);

        // Simuler upload si file_url fourni
        let storageUri = `ordonnances/${doc.doc_id}.pdf`;
        if (doc.file_url) {
          // En production, uploader depuis file_url vers Supabase Storage
          // Pour l'instant, utiliser l'URL fourni
          storageUri = doc.file_url;
        }

        // Créer l'entrée ingestions (requise par les foreign keys)
        const { error: ingestionError } = await supabase
          .from('ingestions')
          .insert({
            doc_id: doc.doc_id,
            storage_uri: storageUri,
            status: 'PENDING',
            ocr_vendor: 'google',
            confidence_global: null
          });

        if (ingestionError) {
          console.error(`[PILOT] Error creating ingestion for ${doc.doc_id}:`, ingestionError);
          throw new Error(`Failed to create ingestion: ${ingestionError.message}`);
        }

        // Créer l'entrée realtime_ingestions pour le suivi temps réel
        const { error: realtimeError } = await supabase
          .from('realtime_ingestions')
          .insert({
            doc_id: doc.doc_id,
            source: doc.source,
            status: 'WAITING',
            step: 'ingestion',
            metadata_json: { pilot_run_id: runId }
          });

        if (realtimeError) {
          console.error(`[PILOT] Error creating realtime ingestion:`, realtimeError);
          // Ne pas bloquer si realtime échoue
        }

        console.log(`[PILOT] Created ingestion entries for ${doc.doc_id}`);

        // Créer l'entrée ocr_payloads avec mock payload
        const mockOCRPayload = {
          text_full: "GLYCEMIE\nCHOLESTEROL TOTAL\nTROPONINE I\nD-DIMERES\nNT-PROBNP",
          blocks: [
            {
              type: "LINE",
              content: "GLYCEMIE",
              confidence: 0.95,
              bbox: [100, 100, 200, 120],
              page: 1
            }
          ],
          tokens: []
        };

        const { error: ocrError } = await supabase
          .from('ocr_payloads')
          .insert({
            doc_id: doc.doc_id,
            payload_json: mockOCRPayload
          });

        if (ocrError) {
          console.error(`[PILOT] Error creating OCR payload for ${doc.doc_id}:`, ocrError);
          throw new Error(`Failed to create OCR payload: ${ocrError.message}`);
        }

        console.log(`[PILOT] Created OCR payload for ${doc.doc_id}`);

        // Invoquer le pipeline (il va lire depuis ingestions)
        const { data: pipelineResult, error: pipelineError } = await supabase.functions.invoke(
          'pipeline-orchestrator',
          {
            body: {
              doc_id: doc.doc_id,
              use_mock_ocr: pilot_config.mock_ocr ?? true,
              dry_run_notif: pilot_config.dry_run_notif ?? true,
              frozen_config: {
                dict: frozenDict?.config_snapshot,
                rules: frozenRules?.config_snapshot,
                sanitization: frozenSanitization?.config_snapshot
              }
            }
          }
        );

        const docEndTime = Date.now();
        const latency = docEndTime - docStartTime;

        if (pipelineError) {
          console.error(`[PILOT] Pipeline error for ${doc.doc_id}:`, pipelineError);
          await updateDocStatus(supabase, runId, doc.doc_id, 'FAILED', docStartTime, docEndTime, pipelineError.message);
          
          channelStats[doc.source].docs++;
          channelStats[doc.source].fail++;
          
          results.push({
            doc_id: doc.doc_id,
            source: doc.source,
            status: 'FAILED',
            error: pipelineError.message,
            latency_ms: latency
          });
          
          continue;
        }

        // Extraire résultats du pipeline
        const finalStatus = pipelineResult?.final_status || 'UNKNOWN';
        const confidence = pipelineResult?.confidence_global || 0;
        const nbTests = pipelineResult?.nb_tests_extraits || 0;
        const nbConsignes = pipelineResult?.nb_consignes || 0;
        const urgenceNiveau = pipelineResult?.urgence_niveau || 'U0';

        await updateDocStatus(supabase, runId, doc.doc_id, finalStatus, docStartTime, docEndTime);

        channelStats[doc.source].docs++;
        if (finalStatus === 'DONE' || finalStatus === 'REVIEW') {
          channelStats[doc.source].pass++;
        } else {
          channelStats[doc.source].fail++;
        }
        channelStats[doc.source].latencies.push(latency);

        results.push({
          doc_id: doc.doc_id,
          source: doc.source,
          status: finalStatus,
          confidence,
          nb_tests: nbTests,
          nb_consignes: nbConsignes,
          urgence_niveau: urgenceNiveau,
          latency_ms: latency,
          tests_extracted: pipelineResult?.tests_json || [],
          consignes_extracted: pipelineResult?.consignes_json || []
        });

        console.log(`[PILOT] Doc ${doc.doc_id} done: ${finalStatus}, latency: ${latency}ms`);

      } catch (docError: any) {
        const docEndTime = Date.now();
        console.error(`[PILOT] Unexpected error for ${doc.doc_id}:`, docError);
        await updateDocStatus(supabase, runId, doc.doc_id, 'FAILED', docStartTime, docEndTime, docError.message);
        
        channelStats[doc.source].docs++;
        channelStats[doc.source].fail++;
        
        results.push({
          doc_id: doc.doc_id,
          source: doc.source,
          status: 'FAILED',
          error: docError.message,
          latency_ms: docEndTime - docStartTime
        });
      }

      // Mettre à jour progress
      const progress = Math.round((results.length / batch_docs.length) * 100);
      await supabase
        .from('pilot_shadow_runs')
        .update({ progress_pct: progress })
        .eq('run_id', runId);
    }

    console.log(`[PILOT] All docs processed. Computing KPIs...`);

    // ==================================================
    // PHASE 4: Calculer KPIs globaux
    // ==================================================
    const totalDocs = results.length;
    const passedDocs = results.filter(r => r.status === 'DONE' || r.status === 'REVIEW').length;
    const passRate = totalDocs > 0 ? (passedDocs / totalDocs) : 0;

    const allLatencies = results.map(r => r.latency_ms).filter(l => l > 0).sort((a, b) => a - b);
    const latencyP95 = allLatencies.length > 0 ? allLatencies[Math.floor(allLatencies.length * 0.95)] : 0;
    const latencyAvg = allLatencies.length > 0 ? allLatencies.reduce((a, b) => a + b, 0) / allLatencies.length : 0;

    const avgConfidence = results.filter(r => r.confidence > 0).reduce((acc, r) => acc + r.confidence, 0) / 
                          Math.max(results.filter(r => r.confidence > 0).length, 1);

    const avgConsignes = results.filter(r => r.nb_consignes > 0).reduce((acc, r) => acc + r.nb_consignes, 0) /
                         Math.max(results.filter(r => r.nb_consignes > 0).length, 1);

    // Vérifier logs pour PII
    const noPIIInLogs = await checkNoPIIInLogs(supabase, batch_docs.map(d => d.doc_id));

    // ==================================================
    // PHASE 5: Comparaison Oracle (si fourni)
    // ==================================================
    let oracleAccuracyTests = null;
    let oracleAccuracyConsignes = null;
    let oracleDetails = null;

    if (oracle_data && oracle_data.length > 0) {
      const comparison = compareWithOracle(results, oracle_data);
      oracleAccuracyTests = comparison.tests_accuracy;
      oracleAccuracyConsignes = comparison.consignes_accuracy;
      oracleDetails = comparison.details;
      console.log(`[PILOT] Oracle comparison: Tests ${(oracleAccuracyTests * 100).toFixed(1)}%, Consignes ${(oracleAccuracyConsignes * 100).toFixed(1)}%`);
    }

    // ==================================================
    // PHASE 6: Évaluation Go/No-Go
    // ==================================================
    const goNoGo = evaluateGoNoGo({
      pass_rate: passRate,
      latency_p95_ms: latencyP95,
      avg_confidence: avgConfidence,
      consignes_count_avg: avgConsignes,
      no_pii_in_logs: noPIIInLogs,
      oracle_accuracy_tests: oracleAccuracyTests,
      oracle_accuracy_consignes: oracleAccuracyConsignes
    });

    console.log(`[PILOT] Go/No-Go: ${goNoGo.status}`);

    // ==================================================
    // PHASE 7: Générer rapport JSON complet
    // ==================================================
    const reportJson = {
      run_id: runId,
      pilot_name,
      execution_summary: {
        started_at: newRun.started_at,
        finished_at: new Date().toISOString(),
        total_duration_ms: Date.now() - new Date(newRun.started_at).getTime(),
        batch_size: totalDocs,
        environment: Deno.env.get('ENVIRONMENT') || 'PREPROD'
      },
      frozen_configs: {
        dict: frozenDict?.config_version || 'N/A',
        rules: frozenRules?.config_version || 'N/A',
        sanitization: frozenSanitization?.config_version || 'N/A'
      },
      kpis: {
        pass_rate: passRate,
        pass_rate_pct: `${(passRate * 100).toFixed(1)}%`,
        latency_p95_ms: Math.round(latencyP95),
        latency_avg_ms: Math.round(latencyAvg),
        avg_confidence: avgConfidence,
        consignes_count_avg: avgConsignes,
        no_pii_in_logs: noPIIInLogs
      },
      channel_breakdown: channelStats,
      oracle_comparison: oracle_data ? {
        tests_accuracy: oracleAccuracyTests,
        consignes_accuracy: oracleAccuracyConsignes,
        details: oracleDetails
      } : null,
      go_no_go: goNoGo,
      results_detail: results
    };

    // ==================================================
    // PHASE 8: Mettre à jour pilot_shadow_runs
    // ==================================================
    await supabase
      .from('pilot_shadow_runs')
      .update({
        finished_at: new Date().toISOString(),
        pass_rate: passRate,
        latency_p95_ms: Math.round(latencyP95),
        latency_avg_ms: Math.round(latencyAvg),
        avg_confidence: avgConfidence,
        consignes_count_avg: Math.round(avgConsignes),
        no_pii_in_logs: noPIIInLogs,
        oracle_accuracy_tests: oracleAccuracyTests,
        oracle_accuracy_consignes: oracleAccuracyConsignes,
        oracle_details: oracleDetails,
        channel_stats: channelStats,
        final_status: goNoGo.status,
        go_no_go_criteria: goNoGo.criteria,
        failure_reasons: goNoGo.failure_reasons || [],
        report_json: reportJson,
        progress_pct: 100
      })
      .eq('run_id', runId);

    // Stocker aussi dans preprod_reports pour historique
    await supabase
      .from('preprod_reports')
      .insert({
        report_type: 'pilot_shadow',
        status: goNoGo.status,
        total_checks: goNoGo.criteria.length,
        passed_checks: goNoGo.criteria.filter((c: any) => c.passed).length,
        failed_checks: goNoGo.criteria.filter((c: any) => !c.passed).length,
        score: passRate * 100,
        details_json: reportJson,
        environment: 'PREPROD'
      });

    console.log(`[PILOT] Completed successfully: ${goNoGo.status}`);

    return new Response(
      JSON.stringify({
        success: true,
        run_id: runId,
        status: goNoGo.status,
        report: reportJson
      }),
      { 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200
      }
    );

  } catch (error: any) {
    console.error('[PILOT] Fatal error:', error);
    return new Response(
      JSON.stringify({
        success: false,
        error: error.message,
        details: error.stack
      }),
      { 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 500
      }
    );
  }
});

// ===================================================
// HELPERS
// ===================================================

async function updateDocStatus(
  supabase: any,
  runId: string,
  docId: string,
  status: string,
  startedAt: number,
  finishedAt?: number,
  error?: string
) {
  const { data: run } = await supabase
    .from('pilot_shadow_runs')
    .select('docs_processing')
    .eq('run_id', runId)
    .single();

  if (!run) return;

  const docs = run.docs_processing || [];
  const docIndex = docs.findIndex((d: any) => d.doc_id === docId);

  if (docIndex >= 0) {
    docs[docIndex] = {
      ...docs[docIndex],
      status,
      started_at: startedAt ? new Date(startedAt).toISOString() : null,
      finished_at: finishedAt ? new Date(finishedAt).toISOString() : null,
      error: error || null
    };

    await supabase
      .from('pilot_shadow_runs')
      .update({ docs_processing: docs })
      .eq('run_id', runId);
  }
}

async function checkNoPIIInLogs(supabase: any, docIds: string[]): Promise<boolean> {
  // Vérifier pipeline_events pour ces doc_ids
  const { data: events } = await supabase
    .from('pipeline_events')
    .select('_sanitized, _redactions')
    .in('doc_id', docIds);

  if (!events || events.length === 0) return true;

  // Si tous les events sont sanitized et ont des redactions, c'est bon
  const allSanitized = events.every((e: any) => e._sanitized === true);
  const hasRedactions = events.some((e: any) => e._redactions > 0);

  // Pas de PII si tout est sanitized OU aucune redaction n'était nécessaire
  return allSanitized || !hasRedactions;
}

function compareWithOracle(results: any[], oracle: OracleData[]) {
  let totalTestsMatches = 0;
  let totalTestsExpected = 0;
  let totalConsignesMatches = 0;
  let totalConsignesExpected = 0;
  const details: any[] = [];

  for (const oracleDoc of oracle) {
    const result = results.find(r => r.doc_id === oracleDoc.doc_id);
    if (!result) continue;

    const extractedTests = result.tests_extracted?.map((t: any) => t.test_key || t.nom) || [];
    const extractedConsignes = result.consignes_extracted || [];

    // Comparer tests
    const testsMatches = oracleDoc.expected_tests.filter(t => extractedTests.includes(t)).length;
    totalTestsMatches += testsMatches;
    totalTestsExpected += oracleDoc.expected_tests.length;

    // Comparer consignes (plus complexe, ici on compte juste le nombre)
    const consignesMatches = Math.min(extractedConsignes.length, oracleDoc.expected_consignes.length);
    totalConsignesMatches += consignesMatches;
    totalConsignesExpected += oracleDoc.expected_consignes.length;

    details.push({
      doc_id: oracleDoc.doc_id,
      tests_expected: oracleDoc.expected_tests.length,
      tests_found: extractedTests.length,
      tests_matched: testsMatches,
      tests_accuracy: oracleDoc.expected_tests.length > 0 ? testsMatches / oracleDoc.expected_tests.length : 1,
      consignes_expected: oracleDoc.expected_consignes.length,
      consignes_found: extractedConsignes.length,
      consignes_matched: consignesMatches,
      consignes_accuracy: oracleDoc.expected_consignes.length > 0 ? consignesMatches / oracleDoc.expected_consignes.length : 1
    });
  }

  return {
    tests_accuracy: totalTestsExpected > 0 ? totalTestsMatches / totalTestsExpected : 1,
    consignes_accuracy: totalConsignesExpected > 0 ? totalConsignesMatches / totalConsignesExpected : 1,
    details
  };
}

function evaluateGoNoGo(kpis: any) {
  const criteria = [
    {
      name: 'pass_rate',
      passed: kpis.pass_rate === 1.0,
      actual_value: `${(kpis.pass_rate * 100).toFixed(1)}%`,
      required_value: '100% (4/4 canaux)'
    },
    {
      name: 'latency_p95',
      passed: kpis.latency_p95_ms < 15000,
      actual_value: `${kpis.latency_p95_ms}ms`,
      required_value: '< 15000ms'
    },
    {
      name: 'avg_confidence',
      passed: kpis.avg_confidence >= 0.75,
      actual_value: kpis.avg_confidence.toFixed(3),
      required_value: '≥ 0.75'
    },
    {
      name: 'consignes_count',
      passed: kpis.consignes_count_avg >= 2,
      actual_value: kpis.consignes_count_avg.toFixed(1),
      required_value: '≥ 2'
    },
    {
      name: 'no_pii_in_logs',
      passed: kpis.no_pii_in_logs === true,
      actual_value: kpis.no_pii_in_logs ? 'true' : 'false',
      required_value: 'true'
    }
  ];

  // Ajouter critère Oracle si fourni
  if (kpis.oracle_accuracy_tests !== null && kpis.oracle_accuracy_consignes !== null) {
    const minOracleAccuracy = Math.min(kpis.oracle_accuracy_tests, kpis.oracle_accuracy_consignes);
    criteria.push({
      name: 'oracle_accuracy',
      passed: minOracleAccuracy >= 0.95,
      actual_value: `${(minOracleAccuracy * 100).toFixed(1)}%`,
      required_value: 'Écart ≤ 5%'
    });
  }

  const allPassed = criteria.every(c => c.passed);
  const criticalFailures = criteria.filter(c => 
    !c.passed && ['pass_rate', 'no_pii_in_logs'].includes(c.name)
  );

  let status: 'PASS' | 'WARN' | 'FAIL';
  const failureReasons: string[] = [];

  if (allPassed) {
    status = 'PASS';
  } else if (criticalFailures.length > 0) {
    status = 'FAIL';
    failureReasons.push(...criticalFailures.map(c => 
      `❌ CRITIQUE: ${c.name} (attendu: ${c.required_value}, actuel: ${c.actual_value})`
    ));
  } else {
    status = 'WARN';
    const warnings = criteria.filter(c => !c.passed);
    failureReasons.push(...warnings.map(c => 
      `⚠️ ${c.name} (attendu: ${c.required_value}, actuel: ${c.actual_value})`
    ));
  }

  return {
    status,
    criteria,
    failure_reasons: failureReasons.length > 0 ? failureReasons : undefined
  };
}
