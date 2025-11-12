import { useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/hooks/use-toast";

interface NewTest {
  test_key: string;
  canonical_name: string;
  synonyms: string[];
  panel_id: string | null;
  consignes?: string[];
  flags?: string[];
  delai_optimal_heures?: number | null;
}

interface UpdateTest {
  canonical_name?: string;
  synonyms?: string[];
  panel_id?: string | null;
}

interface UpdatePreanalytiques {
  consignes?: string[];
  flags?: string[];
  delai_optimal_heures?: number | null;
}

export const useTestsDictionaryAdmin = () => {
  const queryClient = useQueryClient();

  const createTest = useMutation({
    mutationFn: async (newTest: NewTest) => {
      // Insert into dictionnaire_tests
      const { data: testData, error: testError } = await supabase
        .from("dictionnaire_tests")
        .insert({
          test_key: newTest.test_key,
          canonical_name: newTest.canonical_name,
          synonyms: newTest.synonyms,
          panel_id: newTest.panel_id,
        })
        .select()
        .single();

      if (testError) throw testError;

      // Insert into dictionnaire_preanalytiques if consignes provided
      if (newTest.consignes || newTest.flags || newTest.delai_optimal_heures) {
        const { error: preError } = await supabase
          .from("dictionnaire_preanalytiques")
          .insert({
            test_key: newTest.test_key,
            consignes: newTest.consignes || [],
            flags: newTest.flags || [],
            delai_optimal_heures: newTest.delai_optimal_heures || null,
          });

        if (preError) throw preError;
      }

      return testData;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["tests-dictionary"] });
      toast({
        title: "Test créé",
        description: "Le test a été créé avec succès.",
      });
    },
    onError: (error: any) => {
      toast({
        title: "Erreur",
        description: error.message || "Impossible de créer le test.",
        variant: "destructive",
      });
    },
  });

  const updateTest = useMutation({
    mutationFn: async ({ testKey, updates }: { testKey: string; updates: UpdateTest }) => {
      const { data, error } = await supabase
        .from("dictionnaire_tests")
        .update(updates)
        .eq("test_key", testKey)
        .select()
        .single();

      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["tests-dictionary"] });
      toast({
        title: "Test modifié",
        description: "Le test a été modifié avec succès.",
      });
    },
    onError: (error: any) => {
      toast({
        title: "Erreur",
        description: error.message || "Impossible de modifier le test.",
        variant: "destructive",
      });
    },
  });

  const updatePreanalytiques = useMutation({
    mutationFn: async ({ testKey, updates }: { testKey: string; updates: UpdatePreanalytiques }) => {
      // Check if preanalytiques entry exists
      const { data: existing } = await supabase
        .from("dictionnaire_preanalytiques")
        .select("test_key")
        .eq("test_key", testKey)
        .maybeSingle();

      if (existing) {
        // Update existing
        const { data, error } = await supabase
          .from("dictionnaire_preanalytiques")
          .update(updates)
          .eq("test_key", testKey)
          .select()
          .single();

        if (error) throw error;
        return data;
      } else {
        // Insert new
        const { data, error } = await supabase
          .from("dictionnaire_preanalytiques")
          .insert({
            test_key: testKey,
            consignes: updates.consignes || [],
            flags: updates.flags || [],
            delai_optimal_heures: updates.delai_optimal_heures || null,
          })
          .select()
          .single();

        if (error) throw error;
        return data;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["tests-dictionary"] });
      toast({
        title: "Consignes modifiées",
        description: "Les consignes pré-analytiques ont été modifiées.",
      });
    },
    onError: (error: any) => {
      toast({
        title: "Erreur",
        description: error.message || "Impossible de modifier les consignes.",
        variant: "destructive",
      });
    },
  });

  const deleteTest = useMutation({
    mutationFn: async (testKey: string) => {
      // Delete preanalytiques first (foreign key)
      await supabase
        .from("dictionnaire_preanalytiques")
        .delete()
        .eq("test_key", testKey);

      // Delete test
      const { error } = await supabase
        .from("dictionnaire_tests")
        .delete()
        .eq("test_key", testKey);

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["tests-dictionary"] });
      toast({
        title: "Test supprimé",
        description: "Le test a été supprimé avec succès.",
      });
    },
    onError: (error: any) => {
      toast({
        title: "Erreur",
        description: error.message || "Impossible de supprimer le test.",
        variant: "destructive",
      });
    },
  });

  const duplicateTest = useMutation({
    mutationFn: async ({ testKey, newKey }: { testKey: string; newKey: string }) => {
      // Get original test
      const { data: originalTest, error: testError } = await supabase
        .from("dictionnaire_tests")
        .select("*")
        .eq("test_key", testKey)
        .single();

      if (testError) throw testError;

      // Get original preanalytiques
      const { data: originalPre } = await supabase
        .from("dictionnaire_preanalytiques")
        .select("*")
        .eq("test_key", testKey)
        .maybeSingle();

      // Insert duplicated test
      const { error: insertTestError } = await supabase
        .from("dictionnaire_tests")
        .insert({
          test_key: newKey,
          canonical_name: originalTest.canonical_name + " (copie)",
          synonyms: originalTest.synonyms,
          panel_id: originalTest.panel_id,
        });

      if (insertTestError) throw insertTestError;

      // Insert duplicated preanalytiques if exists
      if (originalPre) {
        const { error: insertPreError } = await supabase
          .from("dictionnaire_preanalytiques")
          .insert({
            test_key: newKey,
            consignes: originalPre.consignes,
            flags: originalPre.flags,
            delai_optimal_heures: originalPre.delai_optimal_heures,
          });

        if (insertPreError) throw insertPreError;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["tests-dictionary"] });
      toast({
        title: "Test dupliqué",
        description: "Le test a été dupliqué avec succès.",
      });
    },
    onError: (error: any) => {
      toast({
        title: "Erreur",
        description: error.message || "Impossible de dupliquer le test.",
        variant: "destructive",
      });
    },
  });

  return {
    createTest,
    updateTest,
    updatePreanalytiques,
    deleteTest,
    duplicateTest,
  };
};
