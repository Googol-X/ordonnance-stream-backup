import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { AlertCircle, CheckCircle, XCircle, Clock, Mail, MessageSquare } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { format } from "date-fns";
import { fr } from "date-fns/locale";

interface SystemAlert {
  alert_id: string;
  alert_type: string;
  severity: string;
  message: string;
  resolved: boolean;
  metadata: any;
  doc_id: string;
  created_at_utc: string;
}

interface NotificationLog {
  notification_id: string;
  doc_id: string;
  canal: string;
  statut: string;
  payload_envoye: any;
  error_message?: string;
  horodatage_utc: string;
}

interface AlertStats {
  total: number;
  active: number;
  acknowledged: number;
  resolved: number;
  emailsSent: number;
  smsSent: number;
  failed: number;
}

export default function SecurityAlerts() {
  const [alerts, setAlerts] = useState<SystemAlert[]>([]);
  const [notifications, setNotifications] = useState<NotificationLog[]>([]);
  const [stats, setStats] = useState<AlertStats>({
    total: 0,
    active: 0,
    acknowledged: 0,
    resolved: 0,
    emailsSent: 0,
    smsSent: 0,
    failed: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchAlerts = async () => {
    try {
      const { data: alertsData, error: alertsError } = await supabase
        .from('system_alerts')
        .select('*')
        .eq('alert_type', 'SECURITY_THRESHOLD')
        .order('created_at_utc', { ascending: false })
        .limit(50);

      if (alertsError) throw alertsError;

      setAlerts(alertsData || []);

      // Calculate stats
      const active = alertsData?.filter(a => !a.resolved).length || 0;
      const resolved = alertsData?.filter(a => a.resolved).length || 0;

      setStats(prev => ({
        ...prev,
        total: alertsData?.length || 0,
        active,
        acknowledged: 0,
        resolved,
      }));
    } catch (err) {
      console.error('Error fetching alerts:', err);
      setError(err instanceof Error ? err.message : 'Unknown error');
    }
  };

  const fetchNotifications = async () => {
    try {
      // Fetch recent security alert notifications
      const thirtyMinutesAgo = new Date(Date.now() - 30 * 60 * 1000).toISOString();
      
      const { data: notifData, error: notifError } = await supabase
        .from('notifications_log')
        .select('*')
        .gte('horodatage_utc', thirtyMinutesAgo)
        .order('horodatage_utc', { ascending: false })
        .limit(100);

      if (notifError) throw notifError;

      setNotifications(notifData || []);

      // Calculate notification stats
      const emailsSent = notifData?.filter(n => n.canal === 'EMAIL' && n.statut === 'SENT').length || 0;
      const smsSent = notifData?.filter(n => n.canal === 'SMS' && n.statut === 'SENT').length || 0;
      const failed = notifData?.filter(n => n.statut === 'FAILED').length || 0;

      setStats(prev => ({
        ...prev,
        emailsSent,
        smsSent,
        failed,
      }));
    } catch (err) {
      console.error('Error fetching notifications:', err);
    }
  };

  const loadAllData = async () => {
    setLoading(true);
    await Promise.all([fetchAlerts(), fetchNotifications()]);
    setLoading(false);
  };

  useEffect(() => {
    loadAllData();

    // Set up realtime subscriptions
    const alertsChannel = supabase
      .channel('security-alerts-changes')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'system_alerts',
          filter: 'alert_type=eq.SECURITY_THRESHOLD'
        },
        () => {
          console.log('Alert changed, refreshing...');
          fetchAlerts();
        }
      )
      .subscribe();

    const notificationsChannel = supabase
      .channel('notifications-changes')
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'notifications_log'
        },
        () => {
          console.log('New notification, refreshing...');
          fetchNotifications();
        }
      )
      .subscribe();

    // Auto-refresh every 30 seconds
    const interval = setInterval(loadAllData, 30000);

    return () => {
      supabase.removeChannel(alertsChannel);
      supabase.removeChannel(notificationsChannel);
      clearInterval(interval);
    };
  }, []);

  const getSeverityColor = (severity: string) => {
    switch (severity) {
      case 'critical': return 'destructive';
      case 'high': return 'destructive';
      case 'medium': return 'default';
      default: return 'secondary';
    }
  };

  const getStatusIcon = (resolved: boolean) => {
    if (resolved) {
      return <CheckCircle className="h-4 w-4 text-success" />;
    }
    return <AlertCircle className="h-4 w-4 text-destructive" />;
  };

  const getNotifStatusIcon = (status: string) => {
    switch (status) {
      case 'SENT': return <CheckCircle className="h-4 w-4 text-success" />;
      case 'FAILED': return <XCircle className="h-4 w-4 text-destructive" />;
      default: return <Clock className="h-4 w-4" />;
    }
  };

  if (loading) {
    return (
      <div className="container mx-auto p-6">
        <div className="flex items-center justify-center h-64">
          <div className="text-muted-foreground">Chargement des alertes...</div>
        </div>
      </div>
    );
  }

  return (
    <div className="container mx-auto p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Alertes de Sécurité</h1>
          <p className="text-muted-foreground">Surveillance en temps réel des alertes et notifications</p>
        </div>
        <Badge variant="outline" className="text-sm">
          Mise à jour automatique
        </Badge>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Alertes Actives</CardTitle>
            <AlertCircle className="h-4 w-4 text-destructive" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.active}</div>
            <p className="text-xs text-muted-foreground">
              sur {stats.total} total
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Emails Envoyés</CardTitle>
            <Mail className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.emailsSent}</div>
            <p className="text-xs text-muted-foreground">
              derniers 30 min
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">SMS Envoyés</CardTitle>
            <MessageSquare className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.smsSent}</div>
            <p className="text-xs text-muted-foreground">
              derniers 30 min
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Notifications Échouées</CardTitle>
            <XCircle className="h-4 w-4 text-destructive" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.failed}</div>
            <p className="text-xs text-muted-foreground">
              à investiguer
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Alerts Table */}
      <Card>
        <CardHeader>
          <CardTitle>Alertes de Sécurité</CardTitle>
          <CardDescription>
            Historique des alertes détectées et leur statut
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Statut</TableHead>
                  <TableHead>Sévérité</TableHead>
                  <TableHead>Message</TableHead>
                  <TableHead>Détails</TableHead>
                  <TableHead>Date</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {alerts.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="text-center text-muted-foreground">
                      Aucune alerte de sécurité
                    </TableCell>
                  </TableRow>
                ) : (
                  alerts.map((alert) => (
                    <TableRow key={alert.alert_id}>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          {getStatusIcon(alert.resolved)}
                          <span className="text-sm">{alert.resolved ? 'RÉSOLU' : 'ACTIF'}</span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant={getSeverityColor(alert.severity)}>
                          {alert.severity.toUpperCase()}
                        </Badge>
                      </TableCell>
                      <TableCell className="max-w-md">
                        <div className="text-sm">{alert.message}</div>
                      </TableCell>
                      <TableCell>
                        {alert.metadata && (
                          <div className="text-xs text-muted-foreground">
                            <div>Count: {alert.metadata.count}</div>
                            <div>Threshold: {alert.metadata.threshold}</div>
                            <div>Window: {alert.metadata.window_minutes}min</div>
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {format(new Date(alert.created_at_utc), 'dd/MM/yyyy HH:mm', { locale: fr })}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {/* Notifications Table */}
      <Card>
        <CardHeader>
          <CardTitle>Notifications Envoyées</CardTitle>
          <CardDescription>
            Détails des emails et SMS envoyés (derniers 30 minutes)
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Statut</TableHead>
                  <TableHead>Canal</TableHead>
                  <TableHead>Document</TableHead>
                  <TableHead>Détails</TableHead>
                  <TableHead>Date</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {notifications.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="text-center text-muted-foreground">
                      Aucune notification récente
                    </TableCell>
                  </TableRow>
                ) : (
                  notifications.map((notif) => (
                    <TableRow key={notif.notification_id}>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          {getNotifStatusIcon(notif.statut)}
                          <span className="text-sm">{notif.statut}</span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline">
                          {notif.canal === 'EMAIL' ? (
                            <Mail className="h-3 w-3 mr-1" />
                          ) : (
                            <MessageSquare className="h-3 w-3 mr-1" />
                          )}
                          {notif.canal}
                        </Badge>
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        {notif.doc_id}
                      </TableCell>
                      <TableCell className="max-w-xs">
                        {notif.error_message ? (
                          <div className="text-xs text-destructive truncate">
                            {notif.error_message}
                          </div>
                        ) : (
                          <div className="text-xs text-muted-foreground">
                            {notif.payload_envoye?.provider || 'N/A'}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {format(new Date(notif.horodatage_utc), 'HH:mm:ss', { locale: fr })}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
