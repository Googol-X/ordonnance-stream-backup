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

    const { run_id } = await req.json();

    if (!run_id) {
      throw new Error('run_id required');
    }

    console.log(`[analyze-coverage-gaps] Analyse du run ${run_id}`);

    // 1. Récupérer tous les résultats du run
    const { data: results, error: resultsError } = await supabase
      .from('test_coverage_results')
      .select('*')
      .eq('run_id', run_id);

    if (resultsError) throw resultsError;

    console.log(`[analyze-coverage-gaps] ${results.length} résultats à analyser`);

    // 2. Récupérer tous les tests du dictionnaire
    const { data: allTests, error: testsError } = await supabase
      .from('dictionnaire_tests')
      .select('test_key, canonical_name, synonyms');

    if (testsError) throw testsError;

    // 3. Calculer les statistiques par test
    interface TestStats {
      test_key: string;
      canonical_name: string;
      synonyms: string[];
      total_occurrences: number;
      detected: number;
      missed: number;
      detection_rate: number;
      missing_variants: string[];
    }

    const testStats = new Map<string, TestStats>();

    // Initialiser avec tous les tests du dictionnaire
    allTests.forEach(test => {
      testStats.set(test.test_key, {
        test_key: test.test_key,
        canonical_name: test.canonical_name,
        synonyms: test.synonyms || [],
        total_occurrences: 0,
        detected: 0,
        missed: 0,
        detection_rate: 0,
        missing_variants: []
      });
    });

    // Analyser les résultats
    results.forEach(result => {
      // Tests attendus
      result.tests_expected?.forEach((testKey: string) => {
        const stats = testStats.get(testKey);
        if (stats) {
          stats.total_occurrences++;
          if (result.tests_detected?.includes(testKey)) {
            stats.detected++;
          } else {
            stats.missed++;
          }
        }
      });
    });

    // Calculer les taux de détection et identifier les gaps
    testStats.forEach(stats => {
      if (stats.total_occurrences > 0) {
        stats.detection_rate = stats.detected / stats.total_occurrences;
      }
    });

    // Identifier les tests avec problèmes de détection
    const gaps: TestStats[] = [];
    testStats.forEach(stats => {
      if (stats.total_occurrences > 0 && stats.detection_rate < 1.0) {
        gaps.push(stats);
      }
    });
    
    // Trier par taux de détection (pires en premier)
    gaps.sort((a, b) => a.detection_rate - b.detection_rate);

    // 4. Calculer les statistiques globales
    const testedTests = Array.from(testStats.values()).filter(s => s.total_occurrences > 0);
    const perfectDetection = testedTests.filter(s => s.detection_rate === 1.0);
    const partialDetection = testedTests.filter(s => s.detection_rate > 0 && s.detection_rate < 1.0);
    const neverDetected = testedTests.filter(s => s.detection_rate === 0);
    const neverTested = Array.from(testStats.values()).filter(s => s.total_occurrences === 0);

    // Calcul couverture avec seuil 80% (P1)
    const COVERAGE_THRESHOLD = 0.8;
    const testsCoveredSet = new Set<string>();
    const testsPartiallyCoveredSet = new Set<string>();
    
    testedTests.forEach(t => {
      if (t.detection_rate >= COVERAGE_THRESHOLD) {
        testsCoveredSet.add(t.test_key);
      } else if (t.detection_rate > 0) {
        testsPartiallyCoveredSet.add(t.test_key);
      }
    });

    const coverageSummary = {
      total_tests_in_dictionary: allTests.length,
      tests_tested: testedTests.length,
      tests_well_covered: testsCoveredSet.size,
      tests_partially_covered: testsPartiallyCoveredSet.size,
      tests_poorly_covered: neverDetected.length,
      tests_never_tested: neverTested.length,
      overall_coverage_rate: testedTests.length > 0 
        ? testsCoveredSet.size / testedTests.length 
        : 0,
      cumulative_coverage_rate: allTests.length > 0
        ? testsCoveredSet.size / allTests.length
        : 0,
      coverage_threshold: COVERAGE_THRESHOLD,
      tests_above_threshold: testsCoveredSet.size,
      avg_detection_rate: testedTests.length > 0
        ? testedTests.reduce((sum, t) => sum + t.detection_rate, 0) / testedTests.length
        : 0,
      total_gaps: gaps.length
    };

    console.log(`[analyze-coverage-gaps] ${gaps.length} gaps, couverture: ${(coverageSummary.cumulative_coverage_rate * 100).toFixed(1)}%`);

    // 5. Mise à jour avec optimistic locking (P0)
    let updated = false;
    let retries = 0;

    while (!updated && retries < 5) {
      const { data: existingRun } = await supabase
        .from('test_coverage_runs')
        .select('metadata_json, version')
        .eq('run_id', run_id)
        .single();

      const currentVersion = existingRun?.version || 1;
      const existingMetadata = (existingRun?.metadata_json as any) || {};

      const { error } = await supabase
        .from('test_coverage_runs')
        .update({
          status: 'ANALYZED',
          version: currentVersion + 1,
          metadata_json: {
            ...existingMetadata,
            analysis: {
              analyzed_at: new Date().toISOString(),
              summary: coverageSummary,
              gaps: gaps.slice(0, 50)
            }
          }
        })
        .eq('run_id', run_id)
        .eq('version', currentVersion);

      if (!error) {
        updated = true;
      } else {
        retries++;
        console.warn(`[analyze-coverage-gaps] Update retry ${retries}/5`);
        await new Promise(resolve => setTimeout(resolve, 100 * retries));
      }
    }

    if (!updated) {
      throw new Error('Failed to update run after retries');
    }

    console.log(`[analyze-coverage-gaps] ✅ Analyse terminée`);

    return new Response(
      JSON.stringify({
        success: true,
        run_id,
        summary: coverageSummary,
        gaps: gaps.slice(0, 50)
      }),
      { 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200 
      }
    );

  } catch (error) {
    console.error('[analyze-coverage-gaps] Error:', error);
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