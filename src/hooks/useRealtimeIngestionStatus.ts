import { useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/hooks/use-toast";

interface RealtimeIngestion {
  doc_id: string;
  current_step: string;
  step_status: string;
  pipeline_status: string;
  error_message?: string;
  updated_at_utc: string;
}

const STEP_LABELS: Record<string, string> = {
  'ocr_pending': '📄 OCR en attente',
  'ocr_running': '🔍 OCR en cours',
  'ocr_complete': '✅ OCR terminé',
  'parse_pending': '📋 Parsing en attente',
  'parse_running': '⚙️ Parsing en cours',
  'parse_complete': '✅ Parsing terminé',
  'rules_pending': '📝 Règles en attente',
  'rules_running': '🔄 Application des règles',
  'rules_complete': '✅ Règles appliquées',
  'message_pending': '💬 Message en attente',
  'message_running': '✍️ Génération du message',
  'message_complete': '✅ Message généré',
  'complete': '🎉 Traitement terminé',
  'failed': '❌ Échec',
};

export const useRealtimeIngestionStatus = (docId?: string) => {
  useEffect(() => {
    if (!docId) return;

    console.log('[Realtime] Setting up listener for doc:', docId);

    const channel = supabase
      .channel(`ingestion-${docId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'realtime_ingestions',
          filter: `doc_id=eq.${docId}`,
        },
        (payload) => {
          console.log('[Realtime] Update received:', payload);
          const ingestion = payload.new as RealtimeIngestion;

          const stepLabel = STEP_LABELS[ingestion.current_step] || ingestion.current_step;

          // Show notification based on step status
          if (ingestion.step_status === 'SUCCESS') {
            // Only show success toasts for major milestones
            if (['ocr_complete', 'parse_complete', 'rules_complete', 'complete'].includes(ingestion.current_step)) {
              toast({
                title: "✅ Étape terminée",
                description: stepLabel,
                duration: 3000,
              });
            }
          } else if (ingestion.step_status === 'FAILED') {
            toast({
              title: "❌ Erreur",
              description: `${stepLabel}: ${ingestion.error_message || 'Erreur inconnue'}`,
              variant: "destructive",
              duration: 5000,
            });
          } else if (ingestion.step_status === 'RUNNING') {
            // Show running status for major steps
            if (['ocr_running', 'parse_running', 'rules_running', 'message_running'].includes(ingestion.current_step)) {
              toast({
                title: "🔄 En cours",
                description: stepLabel,
                duration: 2000,
              });
            }
          }

          // Special notification for completed pipeline
          if (ingestion.pipeline_status === 'SUCCESS' && ingestion.current_step === 'complete') {
            toast({
              title: "🎉 Traitement terminé !",
              description: "Votre ordonnance a été analysée avec succès",
              duration: 5000,
            });
          }
        }
      )
      .subscribe((status) => {
        console.log('[Realtime] Subscription status:', status);
      });

    return () => {
      console.log('[Realtime] Cleaning up listener for doc:', docId);
      supabase.removeChannel(channel);
    };
  }, [docId]);
};
