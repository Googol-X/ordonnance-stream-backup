import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { AlertCircle, Clock } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

interface UrgencyPanelProps {
  rulesOutput: any;
  override: any;
  onOverride: (override: any) => void;
  consignesOverride: any;
  onConsignesOverride: (consignes: any) => void;
}

export function UrgencyPanel({
  rulesOutput,
  override,
  onOverride,
  consignesOverride,
  onConsignesOverride,
}: UrgencyPanelProps) {
  const [justification, setJustification] = useState("");
  const [newLevel, setNewLevel] = useState("");

  const currentUrgence = override || rulesOutput?.urgence_json;
  const currentConsignes = consignesOverride || rulesOutput?.consignes_json;

  const getUrgenceColor = (niveau: string) => {
    switch (niveau) {
      case "U1":
        return "destructive";
      case "U2":
        return "default";
      case "U3":
        return "secondary";
      default:
        return "outline";
    }
  };

  const handleOverride = () => {
    if (!newLevel) {
      toast.error("Sélectionnez un niveau d'urgence");
      return;
    }
    if (!justification) {
      toast.error("Justification requise pour modifier l'urgence");
      return;
    }

    onOverride({
      niveau: newLevel,
      reason: justification,
      overridden_by: "operator",
      overridden_at: new Date().toISOString(),
      original_urgence: currentUrgence,
    });

    toast.success("Urgence modifiée");
    setJustification("");
    setNewLevel("");
  };

  return (
    <div className="space-y-4 p-4">
      <Card className="p-4">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-semibold">Niveau d'Urgence Actuel</h3>
          {override && (
            <Badge variant="outline" className="text-xs">
              Modifié
            </Badge>
          )}
        </div>

        <div className="flex items-center gap-4 mb-4">
          <Badge
            variant={getUrgenceColor(currentUrgence?.niveau)}
            className="text-lg px-4 py-2"
          >
            {currentUrgence?.niveau || "N/A"}
          </Badge>

          {currentUrgence?.deadline_hours && (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Clock className="h-4 w-4" />
              <span>{currentUrgence.deadline_hours}h</span>
            </div>
          )}
        </div>

        {currentUrgence?.reason && (
          <div className="flex items-start gap-2 text-sm bg-muted p-3 rounded">
            <AlertCircle className="h-4 w-4 mt-0.5" />
            <p>{currentUrgence.reason}</p>
          </div>
        )}

        {currentUrgence?.scores && (
          <div className="mt-4 text-xs text-muted-foreground space-y-1">
            <p>Scores détaillés:</p>
            <pre className="bg-muted p-2 rounded overflow-auto">
              {JSON.stringify(currentUrgence.scores, null, 2)}
            </pre>
          </div>
        )}
      </Card>

      <Card className="p-4">
        <h3 className="font-semibold mb-3">Modifier l'Urgence</h3>

        <div className="space-y-3">
          <div>
            <Label htmlFor="new-level">Nouveau Niveau</Label>
            <Select value={newLevel} onValueChange={setNewLevel}>
              <SelectTrigger id="new-level">
                <SelectValue placeholder="Sélectionner" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="U1">U1 - Critique</SelectItem>
                <SelectItem value="U2">U2 - Prioritaire</SelectItem>
                <SelectItem value="U3">U3 - Standard</SelectItem>
                <SelectItem value="U0">U0 - Aucune urgence</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div>
            <Label htmlFor="justification">Justification (obligatoire)</Label>
            <Textarea
              id="justification"
              value={justification}
              onChange={(e) => setJustification(e.target.value)}
              placeholder="Expliquez la raison du changement..."
              rows={3}
            />
          </div>

          <Button onClick={handleOverride} className="w-full">
            Appliquer la Modification
          </Button>
        </div>
      </Card>

      <Card className="p-4">
        <h3 className="font-semibold mb-3">Consignes Pré-analytiques</h3>
        <ul className="space-y-2">
          {currentConsignes?.length > 0 ? (
            currentConsignes.map((consigne: string, i: number) => (
              <li key={i} className="text-sm flex items-start gap-2">
                <span className="text-primary">•</span>
                <span>{consigne}</span>
              </li>
            ))
          ) : (
            <p className="text-sm text-muted-foreground">
              Aucune consigne associée
            </p>
          )}
        </ul>
      </Card>

      {rulesOutput?.flags_json && rulesOutput.flags_json.length > 0 && (
        <Card className="p-4">
          <h3 className="font-semibold mb-3">Flags</h3>
          <div className="flex flex-wrap gap-2">
            {rulesOutput.flags_json.map((flag: string, i: number) => (
              <Badge key={i} variant="outline">
                {flag}
              </Badge>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
