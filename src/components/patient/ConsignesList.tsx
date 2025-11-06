import { CheckCircle, Clock, AlertTriangle, Snowflake, User } from "lucide-react";
import { Badge } from "@/components/ui/badge";

interface ConsignesListProps {
  consignes: string[];
}

export function ConsignesList({ consignes }: ConsignesListProps) {
  if (!consignes || consignes.length === 0) {
    return (
      <div className="flex items-center gap-2 text-muted-foreground">
        <CheckCircle className="h-5 w-5 text-green-500" />
        <span className="text-sm italic">Aucune contrainte particulière</span>
      </div>
    );
  }

  // Remove duplicates and categorize
  const uniqueConsignes = Array.from(new Set(consignes));
  
  const categorized = {
    jeun: [] as string[],
    timing: [] as string[],
    restrictions: [] as string[],
    transport: [] as string[],
    preparation: [] as string[],
    autres: [] as string[],
  };

  uniqueConsignes.forEach(consigne => {
    const lower = consigne.toLowerCase();
    if (lower.includes("jeun") || lower.includes("jeûn")) {
      categorized.jeun.push(consigne);
    } else if (lower.includes("matin") || lower.includes("repos") || lower.includes("07h") || lower.includes("08h")) {
      categorized.timing.push(consigne);
    } else if (lower.includes("alcool") || lower.includes("effort") || lower.includes("sport") || lower.includes("tabac") || lower.includes("supplémentation")) {
      categorized.restrictions.push(consigne);
    } else if (lower.includes("glace") || lower.includes("transport") || lower.includes("froid")) {
      categorized.transport.push(consigne);
    } else if (lower.includes("toilette") || lower.includes("éjaculation") || lower.includes("milieu de jet")) {
      categorized.preparation.push(consigne);
    } else {
      categorized.autres.push(consigne);
    }
  });

  const getIcon = (category: string) => {
    switch (category) {
      case "jeun":
        return <AlertTriangle className="h-5 w-5 text-orange-500" />;
      case "timing":
        return <Clock className="h-5 w-5 text-blue-500" />;
      case "restrictions":
        return <AlertTriangle className="h-5 w-5 text-red-500" />;
      case "transport":
        return <Snowflake className="h-5 w-5 text-cyan-500" />;
      case "preparation":
        return <User className="h-5 w-5 text-purple-500" />;
      default:
        return <CheckCircle className="h-5 w-5 text-primary" />;
    }
  };

  const getLabel = (category: string) => {
    switch (category) {
      case "jeun":
        return "Jeûne requis";
      case "timing":
        return "Horaires spécifiques";
      case "restrictions":
        return "Restrictions";
      case "transport":
        return "Transport";
      case "preparation":
        return "Préparation";
      default:
        return "Autres consignes";
    }
  };

  return (
    <div className="space-y-4">
      {Object.entries(categorized).map(([category, items]) => {
        if (items.length === 0) return null;
        return (
          <div key={category}>
            <Badge variant="outline" className="mb-2">
              {getLabel(category)}
            </Badge>
            <ul className="space-y-2">
              {items.map((consigne, index) => (
                <li key={index} className="flex items-start gap-3">
                  {getIcon(category)}
                  <span className="text-sm leading-relaxed">{consigne}</span>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}
