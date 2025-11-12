import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

export interface UrgencyRule {
  id: string;
  rule_key: string;
  rule_type: "test_override" | "keyword_rule";
  urgence_niveau: "U1" | "U2" | "U3";
  reason: string | null;
  deadline_hours: number | null;
  score_weight: number;
  active: boolean;
  created_at: string;
  updated_at: string | null;
  updated_by: string | null;
}

export const useUrgencyRules = () => {
  const queryClient = useQueryClient();

  const { data: rules, isLoading } = useQuery({
    queryKey: ["urgency-rules"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("dictionnaire_urgences")
        .select("*")
        .order("urgence_niveau", { ascending: true })
        .order("score_weight", { ascending: false });

      if (error) throw error;
      return data as UrgencyRule[];
    },
  });

  const createRule = useMutation({
    mutationFn: async (rule: Omit<UrgencyRule, "id" | "created_at" | "updated_at" | "updated_by">) => {
      const { data: { user } } = await supabase.auth.getUser();
      
      const { data, error } = await supabase
        .from("dictionnaire_urgences")
        .insert({
          ...rule,
          updated_by: user?.id,
        })
        .select()
        .single();

      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["urgency-rules"] });
      toast.success("Règle créée avec succès");
    },
    onError: (error: any) => {
      toast.error("Erreur lors de la création: " + error.message);
    },
  });

  const updateRule = useMutation({
    mutationFn: async ({ id, ...updates }: Partial<UrgencyRule> & { id: string }) => {
      const { data: { user } } = await supabase.auth.getUser();
      
      const { data, error } = await supabase
        .from("dictionnaire_urgences")
        .update({
          ...updates,
          updated_by: user?.id,
        })
        .eq("id", id)
        .select()
        .single();

      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["urgency-rules"] });
      toast.success("Règle mise à jour");
    },
    onError: (error: any) => {
      toast.error("Erreur lors de la mise à jour: " + error.message);
    },
  });

  const toggleActive = useMutation({
    mutationFn: async ({ id, active }: { id: string; active: boolean }) => {
      const { data: { user } } = await supabase.auth.getUser();
      
      const { error } = await supabase
        .from("dictionnaire_urgences")
        .update({ 
          active,
          updated_by: user?.id,
        })
        .eq("id", id);

      if (error) throw error;
    },
    onSuccess: (_, { active }) => {
      queryClient.invalidateQueries({ queryKey: ["urgency-rules"] });
      toast.success(active ? "Règle activée" : "Règle désactivée");
    },
    onError: (error: any) => {
      toast.error("Erreur: " + error.message);
    },
  });

  const deleteRule = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from("dictionnaire_urgences")
        .delete()
        .eq("id", id);

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["urgency-rules"] });
      toast.success("Règle supprimée");
    },
    onError: (error: any) => {
      toast.error("Erreur lors de la suppression: " + error.message);
    },
  });

  return {
    rules,
    isLoading,
    createRule: createRule.mutate,
    updateRule: updateRule.mutate,
    toggleActive: (id: string, active: boolean) => toggleActive.mutate({ id, active }),
    deleteRule: deleteRule.mutate,
  };
};
