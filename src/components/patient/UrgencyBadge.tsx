import { Badge } from "@/components/ui/badge";
import { AlertCircle, Clock, CheckCircle } from "lucide-react";

interface UrgencyBadgeProps {
  niveau: string;
  large?: boolean;
}

export function UrgencyBadge({ niveau, large = false }: UrgencyBadgeProps) {
  const getUrgenceConfig = (niveau: string) => {
    switch (niveau) {
      case "U1":
        return {
          label: "Urgent - Prioritaire",
          color: "bg-destructive text-destructive-foreground",
          icon: AlertCircle,
          description: "Analyse à réaliser en priorité",
        };
      case "U2":
        return {
          label: "Important",
          color: "bg-orange-500 text-white",
          icon: Clock,
          description: "Analyse à programmer rapidement",
        };
      case "U3":
        return {
          label: "Standard",
          color: "bg-yellow-500 text-black",
          icon: Clock,
          description: "Analyse dans les délais habituels",
        };
      case "U0":
        return {
          label: "Aucune urgence particulière",
          color: "bg-green-600 text-white",
          icon: CheckCircle,
          description: "Analyse standard sans urgence",
        };
      default:
        return {
          label: "Non défini",
          color: "bg-muted text-muted-foreground",
          icon: Clock,
          description: "Niveau d'urgence non spécifié",
        };
    }
  };

  const config = getUrgenceConfig(niveau);
  const Icon = config.icon;

  if (large) {
    return (
      <div className="space-y-2">
        <div
          className={`${config.color} inline-flex items-center gap-2 px-4 py-2 rounded-lg font-semibold text-lg`}
        >
          <Icon className="h-5 w-5" />
          {config.label}
        </div>
        <p className="text-sm text-muted-foreground">{config.description}</p>
      </div>
    );
  }

  return (
    <Badge className={config.color}>
      <Icon className="h-3 w-3 mr-1" />
      {config.label}
    </Badge>
  );
}
