import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Upload, AlertTriangle, FileJson } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';

interface UrgenceRule {
  rule_key: string;
  urgence_niveau: 'U1' | 'U2' | 'U3' | 'U0';
  reason: string;
  deadline_hours: number | null;
  rule_type?: string;
  score_weight?: number;
}

export default function ImportDictionnaireUrgences() {
  const [jsonInput, setJsonInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<{ success: boolean; count: number; errors: string[] } | null>(null);
  const [environment, setEnvironment] = useState<string>('');
  const { toast } = useToast();

  useState(() => {
    supabase
      .from('system_config')
      .select('config_value')
      .eq('config_key', 'ENVIRONMENT')
      .maybeSingle()
      .then(({ data }) => {
        setEnvironment(data?.config_value || 'UNKNOWN');
      });
  });

  const validateRules = (rules: UrgenceRule[]): { valid: boolean; errors: string[] } => {
    const errors: string[] = [];

    for (const rule of rules) {
      if (!rule.rule_key) errors.push('rule_key manquant');
      if (!['U0', 'U1', 'U2', 'U3'].includes(rule.urgence_niveau)) {
        errors.push(`Niveau d'urgence invalide: ${rule.urgence_niveau}`);
      }
      if (!rule.reason) errors.push(`Raison manquante pour ${rule.rule_key}`);
    }

    return { valid: errors.length === 0, errors };
  };

  const handleImport = async () => {
    if (!jsonInput.trim()) {
      toast({
        title: 'Erreur',
        description: 'Veuillez coller un JSON valide',
        variant: 'destructive',
      });
      return;
    }

    setLoading(true);
    setResult(null);

    try {
      const rules: UrgenceRule[] = JSON.parse(jsonInput);

      if (!Array.isArray(rules)) {
        throw new Error('Le JSON doit être un array de règles');
      }

      const validation = validateRules(rules);
      if (!validation.valid) {
        setResult({ success: false, count: 0, errors: validation.errors });
        return;
      }

      // Insérer dans dictionnaire_urgences avec valeurs par défaut
      const rulesToInsert = rules.map(rule => ({
        ...rule,
        rule_type: rule.rule_type || 'direct',
        score_weight: rule.score_weight || 1,
      }));

      const { data, error } = await supabase
        .from('dictionnaire_urgences')
        .insert(rulesToInsert)
        .select();

      if (error) throw error;

      setResult({
        success: true,
        count: data?.length || 0,
        errors: [],
      });

      toast({
        title: 'Import réussi',
        description: `${data?.length || 0} règles d'urgence importées`,
      });

      setJsonInput('');
    } catch (err: any) {
      console.error('Import error:', err);
      setResult({
        success: false,
        count: 0,
        errors: [err.message],
      });
      toast({
        title: 'Erreur',
        description: err.message,
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="container mx-auto p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Import Dictionnaire Urgences</h1>
          <p className="text-muted-foreground mt-1">
            Gérer les niveaux d'urgence (U1/U2/U3) par test médical
          </p>
        </div>
        <Badge variant={environment === 'PRODUCTION' ? 'destructive' : 'secondary'}>
          {environment}
        </Badge>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileJson className="h-5 w-5" />
            Format JSON attendu
          </CardTitle>
          <CardDescription>
            Array de règles avec test_key, urgence_niveau (U0/U1/U2/U3), reason, deadline_hours
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="p-4 bg-muted rounded-lg">
            <pre className="text-xs font-mono overflow-x-auto">
{`[
  {
    "rule_key": "troponine",
    "urgence_niveau": "U1",
    "reason": "Suspicion infarctus",
    "deadline_hours": 2,
    "rule_type": "direct"
  },
  {
    "rule_key": "crp",
    "urgence_niveau": "U2",
    "reason": "Infection suspectée",
    "deadline_hours": 24,
    "rule_type": "direct"
  }
]`}
            </pre>
          </div>

          <Textarea
            placeholder="Coller le JSON ici..."
            value={jsonInput}
            onChange={(e) => setJsonInput(e.target.value)}
            rows={10}
            className="font-mono text-sm"
            disabled={loading || environment === 'PRODUCTION'}
          />

          <Button
            onClick={handleImport}
            disabled={loading || environment === 'PRODUCTION'}
            className="w-full"
          >
            <Upload className="mr-2 h-4 w-4" />
            {loading ? 'Import en cours...' : 'Importer Règles d\'Urgence'}
          </Button>
        </CardContent>
      </Card>

      {result && (
        <Alert variant={result.success ? 'default' : 'destructive'}>
          <AlertTriangle className="h-4 w-4" />
          <AlertDescription>
            {result.success ? (
              <>✅ {result.count} règles importées avec succès</>
            ) : (
              <>❌ Erreurs: {result.errors.join(', ')}</>
            )}
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Niveaux d'urgence</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Niveau</TableHead>
                <TableHead>Description</TableHead>
                <TableHead>Délai type</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow>
                <TableCell><Badge variant="destructive">U1</Badge></TableCell>
                <TableCell>Urgence vitale - Action immédiate</TableCell>
                <TableCell>{"<"} 2h</TableCell>
              </TableRow>
              <TableRow>
                <TableCell><Badge variant="secondary">U2</Badge></TableCell>
                <TableCell>Urgence importante - Rapide</TableCell>
                <TableCell>{"<"} 24-72h</TableCell>
              </TableRow>
              <TableRow>
                <TableCell><Badge variant="outline">U3</Badge></TableCell>
                <TableCell>Urgence différée - Prioritaire</TableCell>
                <TableCell>{"<"} 7 jours</TableCell>
              </TableRow>
              <TableRow>
                <TableCell><Badge variant="outline">U0</Badge></TableCell>
                <TableCell>Bilan standard</TableCell>
                <TableCell>À convenance</TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
