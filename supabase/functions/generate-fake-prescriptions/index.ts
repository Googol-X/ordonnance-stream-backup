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

    const { num_prescriptions = 300 } = await req.json();
    
    console.log(`[generate-fake-prescriptions] Début génération de ${num_prescriptions} ordonnances`);

    // 1. Récupérer tous les tests du dictionnaire
    const { data: tests, error: testsError } = await supabase
      .from('dictionnaire_tests')
      .select('test_key, canonical_name, synonyms');

    if (testsError) throw testsError;
    
    console.log(`[generate-fake-prescriptions] ${tests.length} tests dans le dictionnaire`);

    // 2. Créer un nouveau run de test
    const { data: run, error: runError } = await supabase
      .from('test_coverage_runs')
      .insert({
        total_prescriptions: num_prescriptions,
        total_tests_expected: tests.length,
        status: 'GENERATING',
        metadata_json: {
          generation_started_at: new Date().toISOString(),
          total_tests_in_dictionary: tests.length
        }
      })
      .select()
      .single();

    if (runError) throw runError;

    console.log(`[generate-fake-prescriptions] Run créé: ${run.run_id}`);

    // 3. Générer les ordonnances par batch
    const generatedPrescriptions = [];
    const batchSize = 10; // Générer 10 ordonnances à la fois
    const numBatches = Math.ceil(num_prescriptions / batchSize);

    for (let batch = 0; batch < numBatches; batch++) {
      const prescriptionsInBatch = Math.min(batchSize, num_prescriptions - batch * batchSize);
      
      console.log(`[generate-fake-prescriptions] Batch ${batch + 1}/${numBatches} - Génération de ${prescriptionsInBatch} ordonnances`);

      // Sélectionner des tests aléatoires pour ce batch
      for (let i = 0; i < prescriptionsInBatch; i++) {
        const numTestsInPrescription = Math.floor(Math.random() * 6) + 3; // 3-8 tests
        const selectedTests = [];
        
        // Sélectionner des tests aléatoires
        const shuffled = tests.sort(() => 0.5 - Math.random());
        for (let j = 0; j < numTestsInPrescription && j < shuffled.length; j++) {
          selectedTests.push({
            test_key: shuffled[j].test_key,
            canonical_name: shuffled[j].canonical_name,
            // Choisir aléatoirement entre canonical_name et un synonyme
            display_name: Math.random() > 0.5 
              ? shuffled[j].canonical_name 
              : (shuffled[j].synonyms?.[0] || shuffled[j].canonical_name)
          });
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

    // 4. Mettre à jour le run
    await supabase
      .from('test_coverage_runs')
      .update({
        status: 'GENERATED',
        metadata_json: {
          ...run.metadata_json,
          generation_completed_at: new Date().toISOString(),
          prescriptions_generated: generatedPrescriptions.length,
          prescriptions: generatedPrescriptions.map(p => ({
            doc_id: p.doc_id,
            expected_tests: p.expected_tests,
            num_tests: p.expected_tests.length
          }))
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