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
  canonical_name: string;
  raw_label: string;
  confidence: number;
  panel_id: string | null;
}

const ParsedResults = ({ docId }: ParsedResultsProps) => {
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
          Tests Identifiés
          {stats && (
            <Badge variant="secondary" className="ml-2">
              {stats.nb_tests_identifies || 0} tests
            </Badge>
          )}
        </CardTitle>
        <CardDescription>
          Document ID: <span className="font-mono text-foreground">{docId}</span>
        </CardDescription>

        {stats && (
          <div className="flex gap-4 mt-4">
            <Badge variant="secondary" className="text-sm">
              {stats.nb_lignes_scannees} lignes scannées
            </Badge>
            <Badge variant="outline" className="text-sm">
              Confiance moyenne: {Math.round((stats.avg_confidence || 0) * 100)}%
            </Badge>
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
                  <Card key={idx}>
                    <CardContent className="p-4">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3 flex-1">
                          <CheckCircle className="h-5 w-5 text-primary" />
                          <div className="flex-1">
                            <p className="font-semibold text-base">
                              {test.canonical_name}
                            </p>
                            <p className="text-xs text-muted-foreground mt-1">
                              Texte OCR: {test.raw_label}
                            </p>
                          </div>
                        </div>
                        <Badge variant={test.confidence >= 0.85 ? "default" : "secondary"}>
                          {Math.round(test.confidence * 100)}% confiance
                        </Badge>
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

export default ParsedResults;
