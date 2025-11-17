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
    
    const lovableApiKey = Deno.env.get('LOVABLE_API_KEY');
    if (!lovableApiKey) {
      throw new Error('LOVABLE_API_KEY not configured');
    }

    const { num_prescriptions = 50, continue_run_id } = await req.json();
    console.log(`[generate] Début: ${num_prescriptions} ordonnances`);

    const { data: tests, error: testsError } = await supabase
      .from('dictionnaire_tests')
      .select('test_key, canonical_name, synonyms');

    if (testsError) throw testsError;

    let run;
    let batchNumber = 1;
    let alreadyTestedTests = new Set<string>();
    const testStats = new Map(tests.map(t => [t.test_key, t]));

    if (continue_run_id) {
      const { data: existingRun, error: fetchError } = await supabase
        .from('test_coverage_runs')
        .select('*')
        .eq('run_id', continue_run_id)
        .single();

      if (fetchError) throw fetchError;
      run = existingRun;

      const { data: previousResults } = await supabase
        .from('test_coverage_results')
        .select('tests_expected')
        .eq('run_id', continue_run_id);

      previousResults?.forEach(r => {
        r.tests_expected?.forEach((tk: string) => alreadyTestedTests.add(tk));
      });

      const batches = (run.metadata_json as any)?.batches || [];
      batchNumber = batches.length + 1;
    } else {
      const { data: newRun, error: runError } = await supabase
        .from('test_coverage_runs')
        .insert({
          total_prescriptions: num_prescriptions,
          total_tests_expected: tests.length,
          status: 'GENERATING',
          metadata_json: { batches: [] }
        })
        .select()
        .single();

      if (runError) throw runError;
      run = newRun;
    }

    const generatedPrescriptions = [];
    const batchSize = 10;
    const numBatches = Math.ceil(num_prescriptions / batchSize);
    const checkpoint = (run.checkpoint_data as any) || { completed_batches: [] };

    for (let batch = 0; batch < numBatches; batch++) {
      if (checkpoint.completed_batches?.includes(batch)) continue;

      const prescriptionsInBatch = Math.min(batchSize, num_prescriptions - batch * batchSize);

      for (let i = 0; i < prescriptionsInBatch; i++) {
        const numTests = Math.floor(Math.random() * 6) + 3;
        const selectedTests = [];
        
        const priorityTests = [
          ...Array.from(testStats.keys()).filter(k => !alreadyTestedTests.has(k)),
          ...Array.from(testStats.keys()).filter(k => alreadyTestedTests.has(k))
        ];

        const used = new Set<string>();
        for (let j = 0; j < numTests && priorityTests.length > 0; j++) {
          const idx = Math.floor(Math.random() * priorityTests.length);
          const testKey = priorityTests[idx];
          if (!used.has(testKey)) {
            const testData = tests.find(t => t.test_key === testKey);
            if (testData) {
              selectedTests.push(testData);
              used.add(testKey);
            }
          }
          priorityTests.splice(idx, 1);
        }

        if (selectedTests.length === 0) continue;

        let generatedText = '';
        let retryCount = 0;

        while (retryCount < 3) {
          try {
            if (generatedPrescriptions.length > 0) {
              await new Promise(resolve => setTimeout(resolve, 100));
            }

            const response = await fetch('https://ai.gateway.lovable.dev/v1/chat/completions', {
              method: 'POST',
              headers: {
                'Authorization': `Bearer ${lovableApiKey}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                model: 'google/gemini-2.5-flash',
                messages: [{ 
                  role: 'user', 
                  content: `Ordonnance médicale fictive avec: ${selectedTests.map(t => t.canonical_name).join(', ')}. Format texte OCR.` 
                }]
              })
            });

            if (response.status === 429) {
              await new Promise(resolve => setTimeout(resolve, Math.pow(2, retryCount) * 1000));
              retryCount++;
              continue;
            }

            if (!response.ok) throw new Error(`AI ${response.status}`);

            const aiData = await response.json();
            generatedText = aiData.choices?.[0]?.message?.content || '';
            if (!generatedText) throw new Error('No content');
            break;
          } catch (error) {
            retryCount++;
            if (retryCount >= 3) throw error;
            await new Promise(resolve => setTimeout(resolve, 1000 * retryCount));
          }
        }

        generatedPrescriptions.push({
          doc_id: `fake-${Date.now()}-${Math.random().toString(36).slice(2)}`,
          content: generatedText,
          expected_tests: selectedTests.map(t => t.test_key),
        });
        selectedTests.forEach(t => alreadyTestedTests.add(t.test_key));
      }

      checkpoint.completed_batches = [...(checkpoint.completed_batches || []), batch];
      await supabase
        .from('test_coverage_runs')
        .update({ 
          checkpoint_data: checkpoint,
          version: (run.version || 1) + 1
        })
        .eq('run_id', run.run_id)
        .eq('version', run.version || 1);
    }

    const batchData = {
      batch_number: batchNumber,
      prescriptions_generated: generatedPrescriptions.length,
      generated_at: new Date().toISOString()
    };

    let updated = false;
    let retries = 0;
    
    while (!updated && retries < 5) {
      const { data: currentRun } = await supabase
        .from('test_coverage_runs')
        .select('metadata_json, version, total_prescriptions')
        .eq('run_id', run.run_id)
        .single();

      const currentVersion = currentRun?.version || 1;
      const currentMeta = (currentRun?.metadata_json as any) || {};
      const currentBatches = currentMeta.batches || [];

      const { error } = await supabase
        .from('test_coverage_runs')
        .update({
          total_prescriptions: (currentRun?.total_prescriptions || 0) + generatedPrescriptions.length,
          status: 'GENERATED',
          version: currentVersion + 1,
          checkpoint_data: {},
          metadata_json: {
            ...currentMeta,
            batches: [...currentBatches, batchData]
          }
        })
        .eq('run_id', run.run_id)
        .eq('version', currentVersion);

      if (!error) {
        updated = true;
      } else {
        retries++;
        await new Promise(resolve => setTimeout(resolve, 100 * retries));
      }
    }

    if (!updated) throw new Error('Update failed after 5 retries');

    return new Response(
      JSON.stringify({
        success: true,
        run_id: run.run_id,
        prescriptions_generated: generatedPrescriptions.length,
        prescriptions: generatedPrescriptions
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error) {
    console.error('[generate] Error:', error);
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : 'Unknown error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
