import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useE2EMonitoring } from "@/hooks/useE2EMonitoring";
import { BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';
import { Camera, Upload, Mail, MessageSquare, Activity, Clock, Target, TrendingUp } from "lucide-react";
import { Button } from "@/components/ui/button";

const sourceIcons: Record<string, any> = {
  camera: Camera,
  manual_upload: Upload,
  email_inbox: Mail,
  whatsapp_mms: MessageSquare
};

const sourceLabels: Record<string, string> = {
  camera: 'Caméra',
  manual_upload: 'Upload',
  email_inbox: 'Email',
  whatsapp_mms: 'WhatsApp'
};

const statusColors = {
  PASS: 'hsl(var(--chart-2))',
  WARN: 'hsl(var(--chart-3))',
  FAIL: 'hsl(var(--chart-1))'
};

export default function E2EMonitoring() {
  const { runs, loading, latestRun, refresh } = useE2EMonitoring();

  if (loading) {
    return (
      <div className="container mx-auto p-6">
        <div className="flex items-center justify-center h-64">
          <Activity className="w-8 h-8 animate-spin text-primary" />
        </div>
      </div>
    );
  }

  // Prepare data for charts
  const latencyByChannel = latestRun?.cases.map(c => ({
    name: sourceLabels[c.source] || c.source,
    latency: c.latency_ms,
    icon: c.source
  })) || [];

  const confidenceByChannel = latestRun?.cases
    .filter(c => c.confidence !== undefined)
    .map(c => ({
      name: sourceLabels[c.source] || c.source,
      confidence: ((c.confidence || 0) * 100).toFixed(1),
      icon: c.source
    })) || [];

  const successRateData = [
    { name: 'PASS', value: runs.filter(r => r.status === 'PASS').length, color: statusColors.PASS },
    { name: 'WARN', value: runs.filter(r => r.status === 'WARN').length, color: statusColors.WARN },
    { name: 'FAIL', value: runs.filter(r => r.status === 'FAIL').length, color: statusColors.FAIL }
  ];

  const latencyTrend = runs.slice(0, 10).reverse().map((r, idx) => ({
    run: `#${idx + 1}`,
    p95: r.metrics.latency_p95_ms,
    timestamp: new Date(r.started_at).toLocaleTimeString()
  }));

  const confidenceTrend = runs.slice(0, 10).reverse().map((r, idx) => ({
    run: `#${idx + 1}`,
    avg: (r.metrics.avg_confidence * 100).toFixed(1),
    timestamp: new Date(r.started_at).toLocaleTimeString()
  }));

  return (
    <div className="container mx-auto p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Monitoring E2E</h1>
          <p className="text-muted-foreground">Tests automatisés 4 canaux en temps réel</p>
        </div>
        <Button onClick={refresh} variant="outline">
          <Activity className="w-4 h-4 mr-2" />
          Actualiser
        </Button>
      </div>

      {/* KPI Cards */}
      {latestRun && (
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium flex items-center gap-2">
                <Target className="w-4 h-4 text-primary" />
                Statut Global
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex items-center justify-between">
                <Badge variant={latestRun.status === 'PASS' ? 'default' : latestRun.status === 'WARN' ? 'secondary' : 'destructive'}>
                  {latestRun.status}
                </Badge>
                <span className="text-2xl font-bold">{latestRun.metrics.pass_rate}</span>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium flex items-center gap-2">
                <Clock className="w-4 h-4 text-chart-3" />
                Latence P95
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{latestRun.metrics.latency_p95_ms}ms</div>
              <p className="text-xs text-muted-foreground">95e percentile</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-chart-2" />
                Confiance Moy.
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{(latestRun.metrics.avg_confidence * 100).toFixed(1)}%</div>
              <p className="text-xs text-muted-foreground">OCR confidence</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium flex items-center gap-2">
                <Activity className="w-4 h-4 text-chart-4" />
                Total Runs
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{runs.length}</div>
              <p className="text-xs text-muted-foreground">Derniers tests</p>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Latency by Channel */}
        <Card>
          <CardHeader>
            <CardTitle>Latence par Canal</CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={300}>
              <BarChart data={latencyByChannel}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis dataKey="name" stroke="hsl(var(--muted-foreground))" />
                <YAxis stroke="hsl(var(--muted-foreground))" />
                <Tooltip 
                  contentStyle={{ 
                    backgroundColor: 'hsl(var(--card))', 
                    border: '1px solid hsl(var(--border))',
                    borderRadius: '6px'
                  }}
                />
                <Bar dataKey="latency" fill="hsl(var(--chart-1))" name="Latence (ms)" />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        {/* Confidence by Channel */}
        <Card>
          <CardHeader>
            <CardTitle>Confidence par Canal</CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={300}>
              <BarChart data={confidenceByChannel}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis dataKey="name" stroke="hsl(var(--muted-foreground))" />
                <YAxis stroke="hsl(var(--muted-foreground))" />
                <Tooltip 
                  contentStyle={{ 
                    backgroundColor: 'hsl(var(--card))', 
                    border: '1px solid hsl(var(--border))',
                    borderRadius: '6px'
                  }}
                />
                <Bar dataKey="confidence" fill="hsl(var(--chart-2))" name="Confidence (%)" />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        {/* Success Rate Distribution */}
        <Card>
          <CardHeader>
            <CardTitle>Répartition des Statuts</CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={300}>
              <PieChart>
                <Pie
                  data={successRateData}
                  cx="50%"
                  cy="50%"
                  labelLine={false}
                  label={(entry) => `${entry.name}: ${entry.value}`}
                  outerRadius={100}
                  fill="hsl(var(--primary))"
                  dataKey="value"
                >
                  {successRateData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip 
                  contentStyle={{ 
                    backgroundColor: 'hsl(var(--card))', 
                    border: '1px solid hsl(var(--border))',
                    borderRadius: '6px'
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        {/* Latency Trend */}
        <Card>
          <CardHeader>
            <CardTitle>Tendance Latence P95</CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={300}>
              <LineChart data={latencyTrend}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis dataKey="run" stroke="hsl(var(--muted-foreground))" />
                <YAxis stroke="hsl(var(--muted-foreground))" />
                <Tooltip 
                  contentStyle={{ 
                    backgroundColor: 'hsl(var(--card))', 
                    border: '1px solid hsl(var(--border))',
                    borderRadius: '6px'
                  }}
                />
                <Line type="monotone" dataKey="p95" stroke="hsl(var(--chart-3))" strokeWidth={2} name="P95 (ms)" />
              </LineChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      {/* Recent Runs Table */}
      <Card>
        <CardHeader>
          <CardTitle>Historique Récent</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            {runs.slice(0, 10).map((run) => (
              <div key={run.run_id} className="flex items-center justify-between p-4 border border-border rounded-lg hover:bg-accent/50 transition-colors">
                <div className="flex items-center gap-4">
                  <Badge variant={run.status === 'PASS' ? 'default' : run.status === 'WARN' ? 'secondary' : 'destructive'}>
                    {run.status}
                  </Badge>
                  <div>
                    <div className="font-medium text-sm">{run.run_id}</div>
                    <div className="text-xs text-muted-foreground">
                      {new Date(run.started_at).toLocaleString()}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-6 text-sm">
                  <div className="text-center">
                    <div className="font-medium">{run.metrics.pass_rate}</div>
                    <div className="text-xs text-muted-foreground">Pass Rate</div>
                  </div>
                  <div className="text-center">
                    <div className="font-medium">{run.metrics.latency_p95_ms}ms</div>
                    <div className="text-xs text-muted-foreground">P95</div>
                  </div>
                  <div className="text-center">
                    <div className="font-medium">{(run.metrics.avg_confidence * 100).toFixed(0)}%</div>
                    <div className="text-xs text-muted-foreground">Confidence</div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
