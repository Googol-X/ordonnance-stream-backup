import { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Activity, TrendingUp, Clock, AlertTriangle, CheckCircle2, Download, Calendar } from "lucide-react";
import { usePilotShadow } from "@/hooks/usePilotShadow";
import { usePilotDashboard } from "@/hooks/usePilotDashboard";

export default function PilotDashboard() {
  const { recentRuns, loadRecentRuns } = usePilotShadow();
  const { dailyKPIs, loadDailyKPIs, computeDailyCheck, exportDailyJSON, loading } = usePilotDashboard();
  const [selectedRun, setSelectedRun] = useState<string>("");
  const [channelFilter, setChannelFilter] = useState<string>("all");

  useEffect(() => {
    loadRecentRuns();
  }, []);

  useEffect(() => {
    if (selectedRun) {
      loadDailyKPIs(selectedRun);
    }
  }, [selectedRun]);

  const currentRun = recentRuns.find((r) => r.run_id === selectedRun);
  const latestKPI = dailyKPIs[0];

  const getChannels = () => {
    if (!latestKPI?.channel_stats) return [];
    return Object.keys(latestKPI.channel_stats);
  };

  const filteredAnomalies =
    latestKPI?.anomalies?.filter((a: any) => {
      if (channelFilter === "all") return true;
      const doc = currentRun?.docs_processing?.find((d: any) => d.doc_id === a.doc_id);
      return (doc as any)?.channel === channelFilter;
    }) || [];

  const cumulativeKPIs = dailyKPIs.length > 0 ? {
    docs_processed: dailyKPIs.reduce((sum, k) => sum + k.docs_processed, 0),
    avg_pass_rate: (dailyKPIs.reduce((sum, k) => sum + (k.pass_rate || 0), 0) / dailyKPIs.length).toFixed(2),
    avg_confidence: (dailyKPIs.reduce((sum, k) => sum + (k.avg_confidence || 0), 0) / dailyKPIs.length).toFixed(3),
    avg_consignes: (dailyKPIs.reduce((sum, k) => sum + (k.consignes_count_avg || 0), 0) / dailyKPIs.length).toFixed(2),
  } : null;

  return (
    <div className="container mx-auto p-6 space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Pilote PREPROD Dashboard</h1>
          <p className="text-muted-foreground">Suivi quotidien et KPIs cumulés</p>
        </div>
        <div className="flex gap-2">
          <Select value={selectedRun} onValueChange={setSelectedRun}>
            <SelectTrigger className="w-64">
              <SelectValue placeholder="Sélectionner un pilote..." />
            </SelectTrigger>
            <SelectContent>
              {recentRuns.map((run) => (
                <SelectItem key={run.run_id} value={run.run_id}>
                  {run.pilot_name} ({run.batch_size} docs)
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {selectedRun && (
            <Button
              onClick={() => computeDailyCheck(selectedRun)}
              disabled={loading}
              variant="outline"
            >
              <Calendar className="w-4 h-4 mr-2" />
              Calculer Check du Jour
            </Button>
          )}
        </div>
      </div>

      {!selectedRun && (
        <Card>
          <CardContent className="pt-6 text-center text-muted-foreground">
            Sélectionnez un pilote pour voir les KPIs
          </CardContent>
        </Card>
      )}

      {selectedRun && latestKPI && (
        <>
          {/* KPIs du Jour */}
          <div>
            <h2 className="text-xl font-semibold mb-4 text-foreground flex items-center gap-2">
              <Activity className="w-5 h-5" />
              KPIs du Jour ({latestKPI.snapshot_date})
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">Pass Rate</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold text-foreground">
                    {latestKPI.pass_rate?.toFixed(1) || 0}%
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">
                    {latestKPI.docs_processed} docs traités
                  </p>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">Confidence Moyenne</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold text-foreground">
                    {latestKPI.avg_confidence?.toFixed(2) || "N/A"}
                  </div>
                  <Badge variant={latestKPI.avg_confidence && latestKPI.avg_confidence >= 0.85 ? "default" : "secondary"}>
                    {latestKPI.avg_confidence && latestKPI.avg_confidence >= 0.85 ? "✓ Cible" : "⚠ Sous cible"}
                  </Badge>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">Consignes Moy.</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold text-foreground">
                    {latestKPI.consignes_count_avg?.toFixed(1) || 0}
                  </div>
                  <Badge variant={latestKPI.consignes_count_avg && latestKPI.consignes_count_avg >= 2.5 ? "default" : "secondary"}>
                    {latestKPI.consignes_count_avg && latestKPI.consignes_count_avg >= 2.5 ? "✓ OK" : "⚠ Faible"}
                  </Badge>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">Latence P95</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold text-foreground">
                    {latestKPI.latency_p95_ms ? (latestKPI.latency_p95_ms / 1000).toFixed(1) : 0}s
                  </div>
                  <Badge variant={latestKPI.latency_p95_ms && latestKPI.latency_p95_ms < 15000 ? "default" : "destructive"}>
                    {latestKPI.latency_p95_ms && latestKPI.latency_p95_ms < 15000 ? "✓ Rapide" : "⚠ Lent"}
                  </Badge>
                </CardContent>
              </Card>
            </div>
          </div>

          {/* KPIs Cumulés */}
          {cumulativeKPIs && (
            <div>
              <h2 className="text-xl font-semibold mb-4 text-foreground flex items-center gap-2">
                <TrendingUp className="w-5 h-5" />
                KPIs Cumulés (Toute la Période)
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm font-medium text-muted-foreground">Docs Totaux</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="text-2xl font-bold text-foreground">{cumulativeKPIs.docs_processed}</div>
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm font-medium text-muted-foreground">Pass Rate Moyen</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="text-2xl font-bold text-foreground">{cumulativeKPIs.avg_pass_rate}%</div>
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm font-medium text-muted-foreground">Confidence Moy.</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="text-2xl font-bold text-foreground">{cumulativeKPIs.avg_confidence}</div>
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm font-medium text-muted-foreground">Consignes Moy.</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="text-2xl font-bold text-foreground">{cumulativeKPIs.avg_consignes}</div>
                  </CardContent>
                </Card>
              </div>
            </div>
          )}

          {/* Stats par Canal */}
          {latestKPI.channel_stats && Object.keys(latestKPI.channel_stats).length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Activity className="w-5 h-5" />
                  Répartition par Canal
                </CardTitle>
                <CardDescription>Performance par source d'ingestion</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                  {Object.entries(latestKPI.channel_stats).map(([channel, stats]: [string, any]) => (
                    <div key={channel} className="border border-border rounded-lg p-4">
                      <div className="font-medium text-foreground mb-2">{channel}</div>
                      <div className="text-sm text-muted-foreground">
                        <div>Docs: {stats.count}</div>
                        <div>Pass: {stats.pass_rate?.toFixed(1) || 0}%</div>
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Anomalies */}
          <Card>
            <CardHeader>
              <div className="flex justify-between items-center">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <AlertTriangle className="w-5 h-5" />
                    Anomalies Détectées
                  </CardTitle>
                  <CardDescription>{filteredAnomalies.length} anomalie(s)</CardDescription>
                </div>
                <div className="flex gap-2 items-center">
                  <Select value={channelFilter} onValueChange={setChannelFilter}>
                    <SelectTrigger className="w-32">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Tous canaux</SelectItem>
                      {getChannels().map((ch) => (
                        <SelectItem key={ch} value={ch}>
                          {ch}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => exportDailyJSON(latestKPI)}
                  >
                    <Download className="w-4 h-4 mr-2" />
                    Export JSON
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              {filteredAnomalies.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  <CheckCircle2 className="w-12 h-12 mx-auto mb-2 text-green-500" />
                  Aucune anomalie détectée
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Doc ID</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead>Détail</TableHead>
                      <TableHead>Action</TableHead>
                      <TableHead>Statut</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredAnomalies.map((anomaly, idx) => (
                      <TableRow key={idx}>
                        <TableCell className="font-mono text-sm">{anomaly.doc_id}</TableCell>
                        <TableCell>
                          <Badge variant={anomaly.type === "FAILED" ? "destructive" : "secondary"}>
                            {anomaly.type}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">{anomaly.detail}</TableCell>
                        <TableCell className="text-sm">{anomaly.action}</TableCell>
                        <TableCell>
                          <Badge variant="outline">{anomaly.statut}</Badge>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>

          {/* Historique Quotidien */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Clock className="w-5 h-5" />
                Historique Quotidien
              </CardTitle>
              <CardDescription>{dailyKPIs.length} snapshot(s)</CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Docs</TableHead>
                    <TableHead>Pass Rate</TableHead>
                    <TableHead>Confidence</TableHead>
                    <TableHead>Consignes</TableHead>
                    <TableHead>P95</TableHead>
                    <TableHead>PII Safe</TableHead>
                    <TableHead>Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {dailyKPIs.map((kpi) => (
                    <TableRow key={kpi.snapshot_id}>
                      <TableCell className="font-medium">{kpi.snapshot_date}</TableCell>
                      <TableCell>{kpi.docs_processed}</TableCell>
                      <TableCell>{kpi.pass_rate?.toFixed(1) || 0}%</TableCell>
                      <TableCell>{kpi.avg_confidence?.toFixed(2) || "N/A"}</TableCell>
                      <TableCell>{kpi.consignes_count_avg?.toFixed(1) || 0}</TableCell>
                      <TableCell>{kpi.latency_p95_ms ? (kpi.latency_p95_ms / 1000).toFixed(1) + "s" : "N/A"}</TableCell>
                      <TableCell>
                        <Badge variant={kpi.no_pii_in_logs ? "default" : "destructive"}>
                          {kpi.no_pii_in_logs ? "✓" : "✗"}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => exportDailyJSON(kpi)}
                        >
                          <Download className="w-4 h-4" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
