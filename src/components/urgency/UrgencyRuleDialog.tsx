import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useUrgencyRules, UrgencyRule } from "@/hooks/useUrgencyRules";

interface UrgencyRuleDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingRule?: UrgencyRule | null;
}

type FormData = Omit<UrgencyRule, "id" | "created_at" | "updated_at" | "updated_by">;

export function UrgencyRuleDialog({ open, onOpenChange, editingRule }: UrgencyRuleDialogProps) {
  const { createRule, updateRule } = useUrgencyRules();
  
  const { register, handleSubmit, reset, setValue, watch, formState: { errors } } = useForm<FormData>({
    defaultValues: {
      rule_key: "",
      rule_type: "test_override",
      urgence_niveau: "U2",
      reason: "",
      deadline_hours: 24,
      score_weight: 5,
      active: true,
    },
  });

  const ruleType = watch("rule_type");
  const urgenceNiveau = watch("urgence_niveau");

  useEffect(() => {
    if (editingRule) {
      reset({
        rule_key: editingRule.rule_key,
        rule_type: editingRule.rule_type,
        urgence_niveau: editingRule.urgence_niveau,
        reason: editingRule.reason || "",
        deadline_hours: editingRule.deadline_hours || 24,
        score_weight: editingRule.score_weight,
        active: editingRule.active,
      });
    } else {
      reset({
        rule_key: "",
        rule_type: "test_override",
        urgence_niveau: "U2",
        reason: "",
        deadline_hours: 24,
        score_weight: 5,
        active: true,
      });
    }
  }, [editingRule, reset]);

  const onSubmit = (data: FormData) => {
    if (editingRule) {
      updateRule({ id: editingRule.id, ...data });
    } else {
      createRule(data);
    }
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[600px]">
        <form onSubmit={handleSubmit(onSubmit)}>
          <DialogHeader>
            <DialogTitle>
              {editingRule ? "Modifier la règle" : "Ajouter une règle"}
            </DialogTitle>
            <DialogDescription>
              {editingRule 
                ? "Modifiez les paramètres de la règle d'urgence" 
                : "Créez une nouvelle règle de détection d'urgence"}
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 py-4">
            {/* Type de règle */}
            <div className="grid gap-2">
              <Label>Type de règle</Label>
              <Select 
                value={ruleType} 
                onValueChange={(v) => setValue("rule_type", v as "test_override" | "keyword_rule")}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="test_override">Test médical</SelectItem>
                  <SelectItem value="keyword_rule">Mot-clé</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Clé */}
            <div className="grid gap-2">
              <Label htmlFor="rule_key">
                {ruleType === "test_override" ? "Clé du test" : "Mot-clé"}
              </Label>
              <Input
                id="rule_key"
                placeholder={ruleType === "test_override" ? "troponine_i" : "STAT"}
                {...register("rule_key", { required: "Champ obligatoire" })}
              />
              {errors.rule_key && (
                <p className="text-sm text-destructive">{errors.rule_key.message}</p>
              )}
            </div>

            {/* Niveau d'urgence */}
            <div className="grid gap-2">
              <Label>Niveau d'urgence</Label>
              <Select 
                value={urgenceNiveau} 
                onValueChange={(v) => setValue("urgence_niveau", v as "U1" | "U2" | "U3")}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="U1">U1 - Urgence vitale (1-6h)</SelectItem>
                  <SelectItem value="U2">U2 - Urgente (12-48h)</SelectItem>
                  <SelectItem value="U3">U3 - Semi-urgente (48-168h)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Raison */}
            <div className="grid gap-2">
              <Label htmlFor="reason">Raison médicale</Label>
              <Textarea
                id="reason"
                placeholder="Suspicion d'infarctus du myocarde - dosage urgent"
                {...register("reason")}
              />
            </div>

            {/* Score et délai */}
            <div className="grid grid-cols-2 gap-4">
              <div className="grid gap-2">
                <Label htmlFor="score_weight">Score de pondération</Label>
                <Input
                  id="score_weight"
                  type="number"
                  min="1"
                  max="100"
                  {...register("score_weight", { 
                    required: "Champ obligatoire",
                    min: { value: 1, message: "Minimum 1" },
                    max: { value: 100, message: "Maximum 100" },
                  })}
                />
                {errors.score_weight && (
                  <p className="text-sm text-destructive">{errors.score_weight.message}</p>
                )}
              </div>

              <div className="grid gap-2">
                <Label htmlFor="deadline_hours">Délai maximum (heures)</Label>
                <Input
                  id="deadline_hours"
                  type="number"
                  min="1"
                  {...register("deadline_hours", { 
                    required: "Champ obligatoire",
                    min: { value: 1, message: "Minimum 1h" },
                  })}
                />
                {errors.deadline_hours && (
                  <p className="text-sm text-destructive">{errors.deadline_hours.message}</p>
                )}
              </div>
            </div>

            {/* Actif */}
            <div className="flex items-center justify-between">
              <Label htmlFor="active">Règle active</Label>
              <Switch
                id="active"
                checked={watch("active")}
                onCheckedChange={(checked) => setValue("active", checked)}
              />
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Annuler
            </Button>
            <Button type="submit">
              {editingRule ? "Mettre à jour" : "Créer"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
