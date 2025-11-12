import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Loader2 } from "lucide-react";

export default function RoleBasedRedirect() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    checkRoleAndRedirect();
  }, []);

  const checkRoleAndRedirect = async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      
      if (!user) {
        navigate("/login");
        return;
      }

      const { data: roleData } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", user.id)
        .maybeSingle();

      // SECURITY: Block users without assigned role
      if (!roleData || !roleData.role) {
        navigate("/unauthorized");
        return;
      }

      // Route based on role
      if (roleData.role === "patient") {
        navigate("/patient-dashboard");
      } else if (roleData.role === "admin" || roleData.role === "reviewer" || roleData.role === "operator") {
        navigate("/dashboard");
      } else {
        navigate("/unauthorized");
      }
    } catch (error) {
      console.error("Error checking role:", error);
      navigate("/unauthorized");
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-screen">
        <Loader2 className="h-8 w-8 animate-spin" />
      </div>
    );
  }

  return null;
}
