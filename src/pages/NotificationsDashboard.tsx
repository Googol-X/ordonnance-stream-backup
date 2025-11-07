import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { toast } from "sonner";
import { 
  Bell, 
  Mail, 
  MessageSquare, 
  CheckCircle2, 
  XCircle, 
  Clock,
  Activity,
  TrendingUp,
  Filter
} from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { fr } from "date-fns/locale";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

interface Notification {
  notification_id: string;
  doc_id: string;
  canal: string;
  statut: string;
  horodatage_utc: string;
  error_message: string | null;
  payload_envoye: any;
}

interface Stats {
  total: number;
  sent: number;
  failed: number;
  email_sent: number;
  sms_sent: number;
  success_rate: number;
}

export default function NotificationsDashboard() {
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [stats, setStats] = useState<Stats>({
    total: 0,
    sent: 0,
    failed: 0,
    email_sent: 0,
    sms_sent: 0,
    success_rate: 0,
  });
  const [loading, setLoading] = useState(true);
  const [filterCanal, setFilterCanal] = useState<string>("ALL");
  const [filterStatut, setFilterStatut] = useState<string>("ALL");

  useEffect(() => {
    loadNotifications();
    
    // Subscribe to realtime changes
    const channel = supabase
      .channel('notifications-changes')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'notifications_log'
        },
        (payload) => {
          console.log('[dashboard] Changement détecté:', payload);
          
          if (payload.eventType === 'INSERT') {
            const newNotif = payload.new as Notification;
            setNotifications(prev => [newNotif, ...prev]);
            
            // Toast pour nouvelle notification
            toast.info(`Nouvelle notification ${newNotif.statut}`, {
              description: `${newNotif.canal} pour ${newNotif.doc_id.substring(0, 12)}...`,
            });
          } else if (payload.eventType === 'UPDATE') {
            setNotifications(prev => 
              prev.map(n => n.notification_id === payload.new.notification_id 
                ? payload.new as Notification 
                : n
              )
            );
          } else if (payload.eventType === 'DELETE') {
            setNotifications(prev => 
              prev.filter(n => n.notification_id !== payload.old.notification_id)
            );
          }
          
          // Recalculer les stats
          calculateStats();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  useEffect(() => {
    calculateStats();
  }, [notifications]);

  const loadNotifications = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from("notifications_log")
        .select("*")
        .order("horodatage_utc", { ascending: false })
        .limit(100);

      if (error) throw error;

      setNotifications(data || []);
    } catch (error) {
      console.error("Erreur chargement notifications:", error);
      toast.error("Erreur lors du chargement");
    } finally {
      setLoading(false);
    }
  };

  const calculateStats = () => {
    const sent = notifications.filter(n => n.statut === "SENT").length;
    const failed = notifications.filter(n => n.statut === "FAILED").length;
    const emailSent = notifications.filter(n => n.canal === "EMAIL" && n.statut === "SENT").length;
    const smsSent = notifications.filter(n => n.canal === "SMS" && n.statut === "SENT").length;
    
    setStats({
      total: notifications.length,
      sent,
      failed,
      email_sent: emailSent,
      sms_sent: smsSent,
      success_rate: notifications.length > 0 ? (sent / notifications.length) * 100 : 0,
    });
  };

  const getFilteredNotifications = () => {
    return notifications.filter(n => {
      const canalMatch = filterCanal === "ALL" || n.canal === filterCanal;
      const statutMatch = filterStatut === "ALL" || n.statut === filterStatut;
      return canalMatch && statutMatch;
    });
  };

  const isRecent = (date: string) => {
    const diff = Date.now() - new Date(date).getTime();
    return diff < 5 * 60 * 1000; // < 5 minutes
  };

  const filteredNotifications = getFilteredNotifications();

  return (
    <div className="container mx-auto p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold flex items-center gap-2">
            <Activity className="h-8 w-8 text-primary" />
            Dashboard Notifications Temps Réel
          </h1>
          <p className="text-muted-foreground mt-2">
            Monitoring des notifications d'urgence U1 (dernières 100)
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="outline" className="text-sm">
            <div className="h-2 w-2 rounded-full bg-green-500 mr-2 animate-pulse" />
            Live
          </Badge>
          <Button variant="outline" onClick={loadNotifications} disabled={loading}>
            Actualiser
          </Button>
        </div>
      </div>

      {/* Statistiques */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-5">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total</CardTitle>
            <Bell className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.total}</div>
            <p className="text-xs text-muted-foreground">notifications envoyées</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Réussis</CardTitle>
            <CheckCircle2 className="h-4 w-4 text-green-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-green-600">{stats.sent}</div>
            <p className="text-xs text-muted-foreground">
              {stats.success_rate.toFixed(1)}% taux de succès
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Échecs</CardTitle>
            <XCircle className="h-4 w-4 text-red-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-red-600">{stats.failed}</div>
            <p className="text-xs text-muted-foreground">erreurs détectées</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Emails</CardTitle>
            <Mail className="h-4 w-4 text-blue-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-blue-600">{stats.email_sent}</div>
            <p className="text-xs text-muted-foreground">emails envoyés</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">SMS</CardTitle>
            <MessageSquare className="h-4 w-4 text-purple-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-purple-600">{stats.sms_sent}</div>
            <p className="text-xs text-muted-foreground">SMS envoyés</p>
          </CardContent>
        </Card>
      </div>

      {/* Filtres */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Filter className="h-5 w-5" />
            Filtres
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex gap-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">Canal</label>
              <Select value={filterCanal} onValueChange={setFilterCanal}>
                <SelectTrigger className="w-[180px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">Tous</SelectItem>
                  <SelectItem value="EMAIL">Email</SelectItem>
                  <SelectItem value="SMS">SMS</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Statut</label>
              <Select value={filterStatut} onValueChange={setFilterStatut}>
                <SelectTrigger className="w-[180px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">Tous</SelectItem>
                  <SelectItem value="SENT">Envoyé</SelectItem>
                  <SelectItem value="FAILED">Échoué</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Liste des notifications */}
      <Card>
        <CardHeader>
          <CardTitle>Historique des notifications</CardTitle>
          <CardDescription>
            {filteredNotifications.length} notification(s) affichée(s)
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="text-center py-8 text-muted-foreground">
              Chargement...
            </div>
          ) : filteredNotifications.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              Aucune notification trouvée
            </div>
          ) : (
            <div className="space-y-3">
              {filteredNotifications.map((notif) => (
                <div
                  key={notif.notification_id}
                  className={`p-4 rounded-lg border ${
                    isRecent(notif.horodatage_utc)
                      ? "bg-primary/5 border-primary/20"
                      : "bg-secondary/20"
                  }`}
                >
                  <div className="flex items-start justify-between">
                    <div className="flex-1 space-y-2">
                      {/* En-tête */}
                      <div className="flex items-center gap-2">
                        {notif.canal === "EMAIL" ? (
                          <Mail className="h-4 w-4 text-blue-500" />
                        ) : (
                          <MessageSquare className="h-4 w-4 text-purple-500" />
                        )}
                        <span className="font-mono text-sm font-medium">
                          {notif.doc_id}
                        </span>
                        {isRecent(notif.horodatage_utc) && (
                          <Badge variant="outline" className="text-xs">
                            <TrendingUp className="h-3 w-3 mr-1" />
                            Récent
                          </Badge>
                        )}
                      </div>

                      {/* Statut et délai */}
                      <div className="flex items-center gap-4 text-sm">
                        <div className="flex items-center gap-1">
                          {notif.statut === "SENT" ? (
                            <>
                              <CheckCircle2 className="h-4 w-4 text-green-500" />
                              <span className="text-green-600 font-medium">Envoyé</span>
                            </>
                          ) : (
                            <>
                              <XCircle className="h-4 w-4 text-red-500" />
                              <span className="text-red-600 font-medium">Échoué</span>
                            </>
                          )}
                        </div>
                        <Separator orientation="vertical" className="h-4" />
                        <div className="flex items-center gap-1 text-muted-foreground">
                          <Clock className="h-4 w-4" />
                          {formatDistanceToNow(new Date(notif.horodatage_utc), {
                            addSuffix: true,
                            locale: fr,
                          })}
                        </div>
                      </div>

                      {/* Destinataire */}
                      {notif.payload_envoye?.to && (
                        <div className="text-sm">
                          <span className="text-muted-foreground">Destinataire: </span>
                          <span className="font-mono">{notif.payload_envoye.to}</span>
                        </div>
                      )}

                      {/* Erreur */}
                      {notif.error_message && (
                        <div className="text-sm text-red-600 bg-red-50 dark:bg-red-950/30 p-2 rounded">
                          <span className="font-medium">Erreur: </span>
                          {notif.error_message}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
