import { useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Loader2 } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { AlertTriangle } from "lucide-react";

/**
 * ProtectedRoute - Composant de protection des routes avec hiérarchie de permissions
 * 
 * Hiérarchie des rôles :
 * - admin : Accès COMPLET à toutes les pages (admin, reviewer, operator, patient)
 * - reviewer : Accès uniquement aux pages reviewer
 * - operator : Accès uniquement aux pages operator
 * - patient : Accès uniquement aux pages patient
 * 
 * Sécurité :
 * - Les patients ne peuvent PAS accéder aux pages admin/reviewer/operator
 * - Les admins peuvent tester le parcours patient sans créer de compte séparé
 * - Chaque rôle est vérifié via la table user_roles avec RLS activé
 */

type AppRole = "admin" | "reviewer" | "operator" | "patient";

interface ProtectedRouteProps {
  children: React.ReactNode;
  requiredRole?: AppRole;
}

export default function ProtectedRoute({ children, requiredRole }: ProtectedRouteProps) {
  const [loading, setLoading] = useState(true);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [hasRequiredRole, setHasRequiredRole] = useState(false);

  // Fonction de vérification avec hiérarchie de permissions
  const checkPermissions = async (userId: string, requiredRole?: AppRole): Promise<boolean> => {
    // 1. Récupérer TOUS les rôles de l'utilisateur
    const { data: roles } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", userId);

    if (!roles || roles.length === 0) {
      return false;
    }

    const userRoles = roles.map(r => r.role);

    // 2. Si pas de rôle spécifique requis, autoriser
    if (!requiredRole) {
      return true;
    }

    // 3. 🔑 HIÉRARCHIE : Les admins ont accès à TOUT
    if (userRoles.includes('admin')) {
      console.log('[ProtectedRoute] Admin access granted to:', requiredRole);
      return true;
    }

    // 4. Sinon, vérifier le rôle spécifique requis
    return userRoles.includes(requiredRole);
  };

  useEffect(() => {
    const checkAuth = async () => {
      const { data: { user } } = await supabase.auth.getUser();

      if (!user) {
        setIsAuthenticated(false);
        setLoading(false);
        return;
      }

      setIsAuthenticated(true);

      // Utiliser la nouvelle fonction avec hiérarchie
      const hasPermission = await checkPermissions(user.id, requiredRole);
      setHasRequiredRole(hasPermission);

      setLoading(false);
    };

    checkAuth();
  }, [requiredRole]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-screen">
        <Loader2 className="h-8 w-8 animate-spin" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (requiredRole && !hasRequiredRole) {
    return (
      <div className="container mx-auto p-6">
        <Alert variant="destructive">
          <AlertTriangle className="h-4 w-4" />
          <AlertDescription>
            Accès refusé : vous n'avez pas les permissions nécessaires pour accéder à cette page.
            Rôle requis : {requiredRole}
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  return <>{children}</>;
}
