import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Shield, Lock, AlertTriangle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";

interface HDSStatus {
  environment: string;
  locked: boolean;
  compliant: boolean;
  score?: number;
}

export const HDSProductionStatus = () => {
  const navigate = useNavigate();
  const [status, setStatus] = useState<HDSStatus>({
    environment: 'LOADING',
    locked: false,
    compliant: false,
  });

  useEffect(() => {
    loadStatus();
  }, []);

  const loadStatus = async () => {
    const { data } = await supabase
      .from('system_config')
      .select('config_key, config_value')
      .in('config_key', ['ENVIRONMENT', 'HDS_LOCKED', 'HDS_COMPLIANT_PRODUCTION']);

    if (data) {
      const env = data.find(d => d.config_key === 'ENVIRONMENT')?.config_value || 'UNKNOWN';
      const locked = data.find(d => d.config_key === 'HDS_LOCKED')?.config_value === 'true';
      const compliant = data.find(d => d.config_key === 'HDS_COMPLIANT_PRODUCTION')?.config_value === 'true';

      setStatus({ environment: env, locked, compliant });

      // Load latest score
      const { data: auditData } = await supabase
        .from('hds_audit_manual_runs')
        .select('score')
        .order('executed_at', { ascending: false })
        .limit(1)
        .single();

      if (auditData) {
        setStatus(prev => ({ ...prev, score: auditData.score }));
      }
    }
  };

  const getStatusColor = () => {
    if (status.environment === 'PRODUCTION' && status.compliant) return 'default';
    if (status.environment === 'PREPROD') return 'secondary';
    return 'destructive';
  };

  const getStatusIcon = () => {
    if (status.environment === 'PRODUCTION' && status.locked) return <Lock className="h-3 w-3" />;
    if (status.compliant) return <Shield className="h-3 w-3" />;
    return <AlertTriangle className="h-3 w-3" />;
  };

  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={() => navigate('/hds-production-control')}
      className="gap-2"
    >
      <Badge variant={getStatusColor()} className="gap-1">
        {getStatusIcon()}
        {status.environment}
      </Badge>
      {status.score && (
        <span className={cn(
          "text-xs font-medium",
          status.score >= 90 ? "text-green-600" : "text-orange-600"
        )}>
          {status.score}/100
        </span>
      )}
    </Button>
  );
};
