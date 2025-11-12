import { useState, useMemo, useEffect } from "react";
import { useTestsDictionary, getUniquePanels, TestDictionary } from "@/hooks/useTestsDictionary";
import { useTestsDictionaryAdmin } from "@/hooks/useTestsDictionaryAdmin";
import { TestCard } from "@/components/dictionary/TestCard";
import { TestEditDialog } from "@/components/dictionary/TestEditDialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Search, Filter, X, Database, BookOpen, TestTube, Plus } from "lucide-react";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";

const TestsDictionary = () => {
  const { data: tests, isLoading, error } = useTestsDictionary();
  const { createTest, updateTest, updatePreanalytiques, deleteTest, duplicateTest } = useTestsDictionaryAdmin();
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedPanel, setSelectedPanel] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogMode, setDialogMode] = useState<"create" | "edit" | "duplicate">("create");
  const [selectedTest, setSelectedTest] = useState<TestDictionary | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [testToDelete, setTestToDelete] = useState<TestDictionary | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);

  // Check if user is admin
  useEffect(() => {
    const checkAdmin = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        const { data: roleData } = await supabase
          .from("user_roles")
          .select("role")
          .eq("user_id", user.id)
          .eq("role", "admin")
          .maybeSingle();
        setIsAdmin(!!roleData);
      }
    };
    checkAdmin();
  }, []);

  const panels = useMemo(() => {
    if (!tests) return [];
    return getUniquePanels(tests);
  }, [tests]);

  const filteredTests = useMemo(() => {
    if (!tests) return [];

    let filtered = tests;

    // Filtre par recherche
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      filtered = filtered.filter(
        (test) =>
          test.test_key.toLowerCase().includes(query) ||
          test.canonical_name.toLowerCase().includes(query) ||
          test.synonyms.some((syn) => syn.toLowerCase().includes(query))
      );
    }

    // Filtre par panel
    if (selectedPanel) {
      filtered = filtered.filter((test) => test.panel_id === selectedPanel);
    }

    return filtered;
  }, [tests, searchQuery, selectedPanel]);

  const handleCreateTest = () => {
    setDialogMode("create");
    setSelectedTest(null);
    setDialogOpen(true);
  };

  const handleEditTest = (test: TestDictionary) => {
    setDialogMode("edit");
    setSelectedTest(test);
    setDialogOpen(true);
  };

  const handleDuplicateTest = (test: TestDictionary) => {
    setDialogMode("duplicate");
    setSelectedTest(test);
    setDialogOpen(true);
  };

  const handleDeleteTest = (test: TestDictionary) => {
    setTestToDelete(test);
    setDeleteDialogOpen(true);
  };

  const confirmDelete = () => {
    if (testToDelete) {
      deleteTest.mutate(testToDelete.test_key);
      setDeleteDialogOpen(false);
      setTestToDelete(null);
    }
  };

  const handleSave = (data: any) => {
    if (dialogMode === "create") {
      createTest.mutate(data);
    } else if (dialogMode === "edit" && selectedTest) {
      // Update test info
      updateTest.mutate({
        testKey: selectedTest.test_key,
        updates: {
          canonical_name: data.canonical_name,
          synonyms: data.synonyms,
          panel_id: data.panel_id,
        },
      });
      // Update preanalytiques
      updatePreanalytiques.mutate({
        testKey: selectedTest.test_key,
        updates: {
          consignes: data.consignes,
          flags: data.flags,
          delai_optimal_heures: data.delai_optimal_heures,
        },
      });
    } else if (dialogMode === "duplicate" && selectedTest) {
      duplicateTest.mutate({
        testKey: selectedTest.test_key,
        newKey: data.test_key,
      });
    }
  };

  if (error) {
    return (
      <div className="container mx-auto p-6 max-w-7xl">
        <Card className="border-destructive">
          <CardHeader>
            <CardTitle className="text-destructive">Erreur de chargement</CardTitle>
            <CardDescription>{error.message}</CardDescription>
          </CardHeader>
        </Card>
      </div>
    );
  }

  return (
    <div className="container mx-auto p-6 max-w-7xl space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold flex items-center gap-2">
            <Database className="h-8 w-8" />
            Dictionnaire des Tests
          </h1>
          <p className="text-muted-foreground mt-1">
            {isLoading ? (
              "Chargement..."
            ) : (
              <>
                {tests?.length || 0} tests importés avec consignes pré-analytiques
              </>
            )}
          </p>
        </div>
        <div className="flex gap-2">
          {isAdmin && (
            <Button onClick={handleCreateTest} size="sm">
              <Plus className="h-4 w-4 mr-2" />
              Ajouter un test
            </Button>
          )}
          <Link to="/import-dictionnaire">
            <Button variant="outline" size="sm">
              <BookOpen className="h-4 w-4 mr-2" />
              Import
            </Button>
          </Link>
          <Link to="/test-apply-rules">
            <Button variant="outline" size="sm">
              <TestTube className="h-4 w-4 mr-2" />
              Test apply-rules
            </Button>
          </Link>
        </div>
      </div>

      {/* Filtres */}
      <Card>
        <CardHeader className="pb-4">
          <CardTitle className="text-lg flex items-center gap-2">
            <Filter className="h-5 w-5" />
            Filtres et recherche
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Recherche */}
          <div className="relative">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Rechercher par test_key, nom ou synonyme..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9"
            />
            {searchQuery && (
              <Button
                variant="ghost"
                size="sm"
                className="absolute right-1 top-1/2 transform -translate-y-1/2"
                onClick={() => setSearchQuery("")}
              >
                <X className="h-4 w-4" />
              </Button>
            )}
          </div>

          {/* Filtres par panel */}
          {isLoading ? (
            <div className="flex gap-2">
              <Skeleton className="h-8 w-20" />
              <Skeleton className="h-8 w-24" />
              <Skeleton className="h-8 w-20" />
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button
                variant={selectedPanel === null ? "default" : "outline"}
                size="sm"
                onClick={() => setSelectedPanel(null)}
              >
                Tous les panels
                <Badge variant="secondary" className="ml-2">
                  {tests?.length || 0}
                </Badge>
              </Button>
              {panels.map((panel) => (
                <Button
                  key={panel}
                  variant={selectedPanel === panel ? "default" : "outline"}
                  size="sm"
                  onClick={() => setSelectedPanel(panel)}
                >
                  {panel}
                  <Badge variant="secondary" className="ml-2">
                    {tests?.filter((t) => t.panel_id === panel).length || 0}
                  </Badge>
                </Button>
              ))}
            </div>
          )}

          {/* Résultats actifs */}
          {(searchQuery || selectedPanel) && (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <span>
                {filteredTests.length} résultat{filteredTests.length > 1 ? "s" : ""}
              </span>
              {searchQuery && (
                <Badge variant="secondary">
                  Recherche: "{searchQuery}"
                  <X
                    className="h-3 w-3 ml-1 cursor-pointer"
                    onClick={() => setSearchQuery("")}
                  />
                </Badge>
              )}
              {selectedPanel && (
                <Badge variant="secondary">
                  Panel: {selectedPanel}
                  <X
                    className="h-3 w-3 ml-1 cursor-pointer"
                    onClick={() => setSelectedPanel(null)}
                  />
                </Badge>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Liste des tests */}
      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 9 }).map((_, idx) => (
            <Card key={idx}>
              <CardHeader>
                <Skeleton className="h-6 w-3/4" />
                <Skeleton className="h-4 w-1/2 mt-2" />
              </CardHeader>
              <CardContent>
                <Skeleton className="h-20 w-full" />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : filteredTests.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center">
            <Search className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
            <p className="text-lg font-medium">Aucun test trouvé</p>
            <p className="text-sm text-muted-foreground mt-1">
              Essayez de modifier vos critères de recherche
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredTests.map((test) => (
            <TestCard
              key={test.test_key}
              test={test}
              isAdmin={isAdmin}
              onEdit={handleEditTest}
              onDuplicate={handleDuplicateTest}
              onDelete={handleDeleteTest}
            />
          ))}
        </div>
      )}

      <TestEditDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        test={selectedTest}
        mode={dialogMode}
        panels={panels}
        onSave={handleSave}
      />

      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmer la suppression</AlertDialogTitle>
            <AlertDialogDescription>
              Êtes-vous sûr de vouloir supprimer le test "{testToDelete?.canonical_name}" ?
              Cette action est irréversible et supprimera également toutes les consignes pré-analytiques associées.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Supprimer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default TestsDictionary;
