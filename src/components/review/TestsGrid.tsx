import { useState, useEffect } from "react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Trash2, Plus } from "lucide-react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

interface Test {
  test_key: string;
  raw_label: string;
  valeur: number | null;
  unite: string | null;
  ref_min: number | null;
  ref_max: number | null;
  confidence_ligne: number;
  flags: string[];
}

interface TestsGridProps {
  tests: Test[];
  onChange: (tests: Test[]) => void;
  docId: string;
}

export function TestsGrid({ tests, onChange, docId }: TestsGridProps) {
  const [units, setUnits] = useState<any[]>([]);
  const [testKeys, setTestKeys] = useState<any[]>([]);

  useEffect(() => {
    loadDictionaries();
  }, []);

  const loadDictionaries = async () => {
    const [unitsRes, testsRes] = await Promise.all([
      supabase.from("dictionnaire_unites").select("*"),
      supabase.from("dictionnaire_tests").select("*"),
    ]);

    if (unitsRes.data) setUnits(unitsRes.data);
    if (testsRes.data) setTestKeys(testsRes.data);
  };

  const logAudit = async (
    action: string,
    field: string,
    before: any,
    after: any
  ) => {
    await supabase.from("review_audit").insert({
      doc_id: docId,
      action_type: action,
      field_name: field,
      before_json: before,
      after_json: after,
    });
  };

  const updateTest = async (index: number, field: string, value: any) => {
    const oldTest = tests[index];
    const newTests = [...tests];
    newTests[index] = { ...newTests[index], [field]: value };
    onChange(newTests);

    await logAudit("edit", field, oldTest, newTests[index]);
  };

  const deleteTest = async (index: number) => {
    const deleted = tests[index];
    const newTests = tests.filter((_, i) => i !== index);
    onChange(newTests);

    await logAudit("delete", "test", deleted, null);
    toast.success("Ligne supprimée");
  };

  const addTest = () => {
    const newTest: Test = {
      test_key: "",
      raw_label: "",
      valeur: null,
      unite: null,
      ref_min: null,
      ref_max: null,
      confidence_ligne: 1.0,
      flags: [],
    };
    onChange([...tests, newTest]);
    toast.success("Nouvelle ligne ajoutée");
  };

  return (
    <div className="h-full flex flex-col gap-2">
      <div className="flex justify-between items-center">
        <p className="text-sm text-muted-foreground">
          Éditer les tests extraits - Auto-sauvegarde active
        </p>
        <Button size="sm" variant="outline" onClick={addTest}>
          <Plus className="h-4 w-4 mr-2" />
          Ajouter
        </Button>
      </div>

      <ScrollArea className="flex-1 border rounded-md">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-[180px]">Test</TableHead>
              <TableHead className="w-[120px]">Label Brut</TableHead>
              <TableHead className="w-[100px]">Valeur</TableHead>
              <TableHead className="w-[100px]">Unité</TableHead>
              <TableHead className="w-[80px]">Ref Min</TableHead>
              <TableHead className="w-[80px]">Ref Max</TableHead>
              <TableHead className="w-[80px]">Conf.</TableHead>
              <TableHead className="w-[120px]">Flags</TableHead>
              <TableHead className="w-[60px]"></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {tests.map((test, index) => (
              <TableRow key={index}>
                <TableCell>
                  <Select
                    value={test.test_key}
                    onValueChange={(value) =>
                      updateTest(index, "test_key", value)
                    }
                  >
                    <SelectTrigger className="h-8">
                      <SelectValue placeholder="Sélectionner" />
                    </SelectTrigger>
                    <SelectContent>
                      {testKeys.map((tk) => (
                        <SelectItem key={tk.test_key} value={tk.test_key}>
                          {tk.canonical_name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </TableCell>

                <TableCell>
                  <Input
                    value={test.raw_label}
                    className="h-8 bg-muted"
                    readOnly
                  />
                </TableCell>

                <TableCell>
                  <Input
                    type="number"
                    value={test.valeur ?? ""}
                    onChange={(e) =>
                      updateTest(
                        index,
                        "valeur",
                        e.target.value ? parseFloat(e.target.value) : null
                      )
                    }
                    className="h-8"
                  />
                </TableCell>

                <TableCell>
                  <Select
                    value={test.unite || ""}
                    onValueChange={(value) => updateTest(index, "unite", value)}
                  >
                    <SelectTrigger className="h-8">
                      <SelectValue placeholder="-" />
                    </SelectTrigger>
                    <SelectContent>
                      {units.map((u) => (
                        <SelectItem
                          key={u.unite_key}
                          value={u.unite_standard}
                        >
                          {u.unite_standard}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </TableCell>

                <TableCell>
                  <Input
                    type="number"
                    value={test.ref_min ?? ""}
                    onChange={(e) =>
                      updateTest(
                        index,
                        "ref_min",
                        e.target.value ? parseFloat(e.target.value) : null
                      )
                    }
                    className="h-8"
                  />
                </TableCell>

                <TableCell>
                  <Input
                    type="number"
                    value={test.ref_max ?? ""}
                    onChange={(e) =>
                      updateTest(
                        index,
                        "ref_max",
                        e.target.value ? parseFloat(e.target.value) : null
                      )
                    }
                    className="h-8"
                  />
                </TableCell>

                <TableCell>
                  <Badge
                    variant={
                      test.confidence_ligne < 0.7
                        ? "destructive"
                        : test.confidence_ligne < 0.85
                        ? "secondary"
                        : "default"
                    }
                  >
                    {(test.confidence_ligne * 100).toFixed(0)}%
                  </Badge>
                </TableCell>

                <TableCell>
                  <div className="flex flex-wrap gap-1">
                    {test.flags.map((flag, i) => (
                      <Badge key={i} variant="outline" className="text-xs">
                        {flag}
                      </Badge>
                    ))}
                  </div>
                </TableCell>

                <TableCell>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => deleteTest(index)}
                  >
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </ScrollArea>
    </div>
  );
}
