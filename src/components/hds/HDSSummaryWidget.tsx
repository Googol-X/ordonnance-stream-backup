import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Calendar, TrendingUp, ExternalLink } from "lucide-react";
import { Link } from "react-router-dom";

interface HDSSummaryWidgetProps {
  lastAuditDate: string | null;
  currentScore: number;
  currentStatus: string;
  nextScheduledDate: string;
}

export const HDSSummaryWidget = ({
  lastAuditDate,
  currentScore,
  currentStatus,
  nextScheduledDate,
}: HDSSummaryWidgetProps) => {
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
    <Card className="border-primary/20 bg-gradient-to-br from-primary/5 to-background">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <TrendingUp className="h-5 w-5" />
          Surveillance HDS en Temps Réel
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-1">
            <p className="text-sm text-muted-foreground">Dernier audit</p>
            <p className="text-lg font-semibold">
              {lastAuditDate || "Non disponible"}
            </p>
          </div>
          <div className="space-y-1">
            <p className="text-sm text-muted-foreground">Score actuel</p>
            <p className={`text-3xl font-bold ${getScoreColor(currentScore)}`}>
              {currentScore}/100
            </p>
          </div>
        </div>

        <div className="space-y-1">
          <p className="text-sm text-muted-foreground">Statut</p>
          <Badge className={getStatusColor(currentStatus)}>
            {currentStatus}
          </Badge>
        </div>

        <div className="flex items-start gap-2 p-3 bg-muted/30 rounded-lg border">
          <Calendar className="h-5 w-5 text-primary mt-0.5" />
          <div className="flex-1">
            <p className="text-sm font-semibold">Prochain audit planifié</p>
            <p className="text-sm text-muted-foreground">{nextScheduledDate}</p>
          </div>
        </div>

        <div className="pt-2 flex gap-2">
          <Button asChild variant="outline" className="flex-1" size="sm">
            <Link to="/hds-audit-history">
              <ExternalLink className="h-4 w-4 mr-2" />
              Voir historique
            </Link>
          </Button>
          <Button asChild variant="outline" className="flex-1" size="sm">
            <Link to="/hds-logs">
              <ExternalLink className="h-4 w-4 mr-2" />
              Logs détaillés
            </Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
};
