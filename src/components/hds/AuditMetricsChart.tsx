import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell } from "recharts";

interface AuditMetrics {
  pii_rate: number;
  archivage_active: boolean;
  cron_rate: number;
  critical_alerts: number;
  error_rate: number;
}

interface AuditMetricsChartProps {
  metrics: AuditMetrics;
}

export const AuditMetricsChart = ({ metrics }: AuditMetricsChartProps) => {
  const data = [
    {
      name: "PII Sanitization",
      value: metrics.pii_rate,
      threshold: 99,
      unit: "%",
    },
    {
      name: "Archivage",
      value: metrics.archivage_active ? 100 : 0,
      threshold: 100,
      unit: "%",
    },
    {
      name: "Cron Success",
      value: metrics.cron_rate,
      threshold: 95,
      unit: "%",
    },
    {
      name: "Alertes Critiques",
      value: metrics.critical_alerts === 0 ? 100 : 0,
      threshold: 100,
      unit: "",
      inverse: true, // 0 alerts = good
    },
    {
      name: "Audit Errors",
      value: metrics.error_rate <= 1 ? 100 : ((2 - metrics.error_rate) / 2) * 100,
      threshold: 99,
      unit: "%",
    },
  ];

  const getColor = (value: number, threshold: number) => {
    if (value >= threshold) return "hsl(var(--chart-2))"; // Green
    if (value >= threshold - 10) return "hsl(var(--chart-3))"; // Yellow
    return "hsl(var(--chart-1))"; // Red
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Critères de Conformité HDS</CardTitle>
      </CardHeader>
      <CardContent>
        <ResponsiveContainer width="100%" height={300}>
          <BarChart data={data}>
            <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
            <XAxis
              dataKey="name"
              className="text-xs"
              stroke="hsl(var(--muted-foreground))"
              angle={-45}
              textAnchor="end"
              height={80}
            />
            <YAxis
              domain={[0, 100]}
              className="text-xs"
              stroke="hsl(var(--muted-foreground))"
            />
            <Tooltip
              contentStyle={{
                backgroundColor: "hsl(var(--background))",
                border: "1px solid hsl(var(--border))",
                borderRadius: "6px",
              }}
              formatter={(value: number, name: string, props: any) => [
                `${value.toFixed(1)}${props.payload.unit}`,
                props.payload.name,
              ]}
            />
            <Bar dataKey="value" radius={[4, 4, 0, 0]}>
              {data.map((entry, index) => (
                <Cell key={`cell-${index}`} fill={getColor(entry.value, entry.threshold)} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
        <div className="mt-4 space-y-2">
          <div className="flex items-center gap-2 text-sm">
            <div className="w-3 h-3 rounded-full" style={{ backgroundColor: "hsl(var(--chart-2))" }} />
            <span className="text-muted-foreground">Conforme (≥ seuil)</span>
          </div>
          <div className="flex items-center gap-2 text-sm">
            <div className="w-3 h-3 rounded-full" style={{ backgroundColor: "hsl(var(--chart-3))" }} />
            <span className="text-muted-foreground">Attention (&lt; seuil 10%)</span>
          </div>
          <div className="flex items-center gap-2 text-sm">
            <div className="w-3 h-3 rounded-full" style={{ backgroundColor: "hsl(var(--chart-1))" }} />
            <span className="text-muted-foreground">Non-conforme</span>
          </div>
        </div>
      </CardContent>
    </Card>
  );
};
