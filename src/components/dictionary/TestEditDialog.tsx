import { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { TestDictionary } from "@/hooks/useTestsDictionary";
import { Badge } from "@/components/ui/badge";
import { X } from "lucide-react";

interface TestEditDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  test: TestDictionary | null;
  mode: "create" | "edit" | "duplicate";
  panels: string[];
  onSave: (data: any) => void;
}

const AVAILABLE_FLAGS = [
  { id: "jeune_strict", label: "Jeûne strict requis" },
  { id: "timing_matin", label: "Prélèvement le matin" },
  { id: "temperature_controlee", label: "Température contrôlée" },
  { id: "lumiere_protege", label: "Protégé de la lumière" },
  { id: "urgent", label: "Traitement urgent" },
];

export const TestEditDialog = ({ open, onOpenChange, test, mode, panels, onSave }: TestEditDialogProps) => {
  const [formData, setFormData] = useState({
    test_key: "",
    canonical_name: "",
    synonyms: [] as string[],
    panel_id: null as string | null,
    consignes: [] as string[],
    flags: [] as string[],
    delai_optimal_heures: null as number | null,
  });

  const [newSynonym, setNewSynonym] = useState("");
  const [newConsigne, setNewConsigne] = useState("");
  const [newPanelName, setNewPanelName] = useState("");

  useEffect(() => {
    if (test && (mode === "edit" || mode === "duplicate")) {
      setFormData({
        test_key: mode === "duplicate" ? "" : test.test_key,
        canonical_name: mode === "duplicate" ? test.canonical_name + " (copie)" : test.canonical_name,
        synonyms: [...test.synonyms],
        panel_id: test.panel_id,
        consignes: [...test.consignes],
        flags: [...test.flags],
        delai_optimal_heures: test.delai_optimal_heures,
      });
    } else if (mode === "create") {
      setFormData({
        test_key: "",
        canonical_name: "",
        synonyms: [],
        panel_id: null,
        consignes: [],
        flags: [],
        delai_optimal_heures: null,
      });
    }
  }, [test, mode, open]);

  const handleSave = () => {
    if (!formData.test_key || !formData.canonical_name) {
      return;
    }
    onSave(formData);
    onOpenChange(false);
  };

  const addSynonym = () => {
    if (newSynonym.trim() && !formData.synonyms.includes(newSynonym.trim())) {
      setFormData({ ...formData, synonyms: [...formData.synonyms, newSynonym.trim()] });
      setNewSynonym("");
    }
  };

  const removeSynonym = (syn: string) => {
    setFormData({ ...formData, synonyms: formData.synonyms.filter((s) => s !== syn) });
  };

  const addConsigne = () => {
    if (newConsigne.trim() && !formData.consignes.includes(newConsigne.trim())) {
      setFormData({ ...formData, consignes: [...formData.consignes, newConsigne.trim()] });
      setNewConsigne("");
    }
  };

  const removeConsigne = (cons: string) => {
    setFormData({ ...formData, consignes: formData.consignes.filter((c) => c !== cons) });
  };

  const toggleFlag = (flagId: string) => {
    if (formData.flags.includes(flagId)) {
      setFormData({ ...formData, flags: formData.flags.filter((f) => f !== flagId) });
    } else {
      setFormData({ ...formData, flags: [...formData.flags, flagId] });
    }
  };

  const allPanels = newPanelName.trim() 
    ? [...panels, newPanelName.trim()]
    : panels;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {mode === "create" && "Créer un nouveau test"}
            {mode === "edit" && "Modifier le test"}
            {mode === "duplicate" && "Dupliquer le test"}
          </DialogTitle>
          <DialogDescription>
            Remplissez les informations du test et ses consignes pré-analytiques
          </DialogDescription>
        </DialogHeader>

        <Tabs defaultValue="general" className="w-full">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="general">Informations générales</TabsTrigger>
            <TabsTrigger value="preanalytique">Consignes pré-analytiques</TabsTrigger>
          </TabsList>

          <TabsContent value="general" className="space-y-4 mt-4">
            <div className="space-y-2">
              <Label htmlFor="test_key">Clé du test *</Label>
              <Input
                id="test_key"
                value={formData.test_key}
                onChange={(e) => setFormData({ ...formData, test_key: e.target.value })}
                placeholder="ex: hemoglobine"
                disabled={mode === "edit"}
              />
              <p className="text-xs text-muted-foreground">Format: snake_case, minuscules, sans accents</p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="canonical_name">Nom canonique *</Label>
              <Input
                id="canonical_name"
                value={formData.canonical_name}
                onChange={(e) => setFormData({ ...formData, canonical_name: e.target.value })}
                placeholder="ex: Hémoglobine"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="panel_id">Panel</Label>
              <Select
                value={formData.panel_id || "none"}
                onValueChange={(value) => setFormData({ ...formData, panel_id: value === "none" ? null : value })}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Sélectionner un panel" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Aucun panel</SelectItem>
                  {allPanels.map((panel) => (
                    <SelectItem key={panel} value={panel}>
                      {panel}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <div className="flex gap-2 mt-2">
                <Input
                  placeholder="Créer un nouveau panel"
                  value={newPanelName}
                  onChange={(e) => setNewPanelName(e.target.value)}
                />
                <Button
                  variant="outline"
                  onClick={() => {
                    if (newPanelName.trim()) {
                      setFormData({ ...formData, panel_id: newPanelName.trim() });
                    }
                  }}
                >
                  Créer
                </Button>
              </div>
            </div>

            <div className="space-y-2">
              <Label>Synonymes</Label>
              <div className="flex gap-2">
                <Input
                  placeholder="Ajouter un synonyme"
                  value={newSynonym}
                  onChange={(e) => setNewSynonym(e.target.value)}
                  onKeyPress={(e) => e.key === "Enter" && (e.preventDefault(), addSynonym())}
                />
                <Button onClick={addSynonym} variant="outline">
                  Ajouter
                </Button>
              </div>
              <div className="flex flex-wrap gap-2 mt-2">
                {formData.synonyms.map((syn) => (
                  <Badge key={syn} variant="secondary" className="gap-1">
                    {syn}
                    <X className="h-3 w-3 cursor-pointer" onClick={() => removeSynonym(syn)} />
                  </Badge>
                ))}
              </div>
            </div>
          </TabsContent>

          <TabsContent value="preanalytique" className="space-y-4 mt-4">
            <div className="space-y-2">
              <Label>Consignes pré-analytiques</Label>
              <div className="flex gap-2">
                <Input
                  placeholder="Ajouter une consigne"
                  value={newConsigne}
                  onChange={(e) => setNewConsigne(e.target.value)}
                  onKeyPress={(e) => e.key === "Enter" && (e.preventDefault(), addConsigne())}
                />
                <Button onClick={addConsigne} variant="outline">
                  Ajouter
                </Button>
              </div>
              <div className="space-y-2 mt-2">
                {formData.consignes.map((cons, idx) => (
                  <div key={idx} className="flex items-center gap-2 p-2 bg-secondary/50 rounded">
                    <span className="flex-1 text-sm">{cons}</span>
                    <X className="h-4 w-4 cursor-pointer" onClick={() => removeConsigne(cons)} />
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <Label>Flags</Label>
              <div className="space-y-2">
                {AVAILABLE_FLAGS.map((flag) => (
                  <div key={flag.id} className="flex items-center space-x-2">
                    <Checkbox
                      id={flag.id}
                      checked={formData.flags.includes(flag.id)}
                      onCheckedChange={() => toggleFlag(flag.id)}
                    />
                    <Label htmlFor={flag.id} className="font-normal cursor-pointer">
                      {flag.label}
                    </Label>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="delai_optimal">Délai optimal (heures)</Label>
              <Input
                id="delai_optimal"
                type="number"
                value={formData.delai_optimal_heures || ""}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    delai_optimal_heures: e.target.value ? parseInt(e.target.value) : null,
                  })
                }
                placeholder="ex: 24"
              />
            </div>
          </TabsContent>
        </Tabs>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Annuler
          </Button>
          <Button onClick={handleSave} disabled={!formData.test_key || !formData.canonical_name}>
            {mode === "create" ? "Créer" : "Enregistrer"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
