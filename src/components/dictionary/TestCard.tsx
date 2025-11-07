import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { TestDictionary } from "@/hooks/useTestsDictionary";
import { Clock, AlertCircle, Tag } from "lucide-react";

interface TestCardProps {
  test: TestDictionary;
}

export const TestCard = ({ test }: TestCardProps) => {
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
          {test.panel_id && (
            <Badge variant="secondary" className="shrink-0">
              {test.panel_id}
            </Badge>
          )}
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
