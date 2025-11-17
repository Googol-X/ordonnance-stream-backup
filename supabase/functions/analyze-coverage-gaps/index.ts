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

    // Calculer la couverture avec seuil minimum (80%)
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
      tests_never_tested: neverTested.length,
      tests_detected_100_percent: perfectDetection.length,
      tests_detected_partial: partialDetection.length,
      tests_never_detected: neverDetected.length,
      tests_covered: testsCoveredSet.size,
      overall_coverage_rate: testedTests.length / allTests.length,
      cumulative_coverage_rate: testsCoveredSet.size / allTests.length,
      avg_detection_rate: testedTests.length > 0
        ? testedTests.reduce((sum, t) => sum + t.detection_rate, 0) / testedTests.length
        : 0,
      total_occurrences: testedTests.reduce((sum, t) => sum + t.total_occurrences, 0),
      total_detected: testedTests.reduce((sum, t) => sum + t.detected, 0),
      total_missed: testedTests.reduce((sum, t) => sum + t.missed, 0),
      total_gaps: gaps.length
    };

    console.log(`[analyze-coverage-gaps] ${gaps.length} tests avec problèmes de détection`);
    console.log(`[analyze-coverage-gaps] Couverture: ${(coverageSummary.cumulative_coverage_rate * 100).toFixed(1)}%`);

    const analysis = {
      run_id,
      analyzed_at: new Date().toISOString(),
      coverage_summary: coverageSummary,
      gaps: gaps.slice(0, 100), // Top 100 gaps
      never_tested: neverTested.slice(0, 50).map(t => ({
        test_key: t.test_key,
        canonical_name: t.canonical_name
      }))
    };

    // 5. Récupérer metadata actuel et enrichir
    const { data: currentRun } = await supabase
      .from('test_coverage_runs')
      .select('metadata_json')
      .eq('run_id', run_id)
      .single();

    const currentMetadata = currentRun?.metadata_json as any || {};

    // 6. Sauvegarder l'analyse
    await supabase
      .from('test_coverage_runs')
      .update({
        status: 'ANALYZED',
        metadata_json: {
          ...currentMetadata,
          analyzed_at: new Date().toISOString(),
          coverage_summary: coverageSummary,
          gaps: gaps.slice(0, 50) // Top 50 gaps
        }
      })
      .eq('run_id', run_id);

    return new Response(
      JSON.stringify({
        success: true,
        run_id,
        analysis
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