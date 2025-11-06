import { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AlertCircle, Check, X, ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import { TestsGrid } from "@/components/review/TestsGrid";
import { ImageViewer } from "@/components/review/ImageViewer";
import { UrgencyPanel } from "@/components/review/UrgencyPanel";
import { AuditTrail } from "@/components/review/AuditTrail";
import { useReviewDocument } from "@/hooks/useReviewDocument";
import { useAutoSave } from "@/hooks/useAutoSave";

export default function ReviewDocument() {
  const { docId } = useParams<{ docId: string }>();
  const navigate = useNavigate();
  const {
    ingestion,
    parsedTests,
    rulesOutput,
    draft,
    auditLogs,
    loading,
    error,
    refreshData,
  } = useReviewDocument(docId!);

  const [tests, setTests] = useState<any[]>([]);
  const [urgencyOverride, setUrgencyOverride] = useState<any>(null);
  const [consignesOverride, setConsignesOverride] = useState<any>(null);

  useAutoSave({
    docId: docId!,
    tests,
    urgencyOverride,
    consignesOverride,
    enabled: !!docId && tests.length > 0,
  });

  useEffect(() => {
    if (draft?.tests_json) {
      setTests(draft.tests_json);
    } else if (parsedTests?.tests_json) {
      setTests(parsedTests.tests_json);
    }

    if (draft?.urgency_override) {
      setUrgencyOverride(draft.urgency_override);
    }
    if (draft?.consignes_override) {
      setConsignesOverride(draft.consignes_override);
    }
  }, [draft, parsedTests]);

  const handleValidate = async () => {
    if (!docId) return;

    try {
      // Log audit
      await supabase.from("review_audit").insert({
        doc_id: docId,
        action_type: "validate",
        before_json: parsedTests?.tests_json,
        after_json: tests,
      });

      // Update ingestion status
      await supabase
        .from("ingestions")
        .update({
          review_status: "VALIDATED",
          reviewed_at_utc: new Date().toISOString(),
        })
        .eq("doc_id", docId);

      // Update rules_outputs if there are overrides
      if (urgencyOverride || consignesOverride) {
        const currentRules = await supabase
          .from("rules_outputs")
          .select("*")
          .eq("doc_id", docId)
          .single();

        if (currentRules.data) {
          await supabase
            .from("rules_outputs")
            .update({
              urgence_json: urgencyOverride || currentRules.data.urgence_json,
              consignes_json:
                consignesOverride || currentRules.data.consignes_json,
            })
            .eq("doc_id", docId);
        }
      }

      // Update parsed_tests with corrected data
      await supabase
        .from("parsed_tests")
        .update({
          tests_json: tests,
        })
        .eq("doc_id", docId);

      // Delete draft
      await supabase.from("review_drafts").delete().eq("doc_id", docId);

      // Log pipeline event
      await supabase.from("pipeline_events").insert({
        doc_id: docId,
        step: "review",
        status: "SUCCESS",
        payload_json: { validated_tests_count: tests.length },
      });

      toast.success("Document validé avec succès");
      navigate("/");
    } catch (err: any) {
      toast.error("Erreur lors de la validation: " + err.message);
    }
  };

  const handleReject = async (reason: string) => {
    if (!docId || !reason) {
      toast.error("Veuillez fournir une raison de rejet");
      return;
    }

    try {
      // Log audit
      await supabase.from("review_audit").insert({
        doc_id: docId,
        action_type: "reject",
        justification: reason,
      });

      // Update ingestion status
      await supabase
        .from("ingestions")
        .update({
          review_status: "REJECTED",
          rejection_reason: reason,
          reviewed_at_utc: new Date().toISOString(),
        })
        .eq("doc_id", docId);

      // Log pipeline event
      await supabase.from("pipeline_events").insert({
        doc_id: docId,
        step: "review",
        status: "FAILED",
        error_message: reason,
      });

      toast.success("Document rejeté");
      navigate("/");
    } catch (err: any) {
      toast.error("Erreur lors du rejet: " + err.message);
    }
  };

  if (loading) {
    return (
      <div className="container mx-auto p-6">
        <div className="animate-pulse space-y-4">
          <div className="h-12 bg-muted rounded" />
          <div className="h-96 bg-muted rounded" />
        </div>
      </div>
    );
  }

  if (error || !ingestion) {
    return (
      <div className="container mx-auto p-6">
        <Card className="p-6">
          <div className="flex items-center gap-2 text-destructive">
            <AlertCircle className="h-5 w-5" />
            <p>Erreur: {error || "Document introuvable"}</p>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="h-screen flex flex-col">
      {/* Header */}
      <div className="border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60 sticky top-0 z-10">
        <div className="container mx-auto p-4 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => navigate("/")}
            >
              <ArrowLeft className="h-4 w-4 mr-2" />
              Retour
            </Button>
            <div>
              <h1 className="text-xl font-semibold">Revue Document</h1>
              <p className="text-sm text-muted-foreground">{docId}</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Badge
              variant={
                ingestion.review_status === "VALIDATED"
                  ? "default"
                  : ingestion.review_status === "REJECTED"
                  ? "destructive"
                  : "secondary"
              }
            >
              {ingestion.review_status || "PENDING"}
            </Badge>

            {ingestion.confidence_global && (
              <Badge
                variant={
                  ingestion.confidence_global < 0.7
                    ? "destructive"
                    : ingestion.confidence_global < 0.85
                    ? "secondary"
                    : "default"
                }
              >
                Confiance: {(ingestion.confidence_global * 100).toFixed(1)}%
              </Badge>
            )}

            <Button
              variant="destructive"
              size="sm"
              onClick={() => {
                const reason = prompt("Raison du rejet:");
                if (reason) handleReject(reason);
              }}
            >
              <X className="h-4 w-4 mr-2" />
              Rejeter
            </Button>

            <Button variant="default" size="sm" onClick={handleValidate}>
              <Check className="h-4 w-4 mr-2" />
              Valider
            </Button>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-hidden">
        <div className="h-full grid grid-cols-2 gap-4 p-4">
          {/* Left: Image Viewer */}
          <div className="h-full overflow-hidden">
            <ImageViewer storageUri={ingestion.storage_uri} />
          </div>

          {/* Right: Tabs */}
          <div className="h-full overflow-hidden">
            <Tabs defaultValue="tests" className="h-full flex flex-col">
              <TabsList className="grid w-full grid-cols-3">
                <TabsTrigger value="tests">Tests ({tests.length})</TabsTrigger>
                <TabsTrigger value="urgency">Urgence</TabsTrigger>
                <TabsTrigger value="audit">Audit</TabsTrigger>
              </TabsList>

              <TabsContent value="tests" className="flex-1 overflow-hidden">
                <TestsGrid
                  tests={tests}
                  onChange={(updatedTests) => setTests(updatedTests)}
                  docId={docId!}
                />
              </TabsContent>

              <TabsContent value="urgency" className="flex-1 overflow-auto">
                <UrgencyPanel
                  rulesOutput={rulesOutput}
                  override={urgencyOverride}
                  onOverride={setUrgencyOverride}
                  consignesOverride={consignesOverride}
                  onConsignesOverride={setConsignesOverride}
                />
              </TabsContent>

              <TabsContent value="audit" className="flex-1 overflow-auto">
                <AuditTrail logs={auditLogs} />
              </TabsContent>
            </Tabs>
          </div>
        </div>
      </div>
    </div>
  );
}
