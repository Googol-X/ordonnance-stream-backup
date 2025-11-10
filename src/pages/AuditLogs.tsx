import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Link } from "react-router-dom";
import { Shield, Filter, Calendar as CalendarIcon, RefreshCw, Eye, ChevronLeft, ChevronRight } from "lucide-react";
import { format } from "date-fns";
import { fr } from "date-fns/locale";

const EVENTS_PER_PAGE = 50;

const AuditLogs = () => {
  const [eventFilter, setEventFilter] = useState<string>("all");
  const [userFilter, setUserFilter] = useState<string>("");
  const [startDate, setStartDate] = useState<Date | undefined>(undefined);
  const [endDate, setEndDate] = useState<Date | undefined>(undefined);
  const [page, setPage] = useState(0);
  const [selectedLog, setSelectedLog] = useState<any>(null);

  // Fetch audit logs with filters
  const { data: auditLogs, isLoading, refetch } = useQuery({
    queryKey: ["audit-logs", eventFilter, userFilter, startDate, endDate, page],
    queryFn: async () => {
      let query = supabase
        .from("audit_logs")
        .select("*", { count: "exact" })
        .order("created_at_utc", { ascending: false })
        .range(page * EVENTS_PER_PAGE, (page + 1) * EVENTS_PER_PAGE - 1);

      // Apply event filter (use function_name or event field)
      if (eventFilter !== "all") {
        query = query.or(`function_name.ilike.%${eventFilter}%,event.ilike.%${eventFilter}%`);
      }

      // Apply user filter (use actor_user_id)
      if (userFilter) {
        query = query.eq("actor_user_id", userFilter);
      }

      // Apply date range filters
      if (startDate) {
        query = query.gte("created_at_utc", startDate.toISOString());
      }
      if (endDate) {
        const endOfDay = new Date(endDate);
        endOfDay.setHours(23, 59, 59, 999);
        query = query.lte("created_at_utc", endOfDay.toISOString());
      }

      const { data, error, count } = await query;
      if (error) throw error;

      return { logs: data || [], totalCount: count || 0 };
    },
  });

  const getEventColor = (eventName: string) => {
    const event = eventName || "";
    if (event.includes("auth") || event.includes("login")) return "bg-blue-500/10 text-blue-500 border-blue-500/20";
    if (event.includes("data") || event.includes("dossier")) return "bg-purple-500/10 text-purple-500 border-purple-500/20";
    if (event.includes("intake") || event.includes("upload")) return "bg-green-500/10 text-green-500 border-green-500/20";
    if (event.includes("error") || event.includes("failed")) return "bg-red-500/10 text-red-500 border-red-500/20";
    return "bg-gray-500/10 text-gray-500 border-gray-500/20";
  };

  const getEventIcon = (eventName: string) => {
    const event = eventName || "";
    if (event.includes("rejected") || event.includes("rate_limited")) return "🚫";
    if (event.includes("unauthorized") || event.includes("forbidden")) return "🔒";
    if (event.includes("accepted") || event.includes("success")) return "✅";
    if (event.includes("received") || event.includes("intake")) return "📥";
    if (event.includes("read") || event.includes("access")) return "👁️";
    if (event.includes("write") || event.includes("update")) return "✏️";
    if (event.includes("delete") || event.includes("purge")) return "🗑️";
    return "📝";
  };
  
  const getEventLabel = (log: any) => {
    // Prefer function_name.action format, fallback to event or function_name
    if (log.function_name && log.action) {
      return `${log.function_name}.${log.action}`;
    }
    return log.function_name || log.event || "unknown";
  };

  const totalPages = Math.ceil((auditLogs?.totalCount || 0) / EVENTS_PER_PAGE);

  return (
    <div className="min-h-screen bg-gradient-to-b from-secondary to-background">
      <header className="border-b bg-card/50 backdrop-blur-sm">
        <div className="container mx-auto px-4 py-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Shield className="h-8 w-8 text-primary" />
              <div>
                <h1 className="text-2xl font-bold">Journal d'Audit</h1>
                <p className="text-sm text-muted-foreground">
                  Traçabilité complète des événements de sécurité
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <Link
                to="/audit-analytics"
                className="px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 transition-colors text-sm"
              >
                📊 Analytics
              </Link>
              <Link
                to="/"
                className="px-4 py-2 bg-secondary text-secondary-foreground rounded-lg hover:bg-secondary/90 transition-colors text-sm"
              >
                ← Retour
              </Link>
            </div>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Shield className="h-5 w-5" />
                  Événements d'Audit
                </CardTitle>
                <CardDescription>
                  {auditLogs?.totalCount || 0} événements enregistrés
                </CardDescription>
              </div>
              <Button onClick={() => refetch()} variant="outline" size="sm">
                <RefreshCw className="h-4 w-4 mr-2" />
                Actualiser
              </Button>
            </div>
          </CardHeader>

          <CardContent>
            {/* Filters */}
            <div className="mb-6 p-4 bg-muted/50 rounded-lg border">
              <div className="flex items-center gap-2 mb-4">
                <Filter className="h-4 w-4 text-muted-foreground" />
                <h3 className="font-semibold text-sm">Filtres</h3>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <div className="space-y-2">
                  <label className="text-sm font-medium">Type d'événement</label>
                  <Select value={eventFilter} onValueChange={(value) => { setEventFilter(value); setPage(0); }}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Tous les événements</SelectItem>
                      <SelectItem value="auth">🔐 Authentification</SelectItem>
                      <SelectItem value="data">📊 Accès aux données</SelectItem>
                      <SelectItem value="intake">📥 Réception</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <label className="text-sm font-medium">ID Utilisateur</label>
                  <Input
                    placeholder="UUID ou vide pour tous"
                    value={userFilter}
                    onChange={(e) => { setUserFilter(e.target.value); setPage(0); }}
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-sm font-medium">Date de début</label>
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button variant="outline" className="w-full justify-start text-left font-normal">
                        <CalendarIcon className="mr-2 h-4 w-4" />
                        {startDate ? format(startDate, "P", { locale: fr }) : "Sélectionner"}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0">
                      <Calendar
                        mode="single"
                        selected={startDate}
                        onSelect={(date) => { setStartDate(date); setPage(0); }}
                        initialFocus
                      />
                    </PopoverContent>
                  </Popover>
                </div>

                <div className="space-y-2">
                  <label className="text-sm font-medium">Date de fin</label>
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button variant="outline" className="w-full justify-start text-left font-normal">
                        <CalendarIcon className="mr-2 h-4 w-4" />
                        {endDate ? format(endDate, "P", { locale: fr }) : "Sélectionner"}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0">
                      <Calendar
                        mode="single"
                        selected={endDate}
                        onSelect={(date) => { setEndDate(date); setPage(0); }}
                        initialFocus
                      />
                    </PopoverContent>
                  </Popover>
                </div>
              </div>

              {(eventFilter !== "all" || userFilter || startDate || endDate) && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="mt-4"
                  onClick={() => {
                    setEventFilter("all");
                    setUserFilter("");
                    setStartDate(undefined);
                    setEndDate(undefined);
                    setPage(0);
                  }}
                >
                  Réinitialiser les filtres
                </Button>
              )}
            </div>

            {/* Table */}
            {isLoading ? (
              <div className="text-center py-12">
                <div className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-solid border-primary border-r-transparent"></div>
                <p className="mt-4 text-muted-foreground">Chargement des événements...</p>
              </div>
            ) : auditLogs?.logs.length === 0 ? (
              <div className="text-center py-12">
                <Shield className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
                <p className="text-muted-foreground">Aucun événement trouvé avec ces filtres</p>
              </div>
            ) : (
              <>
                <div className="border rounded-lg overflow-hidden">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-[180px]">Date/Heure</TableHead>
                        <TableHead className="w-[250px]">Événement</TableHead>
                        <TableHead className="w-[200px]">Utilisateur</TableHead>
                        <TableHead>Détails</TableHead>
                        <TableHead className="w-[100px]">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {auditLogs?.logs.map((log) => {
                        const eventLabel = getEventLabel(log);
                        return (
                        <TableRow key={log.id}>
                          <TableCell className="font-mono text-xs">
                            {format(new Date(log.created_at_utc), "dd/MM/yyyy HH:mm:ss", { locale: fr })}
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline" className={getEventColor(eventLabel)}>
                              {getEventIcon(eventLabel)} {eventLabel}
                            </Badge>
                          </TableCell>
                          <TableCell className="font-mono text-xs">
                            {log.actor_user_id ? (
                              <span className="text-muted-foreground">{log.actor_user_id.slice(0, 8)}...</span>
                            ) : (
                              <span className="text-muted-foreground italic">Système</span>
                            )}
                          </TableCell>
                          <TableCell className="max-w-md truncate text-sm text-muted-foreground">
                            {log.doc_id && <span className="font-mono">Doc: {log.doc_id.slice(0, 15)}... </span>}
                            {log.success === false && <span className="text-red-500">❌ Erreur</span>}
                          </TableCell>
                          <TableCell>
                            <Sheet>
                              <SheetTrigger asChild>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => setSelectedLog(log)}
                                >
                                  <Eye className="h-4 w-4" />
                                </Button>
                              </SheetTrigger>
                              <SheetContent className="w-[600px] sm:max-w-[600px] overflow-y-auto">
                                <SheetHeader>
                                  <SheetTitle>Détails de l'événement</SheetTitle>
                                  <SheetDescription>
                                    {format(new Date(log.created_at_utc), "PPpp", { locale: fr })}
                                  </SheetDescription>
                                </SheetHeader>
                                <div className="mt-6 space-y-4">
                                  <div>
                                    <label className="text-sm font-semibold">ID</label>
                                    <p className="font-mono text-xs text-muted-foreground mt-1">{log.id}</p>
                                  </div>
                                  <div>
                                    <label className="text-sm font-semibold">Fonction</label>
                                    <div className="mt-1">
                                      <Badge variant="outline" className={getEventColor(eventLabel)}>
                                        {getEventIcon(eventLabel)} {eventLabel}
                                      </Badge>
                                    </div>
                                  </div>
                                  {log.actor_user_id && (
                                    <div>
                                      <label className="text-sm font-semibold">Utilisateur</label>
                                      <p className="font-mono text-xs text-muted-foreground mt-1">{log.actor_user_id}</p>
                                    </div>
                                  )}
                                  {log.doc_id && (
                                    <div>
                                      <label className="text-sm font-semibold">Document</label>
                                      <p className="font-mono text-xs text-muted-foreground mt-1">{log.doc_id}</p>
                                    </div>
                                  )}
                                  {log.success === false && log.error_message && (
                                    <div>
                                      <label className="text-sm font-semibold text-red-500">Erreur</label>
                                      <p className="text-xs text-red-500 mt-1">{log.error_message}</p>
                                    </div>
                                  )}
                                  {log.duration_ms && (
                                    <div>
                                      <label className="text-sm font-semibold">Durée</label>
                                      <p className="text-xs text-muted-foreground mt-1">{log.duration_ms}ms</p>
                                    </div>
                                  )}
                                  {log.ip_address && (
                                    <div>
                                      <label className="text-sm font-semibold">Adresse IP</label>
                                      <p className="font-mono text-xs text-muted-foreground mt-1">{String(log.ip_address)}</p>
                                    </div>
                                  )}
                                  {log.user_agent && (
                                    <div>
                                      <label className="text-sm font-semibold">User Agent</label>
                                      <p className="text-xs text-muted-foreground mt-1">{String(log.user_agent)}</p>
                                    </div>
                                  )}
                                  <div>
                                    <label className="text-sm font-semibold">Métadonnées</label>
                                    <pre className="mt-1 p-3 bg-muted rounded text-xs overflow-auto max-h-96">
                                      {JSON.stringify(log.metadata_json || log.details_json || {}, null, 2)}
                                    </pre>
                                  </div>
                                </div>
                              </SheetContent>
                            </Sheet>
                          </TableCell>
                        </TableRow>
                      )})}
                    </TableBody>
                  </Table>
                </div>

                {/* Pagination */}
                {totalPages > 1 && (
                  <div className="flex items-center justify-between mt-4">
                    <p className="text-sm text-muted-foreground">
                      Page {page + 1} sur {totalPages} ({auditLogs?.totalCount} événements au total)
                    </p>
                    <div className="flex gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setPage((p) => Math.max(0, p - 1))}
                        disabled={page === 0}
                      >
                        <ChevronLeft className="h-4 w-4" />
                        Précédent
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setPage((p) => p + 1)}
                        disabled={page >= totalPages - 1}
                      >
                        Suivant
                        <ChevronRight className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                )}
              </>
            )}
          </CardContent>
        </Card>
      </main>
    </div>
  );
};

export default AuditLogs;
