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

    const { action, run_id, num_prescriptions = 50 } = await req.json();

    console.log(`[orchestrate-test-coverage] Action: ${action}, run_id: ${run_id}`);

    if (action === 'start') {
      // Démarrer un nouveau test
      const runId = await startTestRun(supabase, num_prescriptions);
      return new Response(JSON.stringify({ success: true, run_id: runId }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    if (action === 'continue') {
      // Continuer un test existant
      if (!run_id) throw new Error('run_id required for continue action');
      await continueTestRun(supabase, run_id, num_prescriptions);
      return new Response(JSON.stringify({ success: true, run_id }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    if (action === 'cancel') {
      // Annuler un test en cours
      if (!run_id) throw new Error('run_id required for cancel action');
      await cancelTestRun(supabase, run_id);
      return new Response(JSON.stringify({ success: true, run_id }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    throw new Error(`Unknown action: ${action}`);

  } catch (error) {
    console.error('[orchestrate-test-coverage] Error:', error);
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : 'Unknown error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});

async function startTestRun(supabase: any, numPrescriptions: number): Promise<string> {
  console.log(`[orchestrate] Starting new test run with ${numPrescriptions} prescriptions`);

  // Créer le run avec status='GENERATING'
  const { data: newRun, error: runError } = await supabase
    .from('test_coverage_runs')
    .insert({
      total_prescriptions: numPrescriptions,
      status: 'GENERATING',
      metadata_json: { prescriptions_generated: 0, batches: [] }
    })
    .select()
    .single();

  if (runError) throw runError;
  
  const runId = newRun.run_id;
  console.log(`[orchestrate] Created run ${runId}, launching generation in background`);

  // Lancer génération en fire-and-forget (sans await)
  supabase.functions.invoke('generate-fake-prescriptions', {
    body: { num_prescriptions: numPrescriptions, run_id: runId }
  }).then((res: any) => {
    if (res.error) {
      console.error(`[orchestrate] Generation failed for ${runId}:`, res.error);
    } else {
      console.log(`[orchestrate] Generation completed for ${runId}`);
    }
  });

  return runId;
}

async function continueTestRun(supabase: any, runId: string, numPrescriptions: number) {
  console.log(`[orchestrate] Continuing run ${runId} with ${numPrescriptions} more prescriptions`);

  // Mettre le run en GENERATING
  await supabase
    .from('test_coverage_runs')
    .update({ status: 'GENERATING' })
    .eq('run_id', runId);

  // Lancer génération en fire-and-forget
  supabase.functions.invoke('continue-generation', {
    body: { run_id: runId, num_prescriptions: numPrescriptions }
  }).then((res: any) => {
    if (res.error) {
      console.error(`[orchestrate] Continue generation failed for ${runId}:`, res.error);
    } else {
      console.log(`[orchestrate] Continue generation completed for ${runId}`);
    }
  });
}

async function cancelTestRun(supabase: any, runId: string) {
  console.log(`[orchestrate] Cancelling run ${runId}`);

  await supabase
    .from('test_coverage_runs')
    .update({ 
      status: 'CANCELLED',
      metadata_json: supabase.rpc('jsonb_set', {
        target: 'metadata_json',
        path: '{cancelled_at}',
        new_value: JSON.stringify(new Date().toISOString())
      })
    })
    .eq('run_id', runId);
}

async function processInBackground(supabase: any, runId: string, prescriptions: any[]) {
  try {
    // 1. Traiter les ordonnances
    console.log(`[orchestrate-bg] Processing ${prescriptions.length} prescriptions`);
    
    const processResponse = await supabase.functions.invoke('bulk-process-prescriptions', {
      body: { run_id: runId, prescriptions }
    });

    if (processResponse.error) {
      console.error(`[orchestrate-bg] Processing failed:`, processResponse.error);
      await supabase
        .from('test_coverage_runs')
        .update({ status: 'ERROR' })
        .eq('run_id', runId);
      return;
    }

    console.log(`[orchestrate-bg] Processed ${processResponse.data.processed} prescriptions`);

    // 2. Analyser les gaps
    console.log(`[orchestrate-bg] Analyzing coverage gaps`);
    
    const analyzeResponse = await supabase.functions.invoke('analyze-coverage-gaps', {
      body: { run_id: runId }
    });

    if (analyzeResponse.error) {
      console.error(`[orchestrate-bg] Analysis failed:`, analyzeResponse.error);
      await supabase
        .from('test_coverage_runs')
        .update({ status: 'PROCESSED' })
        .eq('run_id', runId);
      return;
    }

    console.log(`[orchestrate-bg] Analysis completed for run ${runId}`);

  } catch (error) {
    console.error(`[orchestrate-bg] Background processing error:`, error);
    await supabase
      .from('test_coverage_runs')
      .update({ status: 'ERROR' })
      .eq('run_id', runId);
  }
}
