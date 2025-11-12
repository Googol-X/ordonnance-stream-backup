import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TestDictionary } from "@/hooks/useTestsDictionary";
import { Clock, AlertCircle, Tag, Edit, Copy, Trash2 } from "lucide-react";

interface TestCardProps {
  test: TestDictionary;
  onEdit?: (test: TestDictionary) => void;
  onDuplicate?: (test: TestDictionary) => void;
  onDelete?: (test: TestDictionary) => void;
  isAdmin?: boolean;
}

export const TestCard = ({ test, onEdit, onDuplicate, onDelete, isAdmin }: TestCardProps) => {
  return (
    <Card className="hover:shadow-md transition-shadow">
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex-1">
            <CardTitle className="text-lg">{test.canonical_name}</CardTitle>
            <CardDescription className="font-mono text-xs mt-1">
              {test.test_key}
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            {test.panel_id && (
              <Badge variant="secondary" className="shrink-0">
                {test.panel_id}
              </Badge>
            )}
            {isAdmin && (
              <div className="flex gap-1">
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-8 w-8 p-0"
                  onClick={() => onEdit?.(test)}
                  title="Modifier"
                >
                  <Edit className="h-4 w-4" />
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-8 w-8 p-0"
                  onClick={() => onDuplicate?.(test)}
                  title="Dupliquer"
                >
                  <Copy className="h-4 w-4" />
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-8 w-8 p-0 text-destructive hover:text-destructive"
                  onClick={() => onDelete?.(test)}
                  title="Supprimer"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            )}
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {/* Synonymes */}
        {test.synonyms.length > 0 && (
          <div className="space-y-1">
            <div className="flex items-center gap-1 text-sm text-muted-foreground">
              <Tag className="h-3 w-3" />
              <span className="font-medium">Synonymes</span>
            </div>
            <div className="flex flex-wrap gap-1">
              {test.synonyms.slice(0, 5).map((syn, idx) => (
                <Badge key={idx} variant="outline" className="text-xs">
                  {syn}
                </Badge>
              ))}
              {test.synonyms.length > 5 && (
                <Badge variant="outline" className="text-xs">
                  +{test.synonyms.length - 5}
                </Badge>
              )}
            </div>
          </div>
        )}

        {/* Consignes */}
        {test.consignes.length > 0 && (
          <div className="space-y-1">
            <div className="flex items-center gap-1 text-sm text-muted-foreground">
              <AlertCircle className="h-3 w-3" />
              <span className="font-medium">Consignes pré-analytiques</span>
            </div>
            <ul className="text-sm space-y-1 pl-4">
              {test.consignes.slice(0, 3).map((consigne, idx) => (
                <li key={idx} className="list-disc text-muted-foreground">
                  {consigne}
                </li>
              ))}
              {test.consignes.length > 3 && (
                <li className="text-xs text-muted-foreground italic">
                  +{test.consignes.length - 3} autres consignes
                </li>
              )}
            </ul>
          </div>
        )}

        {/* Flags & Délai */}
        <div className="flex items-center gap-4 text-xs text-muted-foreground pt-2 border-t">
          {test.flags.length > 0 && (
            <div className="flex items-center gap-1">
              <AlertCircle className="h-3 w-3" />
              {test.flags.length} flag{test.flags.length > 1 ? "s" : ""}
            </div>
          )}
          {test.delai_optimal_heures && (
            <div className="flex items-center gap-1">
              <Clock className="h-3 w-3" />
              {test.delai_optimal_heures}h
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
};
