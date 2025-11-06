import { useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { CheckCircle, AlertTriangle, FileText, TrendingUp, TrendingDown } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Skeleton } from "@/components/ui/skeleton";
import { ScrollArea } from "@/components/ui/scroll-area";

interface ParsedResultsProps {
  docId: string;
}

interface ParsedTest {
  test_key: string;
  raw_label: string;
  valeur: number | null;
  unite: string | null;
  ref_min: number | null;
  ref_max: number | null;
  confidence_ligne: number;
  panel_id: string | null;
  flags: string[];
}

export const ParsedResults = ({ docId }: ParsedResultsProps) => {
  const [tests, setTests] = useState<ParsedTest[]>([]);
  const [stats, setStats] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchResults = async () => {
      setLoading(true);
      
      const { data, error } = await supabase
        .from("parsed_tests")
        .select("tests_json, stats_json")
        .eq("doc_id", docId)
        .single();

      if (error) {
        console.error("Erreur de chargement des résultats:", error);
      } else if (data) {
        setTests(data.tests_json as unknown as ParsedTest[]);
        setStats(data.stats_json);
      }

      setLoading(false);
    };

    fetchResults();
  }, [docId]);

  const isOutOfRange = (test: ParsedTest) => {
    if (!test.valeur || test.ref_min === null || test.ref_max === null) return false;
    return test.valeur < test.ref_min || test.valeur > test.ref_max;
  };

  const getStatusIcon = (test: ParsedTest) => {
    if (test.flags.includes("low_confidence")) {
      return <AlertTriangle className="h-5 w-5 text-yellow-500" />;
    }
    if (isOutOfRange(test)) {
      return test.valeur! > test.ref_max! 
        ? <TrendingUp className="h-5 w-5 text-red-500" /> 
        : <TrendingDown className="h-5 w-5 text-red-500" />;
    }
    return <CheckCircle className="h-5 w-5 text-green-500" />;
  };

  if (loading) {
    return (
      <Card className="w-full max-w-4xl mx-auto">
        <CardHeader>
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-4 w-96 mt-2" />
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            {[1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-20 w-full" />
            ))}
          </div>
        </CardContent>
      </Card>
    );
  }

  const testsByPanel = tests.reduce((acc, test) => {
    const panel = test.panel_id || "autres";
    if (!acc[panel]) acc[panel] = [];
    acc[panel].push(test);
    return acc;
  }, {} as Record<string, ParsedTest[]>);

  return (
    <Card className="w-full max-w-4xl mx-auto">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <FileText className="h-6 w-6 text-primary" />
          Résultats de l'Analyse
        </CardTitle>
        <CardDescription>
          Document ID: <span className="font-mono text-foreground">{docId}</span>
        </CardDescription>

        {stats && (
          <div className="flex gap-4 mt-4">
            <Badge variant="secondary" className="text-sm">
              {stats.nb_tests_valides} tests valides
            </Badge>
            <Badge variant="outline" className="text-sm">
              {stats.nb_lignes_detectees} lignes détectées
            </Badge>
            {stats.nb_low_confidence > 0 && (
              <Badge variant="destructive" className="text-sm">
                {stats.nb_low_confidence} faible confiance
              </Badge>
            )}
          </div>
        )}
      </CardHeader>

      <CardContent>
        <ScrollArea className="h-[600px] pr-4">
          <div className="space-y-6">
            {Object.entries(testsByPanel).map(([panel, panelTests]) => (
              <div key={panel} className="space-y-3">
                {panel !== "autres" && (
                  <h3 className="font-semibold text-lg capitalize border-b pb-2">
                    Panel {panel}
                  </h3>
                )}

                {panelTests.map((test, idx) => (
                  <Card key={idx} className={`${isOutOfRange(test) ? "border-destructive" : ""}`}>
                    <CardContent className="p-4">
                      <div className="flex items-start justify-between">
                        <div className="flex-1">
                          <div className="flex items-center gap-2 mb-2">
                            {getStatusIcon(test)}
                            <h4 className="font-semibold">{test.raw_label}</h4>
                            <Badge variant="outline" className="text-xs">
                              {(test.confidence_ligne * 100).toFixed(0)}% confiance
                            </Badge>
                          </div>

                          <div className="grid grid-cols-2 gap-4 text-sm">
                            <div>
                              <span className="text-muted-foreground">Valeur: </span>
                              <span className={`font-medium ${isOutOfRange(test) ? "text-destructive" : ""}`}>
                                {test.valeur !== null ? test.valeur : "N/A"} {test.unite || ""}
                              </span>
                            </div>

                            {test.ref_min !== null && test.ref_max !== null && (
                              <div>
                                <span className="text-muted-foreground">Référence: </span>
                                <span className="font-medium">
                                  {test.ref_min} - {test.ref_max} {test.unite || ""}
                                </span>
                              </div>
                            )}
                          </div>

                          {test.flags.length > 0 && (
                            <div className="flex gap-1 mt-2">
                              {test.flags.map((flag, i) => (
                                <Badge key={i} variant="secondary" className="text-xs">
                                  {flag.replace("_", " ")}
                                </Badge>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            ))}
          </div>
        </ScrollArea>
      </CardContent>
    </Card>
  );
};
