import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

interface Test {
  test_key: string;
  canonical_name: string;
  panel_id?: string | null;
}

interface TestsListProps {
  tests: Test[];
}

export function TestsList({ tests }: TestsListProps) {
  if (!tests || tests.length === 0) {
    return (
      <p className="text-sm text-muted-foreground italic">
        Aucun test détecté
      </p>
    );
  }

  // Group by panel if available
  const grouped = tests.reduce((acc, test) => {
    const panelId = test.panel_id || "other";
    if (!acc[panelId]) acc[panelId] = [];
    acc[panelId].push(test);
    return acc;
  }, {} as Record<string, Test[]>);

  return (
    <div className="space-y-4">
      {Object.entries(grouped).map(([panelId, panelTests]) => (
        <div key={panelId}>
          {panelId !== "other" && (
            <Badge variant="outline" className="mb-2">
              Panel: {panelId}
            </Badge>
          )}
          <div className="space-y-2">
            {panelTests.map((test, index) => (
              <Card key={index} className="p-3">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-sm">
                    {test.canonical_name}
                  </span>
                </div>
              </Card>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
