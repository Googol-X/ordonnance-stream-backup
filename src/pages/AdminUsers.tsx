import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2, UserPlus, UserMinus, Shield } from "lucide-react";
import { toast } from "@/hooks/use-toast";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type AppRole = "admin" | "reviewer" | "operator";

interface UserRole {
  id: string;
  user_id: string;
  role: AppRole;
}

interface UserWithRole {
  id: string;
  email: string;
  roles: AppRole[];
}

export default function AdminUsers() {
  const [users, setUsers] = useState<UserWithRole[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [selectedUser, setSelectedUser] = useState<string | null>(null);
  const [selectedRole, setSelectedRole] = useState<AppRole>("reviewer");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogType, setDialogType] = useState<"add" | "remove">("add");

  useEffect(() => {
    loadUsers();
  }, []);

  const loadUsers = async () => {
    try {
      // Get all user roles
      const { data: rolesData, error: rolesError } = await supabase
        .from("user_roles")
        .select("*");

      if (rolesError) throw rolesError;

      // Get all users from audit_logs to find user emails
      const { data: auditData } = await supabase
        .from("audit_logs")
        .select("actor_user_id")
        .not("actor_user_id", "is", null);

      // Get unique user IDs
      const userIds = new Set<string>();
      if (rolesData) {
        rolesData.forEach((role) => userIds.add(role.user_id));
      }
      if (auditData) {
        auditData.forEach((log) => {
          if (log.actor_user_id) userIds.add(log.actor_user_id);
        });
      }

      // Get current user
      const { data: { user } } = await supabase.auth.getUser();
      if (user) userIds.add(user.id);

      // Build users list
      const usersMap = new Map<string, UserWithRole>();
      
      for (const userId of userIds) {
        const userRoles = rolesData?.filter(r => r.user_id === userId).map(r => r.role as AppRole) || [];
        
        // Try to get email from current session if it's the current user
        let email = userId;
        if (user && user.id === userId) {
          email = user.email || userId;
        }

        usersMap.set(userId, {
          id: userId,
          email,
          roles: userRoles,
        });
      }

      setUsers(Array.from(usersMap.values()));
    } catch (error) {
      console.error("Error loading users:", error);
      toast({
        title: "Erreur",
        description: "Impossible de charger la liste des utilisateurs",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const openDialog = (type: "add" | "remove", userId: string) => {
    setDialogType(type);
    setSelectedUser(userId);
    setDialogOpen(true);
  };

  const handleAssignRole = async () => {
    if (!selectedUser) return;

    setActionLoading(true);
    try {
      const { error } = await supabase
        .from("user_roles")
        .insert({
          user_id: selectedUser,
          role: selectedRole,
        });

      if (error) {
        if (error.code === "23505") {
          toast({
            title: "Erreur",
            description: "L'utilisateur possède déjà ce rôle",
            variant: "destructive",
          });
        } else {
          throw error;
        }
      } else {
        toast({
          title: "Succès",
          description: `Rôle ${selectedRole} attribué avec succès`,
        });
        await loadUsers();
        setDialogOpen(false);
      }
    } catch (error) {
      console.error("Error assigning role:", error);
      toast({
        title: "Erreur",
        description: "Impossible d'attribuer le rôle",
        variant: "destructive",
      });
    } finally {
      setActionLoading(false);
    }
  };

  const handleRevokeRole = async (userId: string, role: AppRole) => {
    setActionLoading(true);
    try {
      const { error } = await supabase
        .from("user_roles")
        .delete()
        .eq("user_id", userId)
        .eq("role", role);

      if (error) throw error;

      toast({
        title: "Succès",
        description: `Rôle ${role} révoqué avec succès`,
      });
      await loadUsers();
      setDialogOpen(false);
    } catch (error) {
      console.error("Error revoking role:", error);
      toast({
        title: "Erreur",
        description: "Impossible de révoquer le rôle",
        variant: "destructive",
      });
    } finally {
      setActionLoading(false);
    }
  };

  const getRoleBadgeVariant = (role: AppRole) => {
    switch (role) {
      case "admin":
        return "destructive";
      case "reviewer":
        return "default";
      case "operator":
        return "secondary";
      default:
        return "outline";
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-screen">
        <Loader2 className="h-8 w-8 animate-spin" />
      </div>
    );
  }

  return (
    <div className="container mx-auto p-6">
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Shield className="h-6 w-6" />
            <CardTitle>Gestion des utilisateurs</CardTitle>
          </div>
          <CardDescription>
            Attribuer et révoquer des rôles pour les utilisateurs de l'application
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Utilisateur</TableHead>
                <TableHead>Rôles</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {users.map((user) => (
                <TableRow key={user.id}>
                  <TableCell className="font-mono text-sm">{user.email}</TableCell>
                  <TableCell>
                    <div className="flex gap-2">
                      {user.roles.length > 0 ? (
                        user.roles.map((role) => (
                          <Badge key={role} variant={getRoleBadgeVariant(role)}>
                            {role}
                          </Badge>
                        ))
                      ) : (
                        <span className="text-muted-foreground text-sm">Aucun rôle</span>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => openDialog("add", user.id)}
                      >
                        <UserPlus className="h-4 w-4 mr-1" />
                        Attribuer
                      </Button>
                      {user.roles.length > 0 && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => openDialog("remove", user.id)}
                        >
                          <UserMinus className="h-4 w-4 mr-1" />
                          Révoquer
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
              {users.length === 0 && (
                <TableRow>
                  <TableCell colSpan={3} className="text-center text-muted-foreground">
                    Aucun utilisateur trouvé
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {dialogType === "add" ? "Attribuer un rôle" : "Révoquer un rôle"}
            </DialogTitle>
            <DialogDescription>
              {dialogType === "add"
                ? "Sélectionnez le rôle à attribuer à l'utilisateur"
                : "Sélectionnez le rôle à révoquer"}
            </DialogDescription>
          </DialogHeader>

          {dialogType === "add" ? (
            <div className="space-y-4 py-4">
              <Select value={selectedRole} onValueChange={(v) => setSelectedRole(v as AppRole)}>
                <SelectTrigger>
                  <SelectValue placeholder="Sélectionner un rôle" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="admin">Admin</SelectItem>
                  <SelectItem value="reviewer">Reviewer</SelectItem>
                  <SelectItem value="operator">Operator</SelectItem>
                </SelectContent>
              </Select>
            </div>
          ) : (
            <div className="space-y-4 py-4">
              <Select
                value={selectedRole}
                onValueChange={(v) => setSelectedRole(v as AppRole)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Sélectionner un rôle à révoquer" />
                </SelectTrigger>
                <SelectContent>
                  {users
                    .find((u) => u.id === selectedUser)
                    ?.roles.map((role) => (
                      <SelectItem key={role} value={role}>
                        {role}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>
              Annuler
            </Button>
            <Button
              onClick={() => {
                if (dialogType === "add") {
                  handleAssignRole();
                } else if (selectedUser) {
                  handleRevokeRole(selectedUser, selectedRole);
                }
              }}
              disabled={actionLoading}
            >
              {actionLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {dialogType === "add" ? "Attribuer" : "Révoquer"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
