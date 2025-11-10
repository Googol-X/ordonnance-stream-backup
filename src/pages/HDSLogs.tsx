import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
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
import { FileDown, Activity, CheckCircle2, XCircle } from "lucide-react";
import { format } from "date-fns";

interface AuditLog {
  id: string;
  created_at_utc: string;
  event: string;
  actor_user_id: string | null;
  duration_ms: number | null;
  success: boolean;
  error_message: string | null;
  details_json: any;
}

const HDSLogs = () => {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const { toast } = useToast();

  useEffect(() => {
    fetchLogs();

    // Log access
    supabase.from("audit_logs").insert({
      event: "hds_monitoring_view",
      action: "view_logs",
      success: true,
      details_json: { page: "hds-logs" },
    });
  }, []);

  const fetchLogs = async () => {
    try {
      const { data, error } = await supabase
        .from("audit_logs")
        .select("*")
        .eq("function_name", "audit-hds-quarterly-check")
        .order("created_at_utc", { ascending: false })
        .limit(100);

      if (error) throw error;
      setLogs(data || []);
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

  const exportToCSV = () => {
    const headers = [
      "Horodatage",
      "Event",
      "Actor",
      "Duration (ms)",
      "Success",
      "Error Message",
    ];
    const rows = logs.map((log) => [
      log.created_at_utc,
      log.event,
      log.actor_user_id || "system",
      log.duration_ms || "",
      log.success ? "true" : "false",
      log.error_message || "",
    ]);

    const csv = [headers, ...rows].map((row) => row.join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `hds-audit-logs-${format(new Date(), "yyyy-MM-dd")}.csv`;
    a.click();
    URL.revokeObjectURL(url);

    toast({
      title: "Export réussi",
      description: "Les logs ont été exportés en CSV",
    });
  };

  return (
    <div className="min-h-screen bg-background p-6">
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Activity className="h-8 w-8 text-primary" />
            <div>
              <h1 className="text-3xl font-bold">Logs Audits HDS</h1>
              <p className="text-muted-foreground">
                100 derniers événements d'audit trimestriel
              </p>
            </div>
          </div>
          <Button onClick={exportToCSV} disabled={logs.length === 0}>
            <FileDown className="h-4 w-4 mr-2" />
            Exporter CSV
          </Button>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Historique des événements</CardTitle>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="text-center py-8 text-muted-foreground">
                Chargement des logs...
              </div>
            ) : logs.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                Aucun log disponible
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Horodatage</TableHead>
                    <TableHead>Event</TableHead>
                    <TableHead>Actor</TableHead>
                    <TableHead>Duration</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Message</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {logs.map((log) => (
                    <TableRow key={log.id}>
                      <TableCell className="font-mono text-xs">
                        {format(new Date(log.created_at_utc), "dd/MM/yyyy HH:mm:ss")}
                      </TableCell>
                      <TableCell>{log.event}</TableCell>
                      <TableCell className="font-mono text-xs">
                        {log.actor_user_id?.substring(0, 8) || "system"}
                      </TableCell>
                      <TableCell>
                        {log.duration_ms ? `${log.duration_ms}ms` : "-"}
                      </TableCell>
                      <TableCell>
                        {log.success ? (
                          <Badge className="bg-green-500/10 text-green-500 border-green-500/20">
                            <CheckCircle2 className="h-3 w-3 mr-1" />
                            Success
                          </Badge>
                        ) : (
                          <Badge className="bg-red-500/10 text-red-500 border-red-500/20">
                            <XCircle className="h-3 w-3 mr-1" />
                            Error
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="max-w-xs truncate">
                        {log.error_message || "-"}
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

export default HDSLogs;
