import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FileText, Clock, CheckCircle, AlertTriangle, Eye } from "lucide-react";
import { format } from "date-fns";
import { fr } from "date-fns/locale";
import { useNavigate } from "react-router-dom";

interface DocumentCardProps {
  document: {
    doc_id: string;
    created_at_utc: string;
    status: string;
    confidence_global: number | null;
    urgence_niveau: string | null;
  };
}

export default function DocumentCard({ document }: DocumentCardProps) {
  const navigate = useNavigate();

  const getStatusIcon = () => {
    switch (document.status) {
      case "SUCCESS":
        return <CheckCircle className="h-4 w-4 text-success" />;
      case "PENDING":
        return <Clock className="h-4 w-4 text-warning" />;
      case "FAILED":
        return <AlertTriangle className="h-4 w-4 text-destructive" />;
      default:
        return <FileText className="h-4 w-4" />;
    }
  };

  const getStatusLabel = () => {
    switch (document.status) {
      case "SUCCESS":
        return "Analysé";
      case "PENDING":
        return "En cours";
      case "FAILED":
        return "Échec";
      default:
        return document.status;
    }
  };

  const getUrgenceBadge = () => {
    if (!document.urgence_niveau) return null;

    const variants: Record<string, "destructive" | "default" | "secondary"> = {
      U1: "destructive",
      U2: "default",
      U3: "secondary",
    };

    return (
      <Badge variant={variants[document.urgence_niveau] || "secondary"}>
        {document.urgence_niveau}
      </Badge>
    );
  };

  return (
    <Card className="hover:shadow-md transition-shadow">
      <CardHeader className="pb-3">
        <CardTitle className="text-sm flex items-center justify-between">
          <div className="flex items-center gap-2">
            {getStatusIcon()}
            <span className="font-mono text-xs">{document.doc_id.substring(0, 12)}...</span>
          </div>
          {getUrgenceBadge()}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="text-xs text-muted-foreground">
          {format(new Date(document.created_at_utc), "d MMMM yyyy 'à' HH:mm", { locale: fr })}
        </div>
        
        <div className="flex items-center justify-between">
          <Badge variant="outline">{getStatusLabel()}</Badge>
          {document.confidence_global && (
            <span className="text-xs text-muted-foreground">
              Confiance: {Math.round(document.confidence_global * 100)}%
            </span>
          )}
        </div>

        <Button 
          variant="secondary" 
          size="sm" 
          className="w-full"
          onClick={() => navigate(`/patient/dossier/${document.doc_id}`)}
        >
          <Eye className="h-4 w-4 mr-2" />
          Voir les détails
        </Button>
      </CardContent>
    </Card>
  );
}
