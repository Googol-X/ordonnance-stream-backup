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
    
    console.log(`[generate-fake-prescriptions] Début génération de ${num_prescriptions} ordonnances`);

    // 1. Récupérer tous les tests du dictionnaire
    const { data: tests, error: testsError } = await supabase
      .from('dictionnaire_tests')
      .select('test_key, canonical_name, synonyms');

    if (testsError) throw testsError;
    
    console.log(`[generate-fake-prescriptions] ${tests.length} tests dans le dictionnaire`);

    // 2. Gérer la continuation ou créer un nouveau run
    let run;
    let batchNumber = 1;
    let alreadyTestedTests = new Set<string>();

    if (continue_run_id) {
      // Reprendre un run existant
      const { data: existingRun, error: fetchError } = await supabase
        .from('test_coverage_runs')
        .select('*')
        .eq('run_id', continue_run_id)
        .single();

      if (fetchError) throw fetchError;
      run = existingRun;

      // Récupérer les tests déjà utilisés
      const { data: previousResults } = await supabase
        .from('test_coverage_results')
        .select('tests_expected')
        .eq('run_id', continue_run_id);

      previousResults?.forEach(r => {
        r.tests_expected?.forEach((tk: string) => alreadyTestedTests.add(tk));
      });

      // Déterminer le numéro de batch suivant
      const batches = (run.metadata_json as any)?.batches || [];
      batchNumber = batches.length + 1;

      console.log(`[generate-fake-prescriptions] Continuation du run ${continue_run_id}, batch ${batchNumber}, ${alreadyTestedTests.size} tests déjà utilisés`);
    } else {
      // Créer un nouveau run
      const { data: newRun, error: runError } = await supabase
        .from('test_coverage_runs')
        .insert({
          total_prescriptions: num_prescriptions,
          total_tests_expected: tests.length,
          status: 'GENERATING',
          metadata_json: {
            generation_started_at: new Date().toISOString(),
            total_tests_in_dictionary: tests.length,
            batches: []
          }
        })
        .select()
        .single();

      if (runError) throw runError;
      run = newRun;

      console.log(`[generate-fake-prescriptions] Nouveau run créé: ${run.run_id}`);
    }

    // 3. Générer les ordonnances par batch
    const generatedPrescriptions = [];
    const batchSize = 10; // Générer 10 ordonnances à la fois
    const numBatches = Math.ceil(num_prescriptions / batchSize);

    for (let batch = 0; batch < numBatches; batch++) {
      const prescriptionsInBatch = Math.min(batchSize, num_prescriptions - batch * batchSize);
      
      console.log(`[generate-fake-prescriptions] Batch ${batch + 1}/${numBatches} - Génération de ${prescriptionsInBatch} ordonnances`);

      // Sélectionner des tests aléatoires pour ce batch en privilégiant les non testés
      for (let i = 0; i < prescriptionsInBatch; i++) {
        const numTestsInPrescription = Math.floor(Math.random() * 6) + 3; // 3-8 tests
        const selectedTests = [];
        
        // Priorité aux tests jamais testés, puis mélanger les autres
        const priorityTests = [
          ...tests.filter(t => !alreadyTestedTests.has(t.test_key)).sort(() => 0.5 - Math.random()),
          ...tests.filter(t => alreadyTestedTests.has(t.test_key)).sort(() => 0.5 - Math.random())
        ];
        
        for (let j = 0; j < numTestsInPrescription && j < priorityTests.length; j++) {
          const test = priorityTests[j];
          selectedTests.push({
            test_key: test.test_key,
            canonical_name: test.canonical_name,
            // Choisir aléatoirement entre canonical_name et un synonyme
            display_name: Math.random() > 0.5 
              ? test.canonical_name 
              : (test.synonyms?.[0] || test.canonical_name)
          });
          alreadyTestedTests.add(test.test_key);
        }

        // Générer l'ordonnance avec Lovable AI
        const prompt = `Génère une ordonnance médicale factice réaliste au format texte contenant EXACTEMENT ces ${selectedTests.length} analyses biologiques:

${selectedTests.map((t, idx) => `${idx + 1}. ${t.display_name}`).join('\n')}

Format attendu:
- En-tête avec informations du médecin (nom fictif, adresse, RPPS)
- Informations patient (nom fictif, date de naissance)
- Date de l'ordonnance
- Liste des analyses demandées (utilise les noms ci-dessus)
- Signature du médecin

IMPORTANT: Utilise EXACTEMENT les noms d'analyses fournis ci-dessus, ne les modifie pas.`;

        const aiResponse = await fetch('https://ai.gateway.lovable.dev/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${lovableApiKey}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            model: 'google/gemini-2.5-flash',
            messages: [
              { role: 'system', content: 'Tu es un assistant médical qui génère des ordonnances factices réalistes pour des tests.' },
              { role: 'user', content: prompt }
            ]
          })
        });

        if (!aiResponse.ok) {
          throw new Error(`Lovable AI error: ${aiResponse.status}`);
        }

        const aiData = await aiResponse.json();
        const prescriptionText = aiData.choices[0].message.content;

        generatedPrescriptions.push({
          doc_id: `TEST-COV-${run.run_id.substring(0, 8)}-${batch}-${i}`,
          content: prescriptionText,
          expected_tests: selectedTests.map(t => t.test_key),
          metadata: {
            batch,
            index_in_batch: i,
            num_tests: selectedTests.length,
            test_details: selectedTests
          }
        });
      }

      // Pause entre les batches pour éviter rate limiting
      if (batch < numBatches - 1) {
        await new Promise(resolve => setTimeout(resolve, 2000));
      }
    }

    console.log(`[generate-fake-prescriptions] ${generatedPrescriptions.length} ordonnances générées`);

    // 4. Mettre à jour le run avec le nouveau batch
    const currentMetadata = run.metadata_json as any || {};
    const batches = currentMetadata.batches || [];
    
    batches.push({
      batch_number: batchNumber,
      prescriptions_count: generatedPrescriptions.length,
      started_at: new Date().toISOString(),
      prescriptions: generatedPrescriptions.map(p => ({
        doc_id: p.doc_id,
        expected_tests: p.expected_tests,
        num_tests: p.expected_tests.length
      }))
    });

    await supabase
      .from('test_coverage_runs')
      .update({
        status: 'GENERATED',
        total_prescriptions: (run.total_prescriptions || 0) + generatedPrescriptions.length,
        metadata_json: {
          ...currentMetadata,
          generation_completed_at: new Date().toISOString(),
          batches
        }
      })
      .eq('run_id', run.run_id);

    return new Response(
      JSON.stringify({
        success: true,
        run_id: run.run_id,
        prescriptions_generated: generatedPrescriptions.length,
        total_tests_in_prescriptions: generatedPrescriptions.reduce((sum, p) => sum + p.expected_tests.length, 0),
        prescriptions: generatedPrescriptions
      }),
      { 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200 
      }
    );

  } catch (error) {
    console.error('[generate-fake-prescriptions] Error:', error);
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