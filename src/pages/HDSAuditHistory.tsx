import { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { History, FileJson, User } from "lucide-react";
import { format } from "date-fns";

interface ManualRun {
  id: string;
  executed_at: string;
  executed_by: string | null;
  score: number;
  status: string;
  report_id: string | null;
  archive_path: string | null;
  pii_rate: number | null;
  cron_rate: number | null;
  alert_count: number;
  error_rate: number | null;
}

const HDSAuditHistory = () => {
  const [runs, setRuns] = useState<ManualRun[]>([]);
  const [loading, setLoading] = useState(true);
  const { toast } = useToast();

  useEffect(() => {
    fetchHistory();

    // Log access
    supabase.from("audit_logs").insert({
      event: "hds_monitoring_view",
      action: "view_history",
      success: true,
      details_json: { page: "hds-audit-history" },
    });
  }, []);

  const fetchHistory = async () => {
    try {
      const { data, error } = await supabase
        .from("hds_audit_manual_runs")
        .select("*")
        .order("executed_at", { ascending: false });

      if (error) throw error;
      setRuns(data || []);
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Erreur de chargement",
        description: error.message,
      });
    } finally {
      setLoading(false);
    }
  };

  const getStatusColor = (status: string) => {
    if (status === "HDS_COMPLIANT") return "bg-green-500/10 text-green-500 border-green-500/20";
    if (status === "HDS_WARNING") return "bg-yellow-500/10 text-yellow-500 border-yellow-500/20";
    return "bg-red-500/10 text-red-500 border-red-500/20";
  };

  const getScoreColor = (score: number) => {
    if (score >= 90) return "text-green-500";
    if (score >= 70) return "text-yellow-500";
    return "text-red-500";
  };

  return (
    <div className="min-h-screen bg-background p-6">
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="flex items-center gap-3">
          <History className="h-8 w-8 text-primary" />
          <div>
            <h1 className="text-3xl font-bold">Historique des Audits Manuels</h1>
            <p className="text-muted-foreground">
              Traçabilité complète des tests manuels d'audit HDS
            </p>
          </div>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Tests manuels exécutés</CardTitle>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="text-center py-8 text-muted-foreground">
                Chargement de l'historique...
              </div>
            ) : runs.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                Aucun test manuel enregistré
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Score</TableHead>
                    <TableHead>Statut</TableHead>
                    <TableHead>Utilisateur</TableHead>
                    <TableHead>Métriques</TableHead>
                    <TableHead>Rapport</TableHead>
                    <TableHead>Archive</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {runs.map((run) => (
                    <TableRow key={run.id}>
                      <TableCell className="font-mono text-xs">
                        {format(new Date(run.executed_at), "dd/MM/yyyy HH:mm")}
                      </TableCell>
                      <TableCell>
                        <span className={`text-2xl font-bold ${getScoreColor(run.score)}`}>
                          {run.score}
                        </span>
                        <span className="text-sm text-muted-foreground">/100</span>
                      </TableCell>
                      <TableCell>
                        <Badge className={getStatusColor(run.status)}>
                          {run.status}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <User className="h-4 w-4 text-muted-foreground" />
                          <span className="font-mono text-xs">
                            {run.executed_by?.substring(0, 8) || "system"}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="space-y-1 text-xs">
                          {run.pii_rate !== null && (
                            <div>PII: {run.pii_rate.toFixed(1)}%</div>
                          )}
                          {run.cron_rate !== null && (
                            <div>Cron: {run.cron_rate.toFixed(1)}%</div>
                          )}
                          <div>Alertes: {run.alert_count}</div>
                        </div>
                      </TableCell>
                      <TableCell>
                        {run.report_id && (
                          <code className="text-xs bg-muted px-2 py-1 rounded">
                            {run.report_id.substring(0, 8)}
                          </code>
                        )}
                      </TableCell>
                      <TableCell>
                        {run.archive_path && (
                          <div className="flex items-center gap-2">
                            <FileJson className="h-4 w-4" />
                            <code className="text-xs">{run.archive_path}</code>
                          </div>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

export default HDSAuditHistory;
