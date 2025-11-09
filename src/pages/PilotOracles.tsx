import { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Upload, FileText, CheckCircle2, AlertCircle } from "lucide-react";
import { usePilotDashboard } from "@/hooks/usePilotDashboard";
import { Alert, AlertDescription } from "@/components/ui/alert";

export default function PilotOracles() {
  const { oracles, loadOracles, uploadOracles, loading } = usePilotDashboard();
  const [file, setFile] = useState<File | null>(null);

  useEffect(() => {
    loadOracles();
  }, []);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setFile(e.target.files[0]);
    }
  };

  const handleUpload = async () => {
    if (!file) return;
    await uploadOracles(file);
    setFile(null);
  };

  return (
    <div className="container mx-auto p-6 space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-foreground">Oracles Métier</h1>
        <p className="text-muted-foreground">
          Import et gestion des oracles de référence pour validation
        </p>
      </div>

      {/* Import CSV */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Upload className="w-5 h-5" />
            Importer Oracles (CSV)
          </CardTitle>
          <CardDescription>
            Format attendu: doc_id, tests_attendus (JSON array), consignes_attendues (JSON array), urgence_attendue
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Alert>
            <FileText className="h-4 w-4" />
            <AlertDescription>
              <strong>Exemple CSV:</strong><br />
              doc_id,tests_attendus,consignes_attendues,urgence_attendue<br />
              TEST-001,"[""GLYCEMIE"",""HBA1C""]","[""Mesure à jeun""]",U1
            </AlertDescription>
          </Alert>

          <div className="flex gap-4 items-end">
            <div className="flex-1">
              <Input
                type="file"
                accept=".csv"
                onChange={handleFileChange}
                disabled={loading}
              />
            </div>
            <Button
              onClick={handleUpload}
              disabled={!file || loading}
            >
              <Upload className="w-4 h-4 mr-2" />
              Importer
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Liste des Oracles */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileText className="w-5 h-5" />
            Oracles Chargés
          </CardTitle>
          <CardDescription>{oracles.length} oracle(s) dans la base</CardDescription>
        </CardHeader>
        <CardContent>
          {oracles.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <AlertCircle className="w-12 h-12 mx-auto mb-2" />
              Aucun oracle chargé. Importez un fichier CSV pour commencer.
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Doc ID</TableHead>
                  <TableHead>Tests Attendus</TableHead>
                  <TableHead>Consignes Attendues</TableHead>
                  <TableHead>Urgence</TableHead>
                  <TableHead>Date Import</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {oracles.map((oracle) => (
                  <TableRow key={oracle.oracle_id}>
                    <TableCell className="font-mono text-sm">{oracle.doc_id}</TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        {oracle.expected_tests.slice(0, 3).map((test, idx) => (
                          <Badge key={idx} variant="outline" className="text-xs">
                            {test}
                          </Badge>
                        ))}
                        {oracle.expected_tests.length > 3 && (
                          <Badge variant="secondary" className="text-xs">
                            +{oracle.expected_tests.length - 3}
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        {oracle.expected_consignes.slice(0, 2).map((cons, idx) => (
                          <Badge key={idx} variant="outline" className="text-xs">
                            {cons.substring(0, 20)}...
                          </Badge>
                        ))}
                        {oracle.expected_consignes.length > 2 && (
                          <Badge variant="secondary" className="text-xs">
                            +{oracle.expected_consignes.length - 2}
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      {oracle.expected_urgence ? (
                        <Badge
                          variant={
                            oracle.expected_urgence === "U1"
                              ? "destructive"
                              : oracle.expected_urgence === "U2"
                              ? "default"
                              : "secondary"
                          }
                        >
                          {oracle.expected_urgence}
                        </Badge>
                      ) : (
                        <span className="text-muted-foreground text-xs">N/A</span>
                      )}
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {new Date(oracle.created_at_utc).toLocaleDateString()}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Instructions */}
      <Card>
        <CardHeader>
          <CardTitle>📋 Instructions</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm text-muted-foreground">
          <p>
            <strong>1.</strong> Préparez un fichier CSV avec les colonnes: doc_id, tests_attendus, consignes_attendues, urgence_attendue
          </p>
          <p>
            <strong>2.</strong> Les champs tests_attendus et consignes_attendues doivent être des arrays JSON (ex: ["GLYCEMIE", "HBA1C"])
          </p>
          <p>
            <strong>3.</strong> Une fois importés, les oracles seront automatiquement comparés lors du calcul quotidien
          </p>
          <p>
            <strong>4.</strong> Consultez la page "Comparaison" pour voir les écarts entre oracles et résultats réels
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
