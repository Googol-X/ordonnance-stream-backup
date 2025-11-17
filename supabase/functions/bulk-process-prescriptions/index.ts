import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    const { run_id, prescriptions } = await req.json();

    if (!run_id || !prescriptions || !Array.isArray(prescriptions)) {
      throw new Error('run_id and prescriptions array required');
    }

    console.log(`[bulk-process] Traitement de ${prescriptions.length} ordonnances pour run ${run_id}`);

    // Récupérer le run pour connaître le batch actuel
    const { data: run, error: runFetchError } = await supabase
      .from('test_coverage_runs')
      .select('metadata_json')
      .eq('run_id', run_id)
      .single();

    if (runFetchError) throw runFetchError;

    const currentMetadata = run.metadata_json as any || {};
    const batches = currentMetadata.batches || [];
    const currentBatchIndex = batches.length - 1;

    // Mettre à jour le statut du run
    await supabase
      .from('test_coverage_runs')
      .update({ 
        status: 'PROCESSING',
        metadata_json: {
          ...currentMetadata,
          processing_started_at: new Date().toISOString()
        }
      })
      .eq('run_id', run_id);

    const results = [];
    let processedCount = 0;

    // Traiter chaque ordonnance
    for (const prescription of prescriptions) {
      const startTime = Date.now();
      
      try {
        console.log(`[bulk-process] Traitement ${prescription.doc_id}`);

        // 1. Créer l'ingestion
        const { error: ingestionError } = await supabase
          .from('ingestions')
          .insert({
            doc_id: prescription.doc_id,
            storage_uri: `test-coverage/${run_id}/${prescription.doc_id}.txt`,
            status: 'PENDING',
            ocr_vendor: 'lovable-ai'
          });

        if (ingestionError) throw ingestionError;

        // 2. Simuler OCR (on a déjà le texte)
        const ocrPayload = {
          fullTextAnnotation: {
            text: prescription.content,
            pages: [{
              blocks: [{
                paragraphs: [{
                  words: prescription.content.split(' ').map((word: string) => ({
                    symbols: [{ text: word }]
                  }))
                }]
              }]
            }]
          }
        };

        await supabase
          .from('ocr_payloads')
          .insert({
            doc_id: prescription.doc_id,
            payload_json: ocrPayload
          });

        // 3. Parser les tests avec timeout et retry
        let parseResponse;
        let parseRetries = 0;
        const maxParseRetries = 3;

        while (parseRetries < maxParseRetries) {
          try {
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 30000); // 30s timeout

            parseResponse = await supabase.functions.invoke('parse-prescription', {
              body: { doc_id: prescription.doc_id }
            });

            clearTimeout(timeoutId);

            if (!parseResponse.error) break;

            throw new Error(`Parse error: ${parseResponse.error.message}`);
          } catch (error) {
            parseRetries++;
            console.warn(`[bulk-process] Parse retry ${parseRetries}/${maxParseRetries} for ${prescription.doc_id}`);
            
            if (parseRetries >= maxParseRetries) {
              throw new Error(`Parse failed after ${maxParseRetries} retries: ${error instanceof Error ? error.message : 'Unknown'}`);
            }

            await new Promise(resolve => setTimeout(resolve, Math.pow(2, parseRetries) * 1000));
          }
        }

        // 4. Récupérer les tests détectés
        const { data: parsedTests } = await supabase
          .from('parsed_tests')
          .select('tests_json')
          .eq('doc_id', prescription.doc_id)
          .single();

        const detectedTestKeys = parsedTests?.tests_json?.map((t: any) => t.test_key) || [];
        const expectedTestKeys = prescription.expected_tests || [];
        const missedTestKeys = expectedTestKeys.filter((k: string) => !detectedTestKeys.includes(k));

        // 5. Appliquer les règles avec timeout et retry
        let rulesRetries = 0;
        const maxRulesRetries = 3;

        while (rulesRetries < maxRulesRetries) {
          try {
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 30000);

            const rulesResponse = await supabase.functions.invoke('apply-rules', {
              body: { doc_id: prescription.doc_id }
            });

            clearTimeout(timeoutId);

            if (!rulesResponse.error) break;

            throw new Error(`Rules error: ${rulesResponse.error.message}`);
          } catch (error) {
            rulesRetries++;
            console.warn(`[bulk-process] Rules retry ${rulesRetries}/${maxRulesRetries} for ${prescription.doc_id}`);
            
            if (rulesRetries >= maxRulesRetries) {
              console.error(`Rules failed after retries, continuing...`);
              break;
            }

            await new Promise(resolve => setTimeout(resolve, Math.pow(2, rulesRetries) * 1000));
          }
        }

        // 6. Générer le message patient
        await supabase.functions.invoke('generate-patient-message-v2', {
          body: { doc_id: prescription.doc_id }
        });

        const processingTime = Date.now() - startTime;

        // 7. Enregistrer le résultat
        await supabase
          .from('test_coverage_results')
          .insert({
            run_id,
            doc_id: prescription.doc_id,
            tests_expected: expectedTestKeys,
            tests_detected: detectedTestKeys,
            tests_missed: missedTestKeys,
            processing_time_ms: processingTime
          });

        results.push({
          doc_id: prescription.doc_id,
          success: true,
          tests_expected: expectedTestKeys.length,
          tests_detected: detectedTestKeys.length,
          tests_missed: missedTestKeys.length,
          processing_time_ms: processingTime
        });

        processedCount++;

        // Mettre à jour la progression
        await supabase
          .from('test_coverage_runs')
          .update({ 
            processed_prescriptions: processedCount,
            total_tests_detected: results.reduce((sum, r) => sum + r.tests_detected, 0)
          })
          .eq('run_id', run_id);

        console.log(`[bulk-process] ${prescription.doc_id} OK - ${detectedTestKeys.length}/${expectedTestKeys.length} tests détectés`);

      } catch (error) {
        console.error(`[bulk-process] Error processing ${prescription.doc_id}:`, error);
        const errorMessage = error instanceof Error ? error.message : 'Unknown error';
        
        await supabase
          .from('test_coverage_results')
          .insert({
            run_id,
            doc_id: prescription.doc_id,
            tests_expected: prescription.expected_tests || [],
            tests_detected: [],
            tests_missed: prescription.expected_tests || [],
            error_message: errorMessage,
            processing_time_ms: Date.now() - startTime
          });

        results.push({
          doc_id: prescription.doc_id,
          success: false,
          error: errorMessage
        });

        processedCount++;
      }

      // Pause pour éviter surcharge
      await new Promise(resolve => setTimeout(resolve, 500));
    }

    // Mise à jour finale avec optimistic locking (P0)
    const batchResult = {
      batch_number: currentBatchIndex + 1,
      processed: processedCount,
      failed: prescriptions.length - processedCount,
      completed_at: new Date().toISOString()
    };

    let updated = false;
    let updateRetries = 0;

    while (!updated && updateRetries < 5) {
      const { data: latestRun } = await supabase
        .from('test_coverage_runs')
        .select('metadata_json, version, processed_prescriptions, failed_prescriptions')
        .eq('run_id', run_id)
        .single();

      const latestVersion = latestRun?.version || 1;
      const latestMeta = (latestRun?.metadata_json as any) || {};
      const latestBatches = latestMeta.batches || [];

      const { error } = await supabase
        .from('test_coverage_runs')
        .update({
          processed_prescriptions: (latestRun?.processed_prescriptions || 0) + processedCount,
          failed_prescriptions: (latestRun?.failed_prescriptions || 0) + (prescriptions.length - processedCount),
          status: 'PROCESSED',
          version: latestVersion + 1,
          metadata_json: {
            ...latestMeta,
            batches: latestBatches.map((b: any, idx: number) => 
              idx === currentBatchIndex ? { ...b, ...batchResult } : b
            ),
            processing_completed_at: new Date().toISOString()
          }
        })
        .eq('run_id', run_id)
        .eq('version', latestVersion);

      if (!error) {
        updated = true;
      } else {
        updateRetries++;
        console.warn(`[bulk-process] Update retry ${updateRetries}/5`);
        await new Promise(resolve => setTimeout(resolve, 100 * updateRetries));
      }
    }

    if (!updated) {
      throw new Error('Failed to update run after 5 retries');
    }

    console.log(`[bulk-process] ✅ ${processedCount}/${prescriptions.length} traités`);

    return new Response(
      JSON.stringify({
        success: true,
        run_id,
        processed: processedCount,
        total: prescriptions.length,
        results
      }),
      { 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200 
      }
    );

  } catch (error) {
    console.error('[bulk-process] Error:', error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    return new Response(
      JSON.stringify({ 
        error: errorMessage,
        details: String(error)
      }),
      { 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 500 
      }
    );
  }
});