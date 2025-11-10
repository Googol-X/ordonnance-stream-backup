import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Calendar, Play, AlertTriangle, CheckCircle2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { useState } from "react";

export const HDSQuarterlyStatus = () => {
  const [running, setRunning] = useState(false);
  const { toast } = useToast();

  const runQuarterlyCheck = async () => {
    setRunning(true);
    try {
      const { data, error } = await supabase.functions.invoke("audit-hds-quarterly-check", {
        body: { triggered_by: "manual" },
      });

      if (error) throw error;

      toast({
        title: "Audit trimestriel complété",
        description: `Score: ${data.score}/100 - Status: ${data.status}`,
      });
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Erreur lors de l'audit",
        description: error.message,
      });
    } finally {
      setRunning(false);
    }
  };

  const getNextQuarterDate = () => {
    const now = new Date();
    const month = now.getMonth();
    const year = now.getFullYear();
    
    let nextQuarter;
    if (month < 3) nextQuarter = new Date(year, 3, 1);
    else if (month < 6) nextQuarter = new Date(year, 6, 1);
    else if (month < 9) nextQuarter = new Date(year, 9, 1);
    else nextQuarter = new Date(year + 1, 0, 1);

    return nextQuarter.toLocaleDateString("fr-FR", {
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Calendar className="h-5 w-5" />
          Audit Trimestriel Automatique
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-start gap-3 p-4 bg-muted/30 rounded-lg border">
          <CheckCircle2 className="h-5 w-5 text-green-500 mt-0.5" />
          <div className="flex-1">
            <p className="font-semibold">Cron Job Actif</p>
            <p className="text-sm text-muted-foreground">
              Planifié tous les trimestres (1er janvier, avril, juillet, octobre à 03h00 UTC)
            </p>
          </div>
          <Badge className="bg-green-500/10 text-green-500 border-green-500/20">
            Actif
          </Badge>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">Prochaine exécution</span>
            <span className="font-semibold">{getNextQuarterDate()}</span>
          </div>
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">Fréquence</span>
            <span className="font-semibold">Tous les 90 jours</span>
          </div>
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">Archive</span>
            <span className="font-semibold">hds-archive/YYYY/QX/</span>
          </div>
        </div>

        <div className="pt-4 border-t space-y-3">
          <h4 className="text-sm font-semibold">Critères de conformité</h4>
          <div className="grid gap-2">
            <div className="flex items-center gap-2 text-sm">
              <CheckCircle2 className="h-4 w-4 text-green-500" />
              <span>PII sanitized ≥ 99%</span>
            </div>
            <div className="flex items-center gap-2 text-sm">
              <CheckCircle2 className="h-4 w-4 text-green-500" />
              <span>Archivage actif</span>
            </div>
            <div className="flex items-center gap-2 text-sm">
              <CheckCircle2 className="h-4 w-4 text-green-500" />
              <span>Cron success rate ≥ 95%</span>
            </div>
            <div className="flex items-center gap-2 text-sm">
              <CheckCircle2 className="h-4 w-4 text-green-500" />
              <span>Alertes critiques = 0</span>
            </div>
            <div className="flex items-center gap-2 text-sm">
              <CheckCircle2 className="h-4 w-4 text-green-500" />
              <span>Audit errors ≤ 1%</span>
            </div>
          </div>
        </div>

        <div className="pt-4 border-t">
          <div className="flex items-start gap-2 p-3 bg-yellow-500/10 rounded-lg border border-yellow-500/20 mb-3">
            <AlertTriangle className="h-4 w-4 text-yellow-500 mt-0.5" />
            <p className="text-xs text-yellow-600 dark:text-yellow-400">
              Alerte automatique créée si score &lt; 90
            </p>
          </div>
          
          <Button 
            onClick={runQuarterlyCheck} 
            disabled={running}
            className="w-full"
          >
            <Play className="h-4 w-4 mr-2" />
            {running ? "Exécution en cours..." : "Exécuter l'audit maintenant"}
          </Button>
          <p className="text-xs text-muted-foreground text-center mt-2">
            Test manuel de l'audit trimestriel
          </p>
        </div>
      </CardContent>
    </Card>
  );
};
