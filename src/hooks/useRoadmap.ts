import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";

export function useRoadmap() {
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState<any[]>([]);
  const [error, setError] = useState<string | null>(null);

  const loadItems = async (phaseFilter?: string) => {
    try {
      setLoading(true);
      setError(null);

      let query = supabase
        .from('roadmap_items')
        .select('*')
        .order('phase_number', { ascending: true })
        .order('estimated_date', { ascending: true });

      if (phaseFilter && phaseFilter !== 'ALL') {
        query = query.eq('phase', phaseFilter);
      }

      const { data, error } = await query;

      if (error) throw error;
      setItems(data || []);
    } catch (err: any) {
      setError(err.message);
      console.error("Error loading roadmap items:", err);
    } finally {
      setLoading(false);
    }
  };

  const updateItemStatus = async (itemId: string, status: string) => {
    try {
      const { error } = await supabase
        .from('roadmap_items')
        .update({ 
          status, 
          updated_at_utc: new Date().toISOString(),
          progress_pct: status === 'DONE' ? 100 : status === 'TESTING' ? 80 : status === 'IN_PROGRESS' ? 40 : 0
        })
        .eq('item_id', itemId);

      if (error) throw error;
      await loadItems();
    } catch (err: any) {
      console.error("Error updating item status:", err);
      throw err;
    }
  };

  const updateItem = async (itemId: string, updates: any) => {
    try {
      const { error } = await supabase
        .from('roadmap_items')
        .update({ 
          ...updates,
          updated_at_utc: new Date().toISOString()
        })
        .eq('item_id', itemId);

      if (error) throw error;
      await loadItems();
    } catch (err: any) {
      console.error("Error updating item:", err);
      throw err;
    }
  };

  useEffect(() => {
    loadItems();
  }, []);

  return {
    loading,
    error,
    items,
    loadItems,
    updateItemStatus,
    updateItem,
  };
}
