import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Link } from "react-router-dom";
import { Clock, Play, RefreshCw, CheckCircle2, XCircle, AlertCircle, Calendar } from "lucide-react";
import { format } from "date-fns";
import { fr } from "date-fns/locale";
import { toast } from "sonner";

interface CronJob {
  jobid: number;
  schedule: string;
  command: string;
  nodename: string;
  nodeport: number;
  database: string;
  username: string;
  active: boolean;
  jobname: string;
}

interface CronJobRun {
  runid: number;
  jobid: number;
  job_pid: number;
  database: string;
  username: string;
  command: string;
  status: string;
  return_message: string;
  start_time: string;
  end_time: string;
  duration: string;
}

const CronJobs = () => {
  const queryClient = useQueryClient();
  const [selectedJobId, setSelectedJobId] = useState<number | null>(null);

  // Fetch cron jobs
  const { data: cronJobs, isLoading: jobsLoading, error: jobsError } = useQuery({
    queryKey: ["cron-jobs"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("cron_jobs_view")
        .select("*")
        .order("jobid", { ascending: true });

      if (error) throw error;
      return data as CronJob[];
    },
    refetchInterval: 30000, // Refresh every 30s
  });

  // Fetch cron job runs history
  const { data: cronRuns, isLoading: runsLoading } = useQuery({
    queryKey: ["cron-runs", selectedJobId],
    queryFn: async () => {
      let query = supabase
        .from("cron_job_runs_view")
        .select("*")
        .order("start_time", { ascending: false })
        .limit(100);

      if (selectedJobId) {
        query = query.eq("jobid", selectedJobId);
      }

      const { data, error } = await query;
      if (error) throw error;
      return data as CronJobRun[];
    },
    refetchInterval: 30000,
  });

  // Toggle job active status
  const toggleJobMutation = useMutation({
    mutationFn: async ({ jobId, shouldActivate }: { jobId: number; shouldActivate: boolean }) => {
      const { data, error } = await supabase.rpc("toggle_cron_job", {
        job_id: jobId,
        should_activate: shouldActivate,
      });

      if (error) throw error;
      return data;
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["cron-jobs"] });
      toast.success(
        variables.shouldActivate
          ? "Tâche activée avec succès"
          : "Tâche désactivée avec succès"
      );
    },
    onError: (error: any) => {
      toast.error(`Erreur: ${error.message}`);
    },
  });

  // Trigger job manually
  const triggerJobMutation = useMutation({
    mutationFn: async (jobId: number) => {
      const { data, error } = await supabase.rpc("trigger_cron_job", {
        job_id: jobId,
      });

      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["cron-runs"] });
      toast.success("Tâche déclenchée avec succès");
    },
    onError: (error: any) => {
      toast.error(`Erreur: ${error.message}`);
    },
  });

  const getScheduleDescription = (schedule: string) => {
    const schedules: Record<string, string> = {
      "0 2 * * *": "Tous les jours à 2h00",
      "0 * * * *": "Toutes les heures",
      "*/5 * * * *": "Toutes les 5 minutes",
      "0 0 * * 0": "Tous les dimanches à minuit",
    };
    return schedules[schedule] || schedule;
  };

  const getStatusColor = (status: string) => {
    if (status === "succeeded") return "bg-green-500/10 text-green-500 border-green-500/20";
    if (status === "failed") return "bg-red-500/10 text-red-500 border-red-500/20";
    return "bg-gray-500/10 text-gray-500 border-gray-500/20";
  };

  const getStatusIcon = (status: string) => {
    if (status === "succeeded") return <CheckCircle2 className="h-4 w-4" />;
    if (status === "failed") return <XCircle className="h-4 w-4" />;
    return <AlertCircle className="h-4 w-4" />;
  };

  if (jobsError) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-secondary to-background p-8">
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>
            Erreur lors du chargement des tâches planifiées. Vous devez être admin pour accéder à cette page.
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-secondary to-background">
      <header className="border-b bg-card/50 backdrop-blur-sm">
        <div className="container mx-auto px-4 py-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Clock className="h-8 w-8 text-primary" />
              <div>
                <h1 className="text-2xl font-bold">Gestion des Cron Jobs</h1>
                <p className="text-sm text-muted-foreground">
                  Planification et monitoring des tâches automatisées
                </p>
              </div>
            </div>
            <Link
              to="/"
              className="px-4 py-2 bg-secondary text-secondary-foreground rounded-lg hover:bg-secondary/90 transition-colors text-sm"
            >
              ← Retour
            </Link>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8">
        <Tabs defaultValue="jobs" className="space-y-6">
          <TabsList className="grid w-full max-w-md grid-cols-2">
            <TabsTrigger value="jobs" className="flex items-center gap-2">
              <Calendar className="h-4 w-4" />
              Tâches Planifiées
            </TabsTrigger>
            <TabsTrigger value="history" className="flex items-center gap-2">
              <Clock className="h-4 w-4" />
              Historique
            </TabsTrigger>
          </TabsList>

          {/* Jobs List Tab */}
          <TabsContent value="jobs">
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle className="flex items-center gap-2">
                      <Calendar className="h-5 w-5" />
                      Tâches Planifiées
                    </CardTitle>
                    <CardDescription>
                      {cronJobs?.length || 0} tâches configurées
                    </CardDescription>
                  </div>
                  <Button
                    onClick={() => queryClient.invalidateQueries({ queryKey: ["cron-jobs"] })}
                    variant="outline"
                    size="sm"
                  >
                    <RefreshCw className="h-4 w-4 mr-2" />
                    Actualiser
                  </Button>
                </div>
              </CardHeader>

              <CardContent>
                {jobsLoading ? (
                  <div className="text-center py-12">
                    <div className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-solid border-primary border-r-transparent"></div>
                    <p className="mt-4 text-muted-foreground">Chargement des tâches...</p>
                  </div>
                ) : cronJobs?.length === 0 ? (
                  <div className="text-center py-12">
                    <Clock className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
                    <p className="text-muted-foreground">Aucune tâche planifiée configurée</p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {cronJobs?.map((job) => (
                      <Card key={job.jobid} className="border-2">
                        <CardContent className="pt-6">
                          <div className="flex items-start justify-between">
                            <div className="flex-1 space-y-3">
                              <div className="flex items-center gap-3">
                                <Badge variant="outline" className="font-mono">
                                  ID: {job.jobid}
                                </Badge>
                                <Badge
                                  variant={job.active ? "default" : "secondary"}
                                  className={job.active ? "bg-green-500" : ""}
                                >
                                  {job.active ? "Actif" : "Inactif"}
                                </Badge>
                              </div>

                              <div>
                                <h3 className="font-semibold text-lg">{job.jobname || "Sans nom"}</h3>
                                <p className="text-sm text-muted-foreground mt-1">
                                  <Clock className="h-3 w-3 inline mr-1" />
                                  {getScheduleDescription(job.schedule)}
                                </p>
                                <p className="text-xs font-mono text-muted-foreground mt-1">
                                  Cron: {job.schedule}
                                </p>
                              </div>

                              <div className="bg-muted p-3 rounded text-xs font-mono max-h-32 overflow-auto">
                                {job.command.length > 200
                                  ? job.command.slice(0, 200) + "..."
                                  : job.command}
                              </div>

                              <div className="flex items-center gap-4 text-xs text-muted-foreground">
                                <span>Database: {job.database}</span>
                                <span>User: {job.username}</span>
                              </div>
                            </div>

                            <div className="flex flex-col gap-2 ml-4">
                              <div className="flex items-center gap-2">
                                <Switch
                                  checked={job.active}
                                  onCheckedChange={(checked) => {
                                    toggleJobMutation.mutate({
                                      jobId: job.jobid,
                                      shouldActivate: checked,
                                    });
                                  }}
                                  disabled={toggleJobMutation.isPending}
                                />
                                <span className="text-sm">
                                  {job.active ? "Activé" : "Désactivé"}
                                </span>
                              </div>

                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => triggerJobMutation.mutate(job.jobid)}
                                disabled={triggerJobMutation.isPending}
                              >
                                <Play className="h-3 w-3 mr-1" />
                                Déclencher
                              </Button>

                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => {
                                  setSelectedJobId(job.jobid);
                                  document.querySelector('[value="history"]')?.dispatchEvent(
                                    new MouseEvent('click', { bubbles: true })
                                  );
                                }}
                              >
                                Voir l'historique
                              </Button>
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* History Tab */}
          <TabsContent value="history">
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle className="flex items-center gap-2">
                      <Clock className="h-5 w-5" />
                      Historique d'Exécution
                    </CardTitle>
                    <CardDescription>
                      {selectedJobId
                        ? `Historique pour la tâche #${selectedJobId}`
                        : "Toutes les exécutions récentes"}
                    </CardDescription>
                  </div>
                  <div className="flex gap-2">
                    {selectedJobId && (
                      <Button
                        onClick={() => setSelectedJobId(null)}
                        variant="outline"
                        size="sm"
                      >
                        Voir toutes
                      </Button>
                    )}
                    <Button
                      onClick={() => queryClient.invalidateQueries({ queryKey: ["cron-runs"] })}
                      variant="outline"
                      size="sm"
                    >
                      <RefreshCw className="h-4 w-4 mr-2" />
                      Actualiser
                    </Button>
                  </div>
                </div>
              </CardHeader>

              <CardContent>
                {runsLoading ? (
                  <div className="text-center py-12">
                    <div className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-solid border-primary border-r-transparent"></div>
                    <p className="mt-4 text-muted-foreground">Chargement de l'historique...</p>
                  </div>
                ) : cronRuns?.length === 0 ? (
                  <div className="text-center py-12">
                    <Clock className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
                    <p className="text-muted-foreground">Aucune exécution enregistrée</p>
                  </div>
                ) : (
                  <div className="border rounded-lg overflow-hidden">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>ID Tâche</TableHead>
                          <TableHead>Statut</TableHead>
                          <TableHead>Début</TableHead>
                          <TableHead>Fin</TableHead>
                          <TableHead>Durée</TableHead>
                          <TableHead>Message</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {cronRuns?.map((run) => (
                          <TableRow key={run.runid}>
                            <TableCell className="font-mono text-sm">
                              #{run.jobid}
                            </TableCell>
                            <TableCell>
                              <Badge variant="outline" className={getStatusColor(run.status)}>
                                {getStatusIcon(run.status)}
                                <span className="ml-1">{run.status}</span>
                              </Badge>
                            </TableCell>
                            <TableCell className="text-xs">
                              {format(new Date(run.start_time), "dd/MM/yy HH:mm:ss", { locale: fr })}
                            </TableCell>
                            <TableCell className="text-xs">
                              {run.end_time
                                ? format(new Date(run.end_time), "dd/MM/yy HH:mm:ss", { locale: fr })
                                : "En cours..."}
                            </TableCell>
                            <TableCell className="text-xs font-mono">
                              {run.duration || "N/A"}
                            </TableCell>
                            <TableCell className="max-w-md truncate text-xs text-muted-foreground">
                              {run.return_message || "Aucun message"}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </main>
    </div>
  );
};

export default CronJobs;
