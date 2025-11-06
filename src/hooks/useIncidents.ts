import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";

export function useIncidents() {
  const [loading, setLoading] = useState(false);
  const [incidents, setIncidents] = useState<any[]>([]);
  const [error, setError] = useState<string | null>(null);

  const loadIncidents = async (filterStatus?: string, filterSeverity?: string) => {
    try {
      setLoading(true);
      setError(null);

      let query = supabase
        .from('incidents')
        .select('*')
        .order('detected_at_utc', { ascending: false });

      if (filterStatus && filterStatus !== 'ALL') {
        query = query.eq('status', filterStatus);
      }

      if (filterSeverity && filterSeverity !== 'ALL') {
        query = query.eq('severity', filterSeverity);
      }

      const { data, error } = await query;

      if (error) throw error;
      setIncidents(data || []);
    } catch (err: any) {
      setError(err.message);
      console.error("Error loading incidents:", err);
    } finally {
      setLoading(false);
    }
  };

  const detectIncidents = async () => {
    try {
      setLoading(true);
      setError(null);

      const { data, error } = await supabase.functions.invoke('incident-detector');

      if (error) throw error;

      await loadIncidents();
      return data;
    } catch (err: any) {
      setError(err.message);
      throw err;
    } finally {
      setLoading(false);
    }
  };

  const resolveIncident = async (
    incidentId: string, 
    action: string, 
    resolutionNotes?: string,
    resolvedBy?: string
  ) => {
    try {
      setLoading(true);
      setError(null);

      const { data, error } = await supabase.functions.invoke('incident-resolver', {
        body: { 
          incident_id: incidentId, 
          action, 
          resolution_notes: resolutionNotes,
          resolved_by: resolvedBy 
        }
      });

      if (error) throw error;

      await loadIncidents();
      return data;
    } catch (err: any) {
      setError(err.message);
      throw err;
    } finally {
      setLoading(false);
    }
  };

  const updateIncidentStatus = async (incidentId: string, status: string) => {
    try {
      const { error } = await supabase
        .from('incidents')
        .update({ status, updated_at_utc: new Date().toISOString() })
        .eq('incident_id', incidentId);

      if (error) throw error;
      await loadIncidents();
    } catch (err: any) {
      console.error("Error updating incident status:", err);
      throw err;
    }
  };

  useEffect(() => {
    loadIncidents();
  }, []);

  return {
    loading,
    error,
    incidents,
    loadIncidents,
    detectIncidents,
    resolveIncident,
    updateIncidentStatus,
  };
}
