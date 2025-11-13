import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Clock, Flag, AlertCircle, CheckCircle2 } from "lucide-react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";

interface RecognizedTest {
  test_key: string;
  canonical_name?: string;
  consignes?: string[];
  flags?: string[];
  delai_optimal_heures?: number;
  confidence?: number;
}

interface RecognizedTestsDetailsProps {
  tests: RecognizedTest[];
}

export function RecognizedTestsDetails({ tests }: RecognizedTestsDetailsProps) {
  if (!tests || tests.length === 0) {
    return (
      <Card>
        <CardContent className="pt-6">
          <p className="text-muted-foreground text-center">Aucun test reconnu</p>
        </CardContent>
      </Card>
    );
  }

  const getConfidenceBadge = (confidence?: number) => {
    if (!confidence) return null;
    
    const percentage = Math.round(confidence * 100);
    let variant: "default" | "secondary" | "destructive" = "default";
    
    if (percentage >= 80) variant = "default";
    else if (percentage >= 60) variant = "secondary";
    else variant = "destructive";
    
    return (
      <Badge variant={variant} className="ml-2">
        {percentage}% confiance
      </Badge>
    );
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <CheckCircle2 className="h-5 w-5 text-primary" />
          Tests reconnus ({tests.length})
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ScrollArea className="h-[500px] pr-4">
          <div className="space-y-4">
            {tests.map((test, index) => (
              <Card key={index} className="border-border/50">
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between">
                    <div className="space-y-1">
                      <CardTitle className="text-lg">
                        {test.canonical_name || test.test_key}
                      </CardTitle>
                      <p className="text-sm text-muted-foreground font-mono">
                        {test.test_key}
                      </p>
                    </div>
                    {getConfidenceBadge(test.confidence)}
                  </div>
                </CardHeader>
                
                <CardContent className="space-y-3">
                  {/* Délai optimal */}
                  {test.delai_optimal_heures && (
                    <div className="flex items-center gap-2 text-sm">
                      <Clock className="h-4 w-4 text-primary" />
                      <span className="font-medium">Délai optimal:</span>
                      <span className="text-muted-foreground">
                        {test.delai_optimal_heures}h
                      </span>
                    </div>
                  )}

                  {/* Flags */}
                  {test.flags && test.flags.length > 0 && (
                    <div className="space-y-2">
                      <div className="flex items-center gap-2 text-sm font-medium">
                        <Flag className="h-4 w-4 text-destructive" />
                        <span>Flags:</span>
                      </div>
                      <div className="flex flex-wrap gap-2 ml-6">
                        {test.flags.map((flag, i) => (
                          <Badge key={i} variant="destructive" className="text-xs">
                            {flag}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Consignes */}
                  {test.consignes && test.consignes.length > 0 && (
                    <>
                      <Separator className="my-3" />
                      <div className="space-y-2">
                        <div className="flex items-center gap-2 text-sm font-medium">
                          <AlertCircle className="h-4 w-4 text-primary" />
                          <span>Consignes pré-analytiques:</span>
                        </div>
                        <ul className="ml-6 space-y-1 text-sm text-muted-foreground list-disc">
                          {test.consignes.map((consigne, i) => (
                            <li key={i}>{consigne}</li>
                          ))}
                        </ul>
                      </div>
                    </>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        </ScrollArea>
      </CardContent>
    </Card>
  );
}
