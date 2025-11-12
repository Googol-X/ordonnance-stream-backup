import { useState } from "react";
import { Siren, Plus, Filter, Search, Power, PowerOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useUrgencyRules } from "@/hooks/useUrgencyRules";
import { UrgencyRuleDialog } from "@/components/urgency/UrgencyRuleDialog";

type UrgencyLevel = "all" | "U1" | "U2" | "U3";
type RuleType = "all" | "test_override" | "keyword_rule";

export default function UrgencyDictionary() {
  const { rules, isLoading, toggleActive, deleteRule } = useUrgencyRules();
  const [searchTerm, setSearchTerm] = useState("");
  const [urgencyFilter, setUrgencyFilter] = useState<UrgencyLevel>("all");
  const [typeFilter, setTypeFilter] = useState<RuleType>("all");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<any>(null);

  const filteredRules = rules?.filter((rule) => {
    const matchesSearch = 
      rule.rule_key.toLowerCase().includes(searchTerm.toLowerCase()) ||
      rule.reason?.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesUrgency = urgencyFilter === "all" || rule.urgence_niveau === urgencyFilter;
    const matchesType = typeFilter === "all" || rule.rule_type === typeFilter;
    return matchesSearch && matchesUrgency && matchesType;
  });

  const getUrgencyColor = (niveau: string) => {
    switch (niveau) {
      case "U1": return "bg-red-500/10 text-red-500 border-red-500/20";
      case "U2": return "bg-orange-500/10 text-orange-500 border-orange-500/20";
      case "U3": return "bg-yellow-500/10 text-yellow-500 border-yellow-500/20";
      default: return "bg-muted text-muted-foreground";
    }
  };

  const getRuleTypeLabel = (type: string) => {
    return type === "test_override" ? "Test" : "Mot-clé";
  };

  const stats = {
    total: rules?.length || 0,
    active: rules?.filter(r => r.active).length || 0,
    u1: rules?.filter(r => r.urgence_niveau === "U1").length || 0,
    u2: rules?.filter(r => r.urgence_niveau === "U2").length || 0,
    u3: rules?.filter(r => r.urgence_niveau === "U3").length || 0,
  };

  return (
    <div className="container mx-auto py-8 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold flex items-center gap-2">
            <Siren className="h-8 w-8 text-primary" />
            Dictionnaire d'Urgences
          </h1>
          <p className="text-muted-foreground mt-2">
            Gérez les règles de détection d'urgence pour l'analyse des prescriptions
          </p>
        </div>
        <Button onClick={() => { setEditingRule(null); setDialogOpen(true); }}>
          <Plus className="mr-2 h-4 w-4" />
          Ajouter une règle
        </Button>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-5 gap-4">
        <Card>
          <CardHeader className="pb-3">
            <CardDescription>Total</CardDescription>
            <CardTitle className="text-2xl">{stats.total}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-3">
            <CardDescription>Actives</CardDescription>
            <CardTitle className="text-2xl text-green-500">{stats.active}</CardTitle>
          </CardHeader>
        </Card>
        <Card className="border-red-500/20">
          <CardHeader className="pb-3">
            <CardDescription className="text-red-500">U1 Vitale</CardDescription>
            <CardTitle className="text-2xl text-red-500">{stats.u1}</CardTitle>
          </CardHeader>
        </Card>
        <Card className="border-orange-500/20">
          <CardHeader className="pb-3">
            <CardDescription className="text-orange-500">U2 Urgente</CardDescription>
            <CardTitle className="text-2xl text-orange-500">{stats.u2}</CardTitle>
          </CardHeader>
        </Card>
        <Card className="border-yellow-500/20">
          <CardHeader className="pb-3">
            <CardDescription className="text-yellow-500">U3 Semi-urgente</CardDescription>
            <CardTitle className="text-2xl text-yellow-500">{stats.u3}</CardTitle>
          </CardHeader>
        </Card>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="pt-6">
          <div className="flex gap-4">
            <div className="flex-1">
              <div className="relative">
                <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Rechercher par clé ou raison..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-10"
                />
              </div>
            </div>
            <Select value={urgencyFilter} onValueChange={(v) => setUrgencyFilter(v as UrgencyLevel)}>
              <SelectTrigger className="w-40">
                <Filter className="mr-2 h-4 w-4" />
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tous niveaux</SelectItem>
                <SelectItem value="U1">U1 - Vitale</SelectItem>
                <SelectItem value="U2">U2 - Urgente</SelectItem>
                <SelectItem value="U3">U3 - Semi-urgente</SelectItem>
              </SelectContent>
            </Select>
            <Select value={typeFilter} onValueChange={(v) => setTypeFilter(v as RuleType)}>
              <SelectTrigger className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tous types</SelectItem>
                <SelectItem value="test_override">Tests</SelectItem>
                <SelectItem value="keyword_rule">Mots-clés</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* Table */}
      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Statut</TableHead>
                <TableHead>Urgence</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Clé</TableHead>
                <TableHead>Raison</TableHead>
                <TableHead className="text-center">Score</TableHead>
                <TableHead className="text-center">Délai (h)</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={8} className="text-center py-8 text-muted-foreground">
                    Chargement...
                  </TableCell>
                </TableRow>
              ) : filteredRules?.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="text-center py-8 text-muted-foreground">
                    Aucune règle trouvée
                  </TableCell>
                </TableRow>
              ) : (
                filteredRules?.map((rule) => (
                  <TableRow key={rule.id} className={!rule.active ? "opacity-50" : ""}>
                    <TableCell>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => toggleActive(rule.id, !rule.active)}
                      >
                        {rule.active ? (
                          <Power className="h-4 w-4 text-green-500" />
                        ) : (
                          <PowerOff className="h-4 w-4 text-muted-foreground" />
                        )}
                      </Button>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className={getUrgencyColor(rule.urgence_niveau)}>
                        {rule.urgence_niveau}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary">{getRuleTypeLabel(rule.rule_type)}</Badge>
                    </TableCell>
                    <TableCell className="font-mono text-sm">{rule.rule_key}</TableCell>
                    <TableCell className="max-w-md truncate">{rule.reason}</TableCell>
                    <TableCell className="text-center font-semibold">{rule.score_weight}</TableCell>
                    <TableCell className="text-center">{rule.deadline_hours}h</TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-2">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => { setEditingRule(rule); setDialogOpen(true); }}
                        >
                          Modifier
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            if (confirm("Supprimer cette règle ?")) {
                              deleteRule(rule.id);
                            }
                          }}
                        >
                          Supprimer
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Dialog */}
      <UrgencyRuleDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        editingRule={editingRule}
      />
    </div>
  );
}
