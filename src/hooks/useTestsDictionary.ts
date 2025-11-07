import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export interface TestDictionary {
  test_key: string;
  canonical_name: string;
  synonyms: string[];
  panel_id: string | null;
  consignes: string[];
  flags: string[];
  delai_optimal_heures: number | null;
}

export const useTestsDictionary = () => {
  return useQuery({
    queryKey: ["tests-dictionary"],
    queryFn: async () => {
      // Fetch tests and their pre-analytical instructions
      const { data: tests, error: testsError } = await supabase
        .from("dictionnaire_tests")
        .select("*")
        .order("canonical_name");

      if (testsError) throw testsError;

      const { data: preanalytiques, error: preError } = await supabase
        .from("dictionnaire_preanalytiques")
        .select("*");

      if (preError) throw preError;

      // Merge tests with their pre-analytical data
      const preanalytiquesMap = new Map(
        preanalytiques?.map((p) => [p.test_key, p]) || []
      );

      const merged: TestDictionary[] =
        tests?.map((test) => {
          const preanalytique = preanalytiquesMap.get(test.test_key);
          return {
            test_key: test.test_key,
            canonical_name: test.canonical_name,
            synonyms: test.synonyms || [],
            panel_id: test.panel_id,
            consignes: preanalytique?.consignes || [],
            flags: preanalytique?.flags || [],
            delai_optimal_heures: preanalytique?.delai_optimal_heures || null,
          };
        }) || [];

      return merged;
    },
  });
};

export const getUniquePanels = (tests: TestDictionary[]): string[] => {
  const panels = tests
    .map((t) => t.panel_id)
    .filter((p): p is string => p !== null);
  return Array.from(new Set(panels)).sort();
};
