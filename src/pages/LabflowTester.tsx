import { useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Upload, Play, FileText, CheckCircle2, AlertCircle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

interface LogEntry {
  timestamp: string;
  step: string;
  status: "pending" | "running" | "success" | "error";
  message: string;
  details?: any;
}

export default function LabflowTester() {
  const [file, setFile] = useState<File | null>(null);
  const [docId, setDocId] = useState<string>("");
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [dragActive, setDragActive] = useState(false);

  const addLog = (step: string, status: LogEntry["status"], message: string, details?: any) => {
    setLogs((prev) => [
      ...prev,
      {
        timestamp: new Date().toISOString(),
        step,
        status,
        message,
        details,
      },
    ]);
  };

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);

    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const droppedFile = e.dataTransfer.files[0];
      setFile(droppedFile);
      addLog("upload", "success", `File loaded: ${droppedFile.name}`);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const selectedFile = e.target.files[0];
      setFile(selectedFile);
      addLog("upload", "success", `File loaded: ${selectedFile.name}`);
    }
  };

  const uploadFile = async () => {
    if (!file) {
      toast.error("No file selected");
      return;
    }

    addLog("upload", "running", "Uploading file to storage...");

    try {
      const fileName = `test-${Date.now()}-${file.name}`;
      const { data, error } = await supabase.storage
        .from("prescriptions")
        .upload(fileName, file);

      if (error) throw error;

      const generatedDocId = `DOC_${Date.now()}`;
      setDocId(generatedDocId);
      addLog("upload", "success", `File uploaded successfully`, { path: data.path, docId: generatedDocId });
      toast.success("File uploaded");
    } catch (error: any) {
      addLog("upload", "error", `Upload failed: ${error.message}`);
      toast.error("Upload failed");
    }
  };

  const runOCR = async () => {
    if (!docId) {
      toast.error("Upload file first");
      return;
    }

    addLog("ocr", "running", "Running OCR...");

    try {
      const { data, error } = await supabase.functions.invoke("run-ocr-job", {
        body: { doc_id: docId },
      });

      if (error) throw error;

      addLog("ocr", "success", "OCR completed", data);
      toast.success("OCR completed");
    } catch (error: any) {
      addLog("ocr", "error", `OCR failed: ${error.message}`);
      toast.error("OCR failed");
    }
  };

  const runParser = async () => {
    if (!docId) {
      toast.error("Run OCR first");
      return;
    }

    addLog("parser", "running", "Parsing document...");

    try {
      const { data, error } = await supabase.functions.invoke("parse-lab-report", {
        body: { doc_id: docId },
      });

      if (error) throw error;

      addLog("parser", "success", "Parsing completed", data);
      toast.success("Parsing completed");
    } catch (error: any) {
      addLog("parser", "error", `Parsing failed: ${error.message}`);
      toast.error("Parsing failed");
    }
  };

  const runRules = async () => {
    if (!docId) {
      toast.error("Run parser first");
      return;
    }

    addLog("rules", "running", "Applying rules...");

    try {
      const { data, error } = await supabase.functions.invoke("apply-rules", {
        body: { doc_id: docId },
      });

      if (error) throw error;

      addLog("rules", "success", "Rules applied", data);
      toast.success("Rules applied");
    } catch (error: any) {
      addLog("rules", "error", `Rules failed: ${error.message}`);
      toast.error("Rules failed");
    }
  };

  const generateMessage = async () => {
    if (!docId) {
      toast.error("Run rules first");
      return;
    }

    addLog("message", "running", "Generating message...");

    try {
      const { data, error } = await supabase.functions.invoke("generate-patient-message", {
        body: { doc_id: docId },
      });

      if (error) throw error;

      addLog("message", "success", "Message generated", data);
      toast.success("Message generated");
    } catch (error: any) {
      addLog("message", "error", `Message generation failed: ${error.message}`);
      toast.error("Message generation failed");
    }
  };

  const clearLogs = () => {
    setLogs([]);
    setFile(null);
    setDocId("");
  };

  const getStatusIcon = (status: LogEntry["status"]) => {
    switch (status) {
      case "success":
        return <CheckCircle2 className="w-4 h-4 text-green-500" />;
      case "error":
        return <AlertCircle className="w-4 h-4 text-red-500" />;
      case "running":
        return <Play className="w-4 h-4 text-blue-500 animate-pulse" />;
      default:
        return <FileText className="w-4 h-4 text-muted-foreground" />;
    }
  };

  return (
    <div className="container mx-auto p-6 space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-foreground mb-2">LabFlow Tester</h1>
        <p className="text-muted-foreground">Test each pipeline step independently</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Upload & Controls */}
        <div className="space-y-6">
          {/* Drag & Drop Zone */}
          <Card className="p-6">
            <h2 className="text-xl font-semibold mb-4">File Upload</h2>
            <div
              className={`border-2 border-dashed rounded-lg p-8 text-center transition-colors ${
                dragActive
                  ? "border-primary bg-primary/5"
                  : "border-border hover:border-primary/50"
              }`}
              onDragEnter={handleDrag}
              onDragLeave={handleDrag}
              onDragOver={handleDrag}
              onDrop={handleDrop}
            >
              <Upload className="w-12 h-12 mx-auto mb-4 text-muted-foreground" />
              <p className="text-foreground font-medium mb-2">
                {file ? file.name : "Drag & drop a file here"}
              </p>
              <p className="text-sm text-muted-foreground mb-4">or</p>
              <label className="inline-block">
                <input
                  type="file"
                  className="hidden"
                  onChange={handleFileChange}
                  accept="image/*,application/pdf"
                />
                <Button variant="outline" asChild>
                  <span>Browse Files</span>
                </Button>
              </label>
            </div>
          </Card>

          {/* Pipeline Steps */}
          <Card className="p-6">
            <h2 className="text-xl font-semibold mb-4">Pipeline Steps</h2>
            <div className="space-y-3">
              <Button
                onClick={uploadFile}
                disabled={!file}
                className="w-full justify-start"
                variant="outline"
              >
                <Upload className="w-4 h-4 mr-2" />
                1. Upload File
              </Button>
              <Button
                onClick={runOCR}
                disabled={!docId}
                className="w-full justify-start"
                variant="outline"
              >
                <FileText className="w-4 h-4 mr-2" />
                2. Run OCR
              </Button>
              <Button
                onClick={runParser}
                disabled={!docId}
                className="w-full justify-start"
                variant="outline"
              >
                <Play className="w-4 h-4 mr-2" />
                3. Parse Document
              </Button>
              <Button
                onClick={runRules}
                disabled={!docId}
                className="w-full justify-start"
                variant="outline"
              >
                <CheckCircle2 className="w-4 h-4 mr-2" />
                4. Apply Rules
              </Button>
              <Button
                onClick={generateMessage}
                disabled={!docId}
                className="w-full justify-start"
                variant="outline"
              >
                <FileText className="w-4 h-4 mr-2" />
                5. Generate Message
              </Button>
              <Button
                onClick={clearLogs}
                variant="destructive"
                className="w-full justify-start"
              >
                Clear All
              </Button>
            </div>
            {docId && (
              <div className="mt-4 p-3 bg-muted rounded-lg">
                <p className="text-sm text-muted-foreground">Document ID:</p>
                <p className="text-sm font-mono text-foreground">{docId}</p>
              </div>
            )}
          </Card>
        </div>

        {/* Logs */}
        <Card className="p-6">
          <h2 className="text-xl font-semibold mb-4">Step-by-Step Logs</h2>
          <div className="space-y-3 max-h-[600px] overflow-y-auto">
            {logs.length === 0 ? (
              <p className="text-muted-foreground text-center py-8">
                No logs yet. Start by uploading a file.
              </p>
            ) : (
              logs.map((log, index) => (
                <div
                  key={index}
                  className="p-4 bg-card border border-border rounded-lg space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      {getStatusIcon(log.status)}
                      <span className="font-semibold text-foreground">{log.step}</span>
                    </div>
                    <span className="text-xs text-muted-foreground">
                      {new Date(log.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                  <p className="text-sm text-foreground">{log.message}</p>
                  {log.details && (
                    <details className="text-xs">
                      <summary className="cursor-pointer text-muted-foreground hover:text-foreground">
                        View details
                      </summary>
                      <pre className="mt-2 p-2 bg-muted rounded overflow-x-auto">
                        {JSON.stringify(log.details, null, 2)}
                      </pre>
                    </details>
                  )}
                </div>
              ))
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
