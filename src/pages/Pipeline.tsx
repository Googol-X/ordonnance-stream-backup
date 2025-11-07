import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { CheckCircle, XCircle, Clock, AlertTriangle, ChevronLeft, ChevronRight } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";

interface PipelineEvent {
  event_id: string;
  doc_id: string;
  step: string;
  status: string;
  runtime_ms: number | null;
  error_message: string | null;
  created_at_utc: string;
  severity: string | null;
}

export default function Pipeline() {
  const [events, setEvents] = useState<PipelineEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchDocId, setSearchDocId] = useState("");
  const [filterStatus, setFilterStatus] = useState("all");
  const [filterStep, setFilterStep] = useState("all");
  const [currentPage, setCurrentPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const itemsPerPage = 50;

  useEffect(() => {
    fetchPipelineEvents();
  }, [currentPage]);

  const fetchPipelineEvents = async () => {
    try {
      setLoading(true);
      
      // Get total count for pagination
      const { count } = await supabase
        .from("pipeline_events")
        .select("*", { count: "exact", head: true });
      
      setTotalCount(count || 0);

      // Fetch paginated data
      const from = (currentPage - 1) * itemsPerPage;
      const to = from + itemsPerPage - 1;

      const { data, error } = await supabase
        .from("pipeline_events")
        .select("*")
        .order("created_at_utc", { ascending: false })
        .range(from, to);

      if (error) throw error;
      setEvents(data || []);
    } catch (err) {
      console.error("Erreur lors de la récupération des événements:", err);
    } finally {
      setLoading(false);
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case "SUCCESS":
        return <CheckCircle className="h-4 w-4 text-green-500" />;
      case "ERROR":
        return <XCircle className="h-4 w-4 text-red-500" />;
      case "RUNNING":
        return <Clock className="h-4 w-4 text-blue-500" />;
      default:
        return <AlertTriangle className="h-4 w-4 text-yellow-500" />;
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case "SUCCESS":
        return "bg-green-500/10 text-green-500";
      case "ERROR":
        return "bg-red-500/10 text-red-500";
      case "RUNNING":
        return "bg-blue-500/10 text-blue-500";
      default:
        return "bg-yellow-500/10 text-yellow-500";
    }
  };

  const filteredEvents = events.filter((event) => {
    const matchesDocId = searchDocId === "" || event.doc_id.toLowerCase().includes(searchDocId.toLowerCase());
    const matchesStatus = filterStatus === "all" || event.status === filterStatus;
    const matchesStep = filterStep === "all" || event.step === filterStep;
    return matchesDocId && matchesStatus && matchesStep;
  });

  const uniqueSteps = Array.from(new Set(events.map((e) => e.step)));
  const uniqueStatuses = Array.from(new Set(events.map((e) => e.status)));
  
  const totalPages = Math.ceil(totalCount / itemsPerPage);
  const startItem = (currentPage - 1) * itemsPerPage + 1;
  const endItem = Math.min(currentPage * itemsPerPage, totalCount);

  return (
    <div className="container mx-auto p-6 space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-foreground">Pipeline Logs</h1>
        <p className="text-muted-foreground mt-2">Vue d'ensemble des événements de pipeline récents</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Filtres</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="text-sm font-medium mb-2 block">Rechercher par Doc ID</label>
              <Input
                placeholder="Filtrer par doc_id..."
                value={searchDocId}
                onChange={(e) => setSearchDocId(e.target.value)}
              />
            </div>
            <div>
              <label className="text-sm font-medium mb-2 block">Status</label>
              <Select value={filterStatus} onValueChange={setFilterStatus}>
                <SelectTrigger>
                  <SelectValue placeholder="Tous les status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Tous</SelectItem>
                  {uniqueStatuses.map((status) => (
                    <SelectItem key={status} value={status}>
                      {status}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-sm font-medium mb-2 block">Étape</label>
              <Select value={filterStep} onValueChange={setFilterStep}>
                <SelectTrigger>
                  <SelectValue placeholder="Toutes les étapes" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Toutes</SelectItem>
                  {uniqueSteps.map((step) => (
                    <SelectItem key={step} value={step}>
                      {step}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle>Événements récents</CardTitle>
            <div className="text-sm text-muted-foreground">
              {startItem}-{endItem} sur {totalCount} événements
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="space-y-2">
              {[...Array(5)].map((_, i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : (
            <div className="rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Doc ID</TableHead>
                    <TableHead>Étape</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Runtime (ms)</TableHead>
                    <TableHead>Erreur</TableHead>
                    <TableHead>Date</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredEvents.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} className="text-center text-muted-foreground py-8">
                        Aucun événement trouvé
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredEvents.map((event) => (
                      <TableRow key={event.event_id}>
                        <TableCell className="font-mono text-sm">{event.doc_id}</TableCell>
                        <TableCell>
                          <Badge variant="outline">{event.step}</Badge>
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            {getStatusIcon(event.status)}
                            <Badge className={getStatusColor(event.status)}>{event.status}</Badge>
                          </div>
                        </TableCell>
                        <TableCell>{event.runtime_ms ? `${event.runtime_ms}ms` : "-"}</TableCell>
                        <TableCell className="max-w-xs truncate text-sm text-muted-foreground">
                          {event.error_message || "-"}
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {new Date(event.created_at_utc).toLocaleString("fr-FR")}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          )}
          
          {!loading && totalPages > 1 && (
            <div className="flex items-center justify-between mt-4">
              <div className="text-sm text-muted-foreground">
                Page {currentPage} sur {totalPages}
              </div>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setCurrentPage((prev) => Math.max(1, prev - 1))}
                  disabled={currentPage === 1}
                >
                  <ChevronLeft className="h-4 w-4 mr-1" />
                  Précédent
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setCurrentPage((prev) => Math.min(totalPages, prev + 1))}
                  disabled={currentPage === totalPages}
                >
                  Suivant
                  <ChevronRight className="h-4 w-4 ml-1" />
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
