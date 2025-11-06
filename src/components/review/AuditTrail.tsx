import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Edit3, Check, X, Trash2 } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { fr } from "date-fns/locale";

interface AuditLog {
  audit_id: string;
  doc_id: string;
  action_type: string;
  before_json: any;
  after_json: any;
  field_name: string | null;
  justification: string | null;
  timestamp_utc: string;
  user_id: string | null;
}

interface AuditTrailProps {
  logs: AuditLog[];
}

export function AuditTrail({ logs }: AuditTrailProps) {
  const getActionIcon = (action: string) => {
    switch (action) {
      case "edit":
        return <Edit3 className="h-4 w-4" />;
      case "validate":
        return <Check className="h-4 w-4" />;
      case "reject":
        return <X className="h-4 w-4" />;
      case "delete":
        return <Trash2 className="h-4 w-4" />;
      default:
        return null;
    }
  };

  const getActionColor = (action: string) => {
    switch (action) {
      case "edit":
        return "default";
      case "validate":
        return "default";
      case "reject":
        return "destructive";
      case "delete":
        return "secondary";
      default:
        return "outline";
    }
  };

  const getActionLabel = (action: string) => {
    switch (action) {
      case "edit":
        return "Modification";
      case "validate":
        return "Validation";
      case "reject":
        return "Rejet";
      case "delete":
        return "Suppression";
      default:
        return action;
    }
  };

  if (!logs || logs.length === 0) {
    return (
      <Card className="p-6 text-center text-muted-foreground">
        <p>Aucune action enregistrée pour ce document</p>
      </Card>
    );
  }

  return (
    <ScrollArea className="h-full">
      <div className="space-y-3 p-4">
        {logs.map((log) => (
          <Card key={log.audit_id} className="p-4">
            <div className="flex items-start justify-between mb-2">
              <div className="flex items-center gap-2">
                {getActionIcon(log.action_type)}
                <Badge variant={getActionColor(log.action_type)}>
                  {getActionLabel(log.action_type)}
                </Badge>
                {log.field_name && (
                  <span className="text-sm text-muted-foreground">
                    → {log.field_name}
                  </span>
                )}
              </div>
              <span className="text-xs text-muted-foreground">
                {formatDistanceToNow(new Date(log.timestamp_utc), {
                  addSuffix: true,
                  locale: fr,
                })}
              </span>
            </div>

            {log.justification && (
              <div className="bg-muted p-2 rounded text-sm mb-2">
                <p className="font-medium">Justification:</p>
                <p className="text-muted-foreground">{log.justification}</p>
              </div>
            )}

            {log.before_json && log.after_json && (
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div>
                  <p className="font-medium mb-1">Avant:</p>
                  <pre className="bg-muted p-2 rounded overflow-auto max-h-32">
                    {JSON.stringify(log.before_json, null, 2)}
                  </pre>
                </div>
                <div>
                  <p className="font-medium mb-1">Après:</p>
                  <pre className="bg-muted p-2 rounded overflow-auto max-h-32">
                    {JSON.stringify(log.after_json, null, 2)}
                  </pre>
                </div>
              </div>
            )}
          </Card>
        ))}
      </div>
    </ScrollArea>
  );
}
