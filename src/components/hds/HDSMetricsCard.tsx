import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Shield, Lock, CheckCircle2, AlertTriangle } from "lucide-react";

interface HDSMetricsCardProps {
  score: number;
  status: string;
  certificationDate: string;
  locked: boolean;
}

export const HDSMetricsCard = ({
  score,
  status,
  certificationDate,
  locked,
}: HDSMetricsCardProps) => {
  const getStatusColor = (status: string) => {
    if (status === "HDS_COMPLIANT") return "bg-green-500/10 text-green-500 border-green-500/20";
    if (status === "PENDING") return "bg-yellow-500/10 text-yellow-500 border-yellow-500/20";
    return "bg-red-500/10 text-red-500 border-red-500/20";
  };

  const getScoreColor = (score: number) => {
    if (score >= 90) return "text-green-500";
    if (score >= 70) return "text-yellow-500";
    return "text-red-500";
  };

  return (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-sm font-medium">Score HDS</CardTitle>
          <Shield className="h-4 w-4 text-muted-foreground" />
        </CardHeader>
        <CardContent>
          <div className={`text-2xl font-bold ${getScoreColor(score)}`}>
            {score}/100
          </div>
          <p className="text-xs text-muted-foreground">
            Certification {certificationDate}
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-sm font-medium">Statut</CardTitle>
          <CheckCircle2 className="h-4 w-4 text-muted-foreground" />
        </CardHeader>
        <CardContent>
          <Badge className={getStatusColor(status)}>
            {status === "HDS_COMPLIANT" ? "Conforme" : status}
          </Badge>
          <p className="text-xs text-muted-foreground mt-2">
            {status === "HDS_COMPLIANT" ? "Tous les critères respectés" : "En cours de validation"}
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-sm font-medium">Configuration</CardTitle>
          <Lock className="h-4 w-4 text-muted-foreground" />
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold">
            {locked ? (
              <span className="text-green-500">Verrouillée</span>
            ) : (
              <span className="text-yellow-500">Ouverte</span>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            {locked ? "Production sécurisée" : "Mode développement"}
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-sm font-medium">Surveillance</CardTitle>
          <AlertTriangle className="h-4 w-4 text-muted-foreground" />
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold text-green-500">Active</div>
          <p className="text-xs text-muted-foreground">
            Cron jobs opérationnels
          </p>
        </CardContent>
      </Card>
    </div>
  );
};
