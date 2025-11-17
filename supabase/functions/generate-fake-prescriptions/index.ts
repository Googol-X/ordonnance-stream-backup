import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const BATCH_SIZE = 10;
const MAX_RETRIES = 3;
const BASE_DELAY_MS = 100;

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  const startTime = Date.now();

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseKey);
    
    const lovableApiKey = Deno.env.get('LOVABLE_API_KEY');
    if (!lovableApiKey) {
      throw new Error('LOVABLE_API_KEY not configured');
    }

    const { num_prescriptions = 10, run_id } = await req.json();
    
    if (!run_id) {
      throw new Error('run_id is required');
    }

    console.log(`[generate] START run=${run_id}, target=${num_prescriptions} ordonnances`);

    // Récupérer les tests
    const { data: tests, error: testsError } = await supabase
      .from('dictionnaire_tests')
      .select('test_key, canonical_name, synonyms');

    if (testsError) throw testsError;

    // Récupérer le run
    const { data: run, error: runError } = await supabase
      .from('test_coverage_runs')
      .select('*')
      .eq('run_id', run_id)
      .single();

    if (runError) throw runError;

    // Récupérer les tests déjà testés
    const { data: previousResults } = await supabase
      .from('test_coverage_results')
      .select('tests_expected')
      .eq('run_id', run_id);

    const alreadyTestedTests = new Set<string>();
    previousResults?.forEach(r => {
      r.tests_expected?.forEach((tk: string) => alreadyTestedTests.add(tk));
    });

    console.log(`[generate] run=${run_id}, already tested: ${alreadyTestedTests.size} tests`);

    const metadata = (run.metadata_json as any) || {};
    const batches = metadata.batches || [];
    const prescriptionsGenerated = metadata.prescriptions_generated || 0;
    const batchNumber = batches.length;

    const generatedPrescriptions = [];
    const numBatches = Math.ceil(num_prescriptions / BATCH_SIZE);
    const errors: any[] = [];

    console.log(`[generate] run=${run_id}, processing ${numBatches} batches of ${BATCH_SIZE}`);

    for (let batch = 0; batch < numBatches; batch++) {
      const prescriptionsInBatch = Math.min(BATCH_SIZE, num_prescriptions - batch * BATCH_SIZE);
      console.log(`[generate] run=${run_id}, batch ${batch + 1}/${numBatches}: starting ${prescriptionsInBatch} ordonnances`);

      for (let i = 0; i < prescriptionsInBatch; i++) {
        const prescriptionIndex = batch * BATCH_SIZE + i;
        console.log(`[generate] run=${run_id}, prescription ${prescriptionIndex + 1}/${num_prescriptions}`);

        try {
          // Sélectionner tests (priorité aux non testés)
          const numTests = Math.floor(Math.random() * 6) + 3;
          const priorityTests = [
            ...Array.from(tests).filter((t: any) => !alreadyTestedTests.has(t.test_key)),
            ...Array.from(tests).filter((t: any) => alreadyTestedTests.has(t.test_key))
          ];

          const selectedTests = [];
          const used = new Set<string>();
          
          for (let j = 0; j < numTests && priorityTests.length > 0; j++) {
            const idx = Math.floor(Math.random() * priorityTests.length);
            const test = priorityTests[idx];
            if (!used.has(test.test_key)) {
              selectedTests.push(test);
              used.add(test.test_key);
              alreadyTestedTests.add(test.test_key);
            }
            priorityTests.splice(idx, 1);
          }

          if (selectedTests.length === 0) {
            console.log(`[generate] run=${run_id}, prescription ${prescriptionIndex + 1}: no tests available, skipping`);
            continue;
          }

          // Générer le texte avec Lovable AI
          let generatedText = '';
          let retryCount = 0;
          let currentDelay = BASE_DELAY_MS;

          while (retryCount < MAX_RETRIES) {
            try {
              if (generatedPrescriptions.length > 0) {
                await new Promise(resolve => setTimeout(resolve, currentDelay));
              }

              const prompt = `Génère une ordonnance médicale réaliste en français incluant UNIQUEMENT ces tests: ${selectedTests.map(t => t.canonical_name).join(', ')}. Format: texte médical standard avec nom patient fictif, date, tests demandés.`;

              const aiResponse = await fetch('https://ai.gateway.lovable.dev/v1/chat/completions', {
                method: 'POST',
                headers: {
                  'Authorization': `Bearer ${lovableApiKey}`,
                  'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                  model: 'google/gemini-2.5-flash',
                  messages: [{ role: 'user', content: prompt }],
                }),
              });

              if (aiResponse.status === 429) {
                currentDelay *= 2;
                throw new Error('Rate limit exceeded');
              }

              if (!aiResponse.ok) {
                throw new Error(`AI API error: ${aiResponse.status}`);
              }

              const aiData = await aiResponse.json();
              generatedText = aiData.choices[0].message.content;
              
              console.log(`[generate] run=${run_id}, prescription ${prescriptionIndex + 1}: ✓ generated (${generatedText.length} chars)`);
              break;
            } catch (err) {
              retryCount++;
              console.error(`[generate] run=${run_id}, prescription ${prescriptionIndex + 1}: retry ${retryCount}/${MAX_RETRIES}:`, err);
              if (retryCount >= MAX_RETRIES) {
                throw err;
              }
              await new Promise(resolve => setTimeout(resolve, currentDelay * retryCount));
            }
          }

          generatedPrescriptions.push({
            text: generatedText,
            expected_tests: selectedTests.map(t => t.test_key)
          });

          // Sauvegarder progression après chaque ordonnance
          const updatedMetadata = {
            ...metadata,
            prescriptions_generated: prescriptionsGenerated + generatedPrescriptions.length,
            last_prescription_at: new Date().toISOString()
          };

          await supabase
            .from('test_coverage_runs')
            .update({ metadata_json: updatedMetadata })
            .eq('run_id', run_id);

        } catch (err) {
          console.error(`[generate] run=${run_id}, prescription ${prescriptionIndex + 1}: ✗ ERROR:`, err);
          errors.push({
            prescription_index: prescriptionIndex,
            error: err instanceof Error ? err.message : 'Unknown error'
          });
        }
      }

      // Marquer le batch comme terminé
      batches.push({
        batch_number: batchNumber + batch,
        prescriptions: prescriptionsInBatch,
        completed_at: new Date().toISOString()
      });

      console.log(`[generate] run=${run_id}, batch ${batch + 1}/${numBatches}: ✓ completed`);
    }

    // Mise à jour finale
    const finalMetadata = {
      ...metadata,
      batches,
      prescriptions_generated: prescriptionsGenerated + generatedPrescriptions.length,
      errors: errors.length > 0 ? errors : undefined,
      completed_at: new Date().toISOString()
    };

    await supabase
      .from('test_coverage_runs')
      .update({ 
        metadata_json: finalMetadata,
        status: generatedPrescriptions.length > 0 ? 'GENERATED' : 'ERROR'
      })
      .eq('run_id', run_id);

    const duration = Date.now() - startTime;
    console.log(`[generate] run=${run_id}: DONE in ${duration}ms, generated ${generatedPrescriptions.length}/${num_prescriptions}, errors: ${errors.length}`);

    // Lancer le processing en background
    if (generatedPrescriptions.length > 0) {
      supabase.functions.invoke('bulk-process-prescriptions', {
        body: { run_id, prescriptions: generatedPrescriptions }
      }).then((res: any) => {
        if (res.error) {
          console.error(`[generate] run=${run_id}: processing launch failed:`, res.error);
        } else {
          console.log(`[generate] run=${run_id}: processing launched`);
        }
      });
    }

    return new Response(
      JSON.stringify({
        success: true,
        run_id,
        prescriptions_generated: generatedPrescriptions.length,
        errors: errors.length,
        duration_ms: duration
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error) {
    console.error('[generate] FATAL ERROR:', error);
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : 'Unknown error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
