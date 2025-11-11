import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Loader2, Users, Shield, Eye, Settings, TrendingUp, RefreshCw } from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";

interface RoleStats {
  admin: number;
  reviewer: number;
  operator: number;
  total: number;
}

interface RecentUser {
  email: string;
  role: string;
  created_at: string;
}

export default function AdminDashboard() {
  const [stats, setStats] = useState<RoleStats>({ admin: 0, reviewer: 0, operator: 0, total: 0 });
  const [recentUsers, setRecentUsers] = useState<RecentUser[]>([]);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    checkAdminAccess();
  }, []);

  const checkAdminAccess = async () => {
    try {
      const { data: { user }, error: userError } = await supabase.auth.getUser();
      
      if (userError || !user) {
        toast({
          title: "Non authentifié",
          variant: "destructive"
        });
        navigate("/login");
        return;
      }

      const { data: roleData } = await supabase
        .from('user_roles')
        .select('role')
        .eq('user_id', user.id)
        .eq('role', 'admin')
        .maybeSingle();

      if (!roleData || roleData.role !== 'admin') {
        toast({
          title: "Accès refusé : rôle admin requis",
          variant: "destructive"
        });
        navigate("/");
        return;
      }

      await loadDashboardData();
    } catch (error) {
      console.error("Error checking admin access:", error);
      navigate("/");
    }
  };

  const loadDashboardData = async () => {
    setLoading(true);
    try {
      // Get all user roles
      const { data: rolesData, error: rolesError } = await supabase
        .from("user_roles")
        .select("user_id, role, created_at_utc");

      if (rolesError) throw rolesError;

      // Calculate role stats
      const roleStats: RoleStats = {
        admin: 0,
        reviewer: 0,
        operator: 0,
        total: 0
      };

      const userRolesMap = new Map<string, Set<string>>();

      rolesData?.forEach(role => {
        if (!userRolesMap.has(role.user_id)) {
          userRolesMap.set(role.user_id, new Set());
        }
        userRolesMap.get(role.user_id)?.add(role.role);
      });

      roleStats.total = userRolesMap.size;

      rolesData?.forEach(role => {
        if (role.role === 'admin') roleStats.admin++;
        if (role.role === 'reviewer') roleStats.reviewer++;
        if (role.role === 'operator') roleStats.operator++;
      });

      setStats(roleStats);

      // Get recent users with roles (last 5)
      const recentRoles = rolesData
        ?.sort((a, b) => new Date(b.created_at_utc).getTime() - new Date(a.created_at_utc).getTime())
        .slice(0, 5) || [];

      // Fetch user emails for recent roles - simplified version
      const recentUsersWithEmails: RecentUser[] = recentRoles.map(role => ({
        email: `Utilisateur ${role.user_id.slice(0, 8)}`,
        role: role.role,
        created_at: role.created_at_utc
      }));

      setRecentUsers(recentUsersWithEmails);

    } catch (error) {
      console.error("Error loading dashboard data:", error);
      toast({
        title: "Erreur lors du chargement des données",
        variant: "destructive"
      });
    } finally {
      setLoading(false);
    }
  };

  const getRoleBadgeVariant = (role: string) => {
    switch (role) {
      case 'admin':
        return 'destructive';
      case 'reviewer':
        return 'default';
      case 'operator':
        return 'secondary';
      default:
        return 'outline';
    }
  };

  const getRoleIcon = (role: string) => {
    switch (role) {
      case 'admin':
        return <Shield className="h-4 w-4" />;
      case 'reviewer':
        return <Eye className="h-4 w-4" />;
      case 'operator':
        return <Settings className="h-4 w-4" />;
      default:
        return null;
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-secondary to-background">
      <header className="border-b bg-card/50 backdrop-blur-sm">
        <div className="container mx-auto px-4 py-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Shield className="h-8 w-8 text-primary" />
              <div>
                <h1 className="text-2xl font-bold">Tableau de bord Admin</h1>
                <p className="text-sm text-muted-foreground">
                  Statistiques des utilisateurs et gestion des rôles
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button 
                onClick={() => navigate("/admin/users")}
                variant="default"
              >
                <Users className="h-4 w-4 mr-2" />
                Gérer les utilisateurs
              </Button>
              <Button 
                onClick={() => navigate("/admin/reprocess-documents")}
                variant="secondary"
              >
                <RefreshCw className="h-4 w-4 mr-2" />
                Retraiter documents
              </Button>
              <Button 
                onClick={() => navigate("/admin/environment-check")}
                variant="secondary"
              >
                <Shield className="h-4 w-4 mr-2" />
                Environnement E2E
              </Button>
              <Button 
                onClick={() => navigate("/")}
                variant="outline"
              >
                Accueil
              </Button>
            </div>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8">
        <div className="space-y-8">
          {/* Stats Cards */}
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">
                  Total Utilisateurs
                </CardTitle>
                <Users className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{stats.total}</div>
                <p className="text-xs text-muted-foreground">
                  Utilisateurs avec rôles
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">
                  Administrateurs
                </CardTitle>
                <Shield className="h-4 w-4 text-destructive" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{stats.admin}</div>
                <p className="text-xs text-muted-foreground">
                  Accès complet
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">
                  Reviewers
                </CardTitle>
                <Eye className="h-4 w-4 text-primary" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{stats.reviewer}</div>
                <p className="text-xs text-muted-foreground">
                  Validation documents
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">
                  Operators
                </CardTitle>
                <Settings className="h-4 w-4 text-secondary-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{stats.operator}</div>
                <p className="text-xs text-muted-foreground">
                  Gestion opérationnelle
                </p>
              </CardContent>
            </Card>
          </div>

          {/* Distribution Chart */}
          <Card>
            <CardHeader>
              <CardTitle>Distribution des rôles</CardTitle>
              <CardDescription>
                Répartition des utilisateurs par type de rôle
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Badge variant="destructive" className="gap-1">
                      <Shield className="h-3 w-3" />
                      Admin
                    </Badge>
                    <span className="text-sm text-muted-foreground">
                      {stats.total > 0 ? Math.round((stats.admin / stats.total) * 100) : 0}%
                    </span>
                  </div>
                  <div className="flex-1 mx-4">
                    <div className="h-2 bg-muted rounded-full overflow-hidden">
                      <div 
                        className="h-full bg-destructive transition-all duration-300"
                        style={{ width: `${stats.total > 0 ? (stats.admin / stats.total) * 100 : 0}%` }}
                      />
                    </div>
                  </div>
                  <span className="text-sm font-medium">{stats.admin}</span>
                </div>

                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Badge variant="default" className="gap-1">
                      <Eye className="h-3 w-3" />
                      Reviewer
                    </Badge>
                    <span className="text-sm text-muted-foreground">
                      {stats.total > 0 ? Math.round((stats.reviewer / stats.total) * 100) : 0}%
                    </span>
                  </div>
                  <div className="flex-1 mx-4">
                    <div className="h-2 bg-muted rounded-full overflow-hidden">
                      <div 
                        className="h-full bg-primary transition-all duration-300"
                        style={{ width: `${stats.total > 0 ? (stats.reviewer / stats.total) * 100 : 0}%` }}
                      />
                    </div>
                  </div>
                  <span className="text-sm font-medium">{stats.reviewer}</span>
                </div>

                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Badge variant="secondary" className="gap-1">
                      <Settings className="h-3 w-3" />
                      Operator
                    </Badge>
                    <span className="text-sm text-muted-foreground">
                      {stats.total > 0 ? Math.round((stats.operator / stats.total) * 100) : 0}%
                    </span>
                  </div>
                  <div className="flex-1 mx-4">
                    <div className="h-2 bg-muted rounded-full overflow-hidden">
                      <div 
                        className="h-full bg-secondary transition-all duration-300"
                        style={{ width: `${stats.total > 0 ? (stats.operator / stats.total) * 100 : 0}%` }}
                      />
                    </div>
                  </div>
                  <span className="text-sm font-medium">{stats.operator}</span>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Recent Users */}
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle>Rôles récemment attribués</CardTitle>
                  <CardDescription>
                    Les 5 dernières attributions de rôles
                  </CardDescription>
                </div>
                <TrendingUp className="h-5 w-5 text-primary" />
              </div>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Email</TableHead>
                    <TableHead>Rôle</TableHead>
                    <TableHead>Date d'attribution</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {recentUsers.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={3} className="text-center text-muted-foreground">
                        Aucun rôle attribué récemment
                      </TableCell>
                    </TableRow>
                  ) : (
                    recentUsers.map((user, index) => (
                      <TableRow key={index}>
                        <TableCell className="font-medium">{user.email}</TableCell>
                        <TableCell>
                          <Badge variant={getRoleBadgeVariant(user.role)} className="gap-1">
                            {getRoleIcon(user.role)}
                            {user.role}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {new Date(user.created_at).toLocaleDateString('fr-FR', {
                            day: 'numeric',
                            month: 'long',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit'
                          })}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </div>
      </main>
    </div>
  );
}
