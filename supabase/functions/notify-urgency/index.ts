import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.80.0";
import { z } from "https://deno.land/x/zod@v3.22.4/mod.ts";
import { logEvent } from "../_shared/secure-logger.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const TIMEOUT_MS = 15000; // 15 secondes

// Schéma de validation Zod
const NotificationSchema = z.object({
  doc_id: z.string().min(1).max(100),
  urgence_niveau: z.enum(["U0", "U1", "U2", "U3"]),
  urgence_reason: z.string().max(500),
  deadline_hours: z.number().int().positive().nullable(),
  nb_tests: z.number().int().min(0).max(1000),
  patient_email: z.string().email().max(255).optional(),
  patient_phone: z.string().max(50).optional()
}).strict();

interface NotificationPayload {
  doc_id: string;
  urgence_niveau: string;
  urgence_reason: string;
  deadline_hours: number | null;
  nb_tests: number;
  patient_email?: string;
  patient_phone?: string;
}

async function sendEmail(
  to: string,
  subject: string,
  html: string
): Promise<boolean> {
  const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");
  const RESEND_FROM = Deno.env.get("RESEND_FROM") || "noreply@resend.dev";

  if (!RESEND_API_KEY) {
    console.error("[notify-urgency] RESEND_API_KEY non configuré");
    return false;
  }

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: RESEND_FROM,
        to: [to],
        subject,
        html,
      }),
    });

    if (!response.ok) {
      const error = await response.text();
      console.error(`[notify-urgency] Erreur Resend:`, error);
      return false;
    }

    console.log(`[notify-urgency] Email envoyé à ${to}`);
    return true;
  } catch (error) {
    console.error(`[notify-urgency] Exception email:`, error);
    return false;
  }
}

async function sendSMS(
  to: string,
  message: string
): Promise<boolean> {
  const TWILIO_ACCOUNT_SID = Deno.env.get("TWILIO_ACCOUNT_SID");
  const TWILIO_AUTH_TOKEN = Deno.env.get("TWILIO_AUTH_TOKEN");
  const TWILIO_FROM = Deno.env.get("TWILIO_WHATSAPP_FROM");

  if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN || !TWILIO_FROM) {
    console.warn("[notify-urgency] Twilio non configuré - SMS ignoré");
    return false;
  }

  try {
    const auth = btoa(`${TWILIO_ACCOUNT_SID}:${TWILIO_AUTH_TOKEN}`);
    
    const response = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${TWILIO_ACCOUNT_SID}/Messages.json`,
      {
        method: "POST",
        headers: {
          "Authorization": `Basic ${auth}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({
          To: to,
          From: TWILIO_FROM,
          Body: message,
        }),
      }
    );

    if (!response.ok) {
      const error = await response.text();
      console.error(`[notify-urgency] Erreur Twilio:`, error);
      return false;
    }

    console.log(`[notify-urgency] SMS envoyé à ${to}`);
    return true;
  } catch (error) {
    console.error(`[notify-urgency] Exception SMS:`, error);
    return false;
  }
}

function generateUrgencyEmailHTML(payload: NotificationPayload): string {
  return `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">
        <style>
          body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
          .container { max-width: 600px; margin: 0 auto; padding: 20px; }
          .header { background: #dc2626; color: white; padding: 20px; border-radius: 8px 8px 0 0; }
          .content { background: #f9fafb; padding: 20px; border: 1px solid #e5e7eb; border-top: none; }
          .alert { background: #fef2f2; border-left: 4px solid #dc2626; padding: 15px; margin: 15px 0; }
          .info { background: white; padding: 15px; margin: 15px 0; border-radius: 6px; }
          .footer { text-align: center; margin-top: 20px; font-size: 12px; color: #6b7280; }
          .button { display: inline-block; background: #dc2626; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; margin: 15px 0; }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header">
            <h1 style="margin:0; font-size: 24px;">🚨 ALERTE URGENCE VITALE</h1>
          </div>
          <div class="content">
            <div class="alert">
              <h2 style="margin-top:0; color: #dc2626;">Urgence U1 détectée</h2>
              <p><strong>Document:</strong> ${payload.doc_id}</p>
              <p><strong>Raison:</strong> ${payload.urgence_reason}</p>
              <p><strong>Délai maximum:</strong> ${payload.deadline_hours}h</p>
              <p><strong>Tests concernés:</strong> ${payload.nb_tests}</p>
            </div>
            
            <div class="info">
              <h3>Action requise immédiatement</h3>
              <p>Une ordonnance avec urgence vitale (U1) a été détectée dans le système. 
              Le patient doit être contacté et pris en charge dans les <strong>${payload.deadline_hours} heures</strong> maximum.</p>
              
              <p>⚠️ <strong>Ce type d'urgence nécessite une action immédiate.</strong></p>
            </div>

            <a href="${Deno.env.get("SUPABASE_URL")}/review/${payload.doc_id}" class="button">
              Voir le dossier complet
            </a>
          </div>
          <div class="footer">
            <p>Notification automatique - Système de gestion des urgences</p>
            <p>Si vous recevez ce message par erreur, veuillez contacter l'administrateur système</p>
          </div>
        </div>
      </body>
    </html>
  `;
}

function generateUrgencySMS(payload: NotificationPayload): string {
  return `🚨 URGENCE VITALE U1 - Doc ${payload.doc_id.substring(0, 8)}: ${payload.urgence_reason}. Action requise sous ${payload.deadline_hours}h maximum. Vérifiez le système immédiatement.`;
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const timeoutPromise = new Promise((_, reject) =>
    setTimeout(() => reject(new Error("Timeout: traitement dépassé 15s")), TIMEOUT_MS)
  );

  const processRequest = async () => {
    try {
      const rawBody = await req.json();
      
      // Validation Zod
      const validationResult = NotificationSchema.safeParse(rawBody);
      if (!validationResult.success) {
        console.error("[notify-urgency] Validation échouée:", validationResult.error.format());
        return new Response(
          JSON.stringify({
            error: "Données invalides",
            details: validationResult.error.format()
          }),
          {
            headers: { ...corsHeaders, "Content-Type": "application/json" },
            status: 400
          }
        );
      }

      const payload = validationResult.data;

    if (!payload.doc_id || !payload.urgence_niveau) {
      throw new Error("doc_id et urgence_niveau requis");
    }

    const dryRun = (Deno.env.get("NOTIF_DRY_RUN") || "false").toLowerCase() === "true";
    const freeMode = (Deno.env.get("FREE_MODE") || "false").toLowerCase() === "true";

    console.log(`[notify-urgency] Notification pour ${payload.doc_id} - ${payload.urgence_niveau} | DRY_RUN=${dryRun} | FREE_MODE=${freeMode}`);

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    // Mode DRY-RUN ou FREE_MODE: skip envoi réel
    if (dryRun || freeMode) {
      const emailSubject = `🚨 URGENCE VITALE U1 - ${payload.doc_id}`;
      const emailHTML = generateUrgencyEmailHTML(payload);
      const smsText = generateUrgencySMS(payload);

      await supabase.from("notifications_log").insert({
        doc_id: payload.doc_id,
        canal: "DRY_RUN",
        statut: "SKIPPED",
        payload_envoye: {
          email_length: emailHTML.length,
          sms_length: smsText.length,
          subject: emailSubject,
          mode: dryRun ? "DRY_RUN" : "FREE_MODE"
        },
      });

      console.log(`[notify-urgency] Mode ${dryRun ? 'DRY_RUN' : 'FREE_MODE'} - notification simulée`);
      
      return new Response(
        JSON.stringify({
          success: true,
          mode: dryRun ? "DRY_RUN" : "FREE_MODE",
          message: "Notification simulée (no paid calls)",
          payload_hash: emailHTML.length + smsText.length
        }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 200 }
      );
    }

    // Si pas U1, on ne notifie pas
    if (payload.urgence_niveau !== "U1") {
      console.log(`[notify-urgency] Niveau ${payload.urgence_niveau} - pas de notification`);
      return new Response(
        JSON.stringify({ message: "Notification ignorée - pas U1", niveau: payload.urgence_niveau }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 200 }
      );
    }

    // Récupérer les destinataires configurés
    const { data: configData } = await supabase
      .from("system_config")
      .select("config_value")
      .eq("config_key", "URGENCY_NOTIFICATION_EMAILS")
      .maybeSingle();

    const { data: configPhones } = await supabase
      .from("system_config")
      .select("config_value")
      .eq("config_key", "URGENCY_NOTIFICATION_PHONES")
      .maybeSingle();

    const emails = configData?.config_value ? configData.config_value.split(",").map((e: string) => e.trim()) : [];
    const phones = configPhones?.config_value ? configPhones.config_value.split(",").map((p: string) => p.trim()) : [];

    if (emails.length === 0 && phones.length === 0) {
      console.warn("[notify-urgency] Aucun destinataire configuré");
      return new Response(
        JSON.stringify({ message: "Aucun destinataire configuré" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 200 }
      );
    }

    // Générer les contenus
    const emailSubject = `🚨 URGENCE VITALE U1 - ${payload.doc_id}`;
    const emailHTML = generateUrgencyEmailHTML(payload);
    const smsText = generateUrgencySMS(payload);

    const results = {
      emails_sent: 0,
      emails_failed: 0,
      sms_sent: 0,
      sms_failed: 0,
    };

    // Envoyer les emails
    for (const email of emails) {
      const success = await sendEmail(email, emailSubject, emailHTML);
      
      if (success) {
        results.emails_sent++;
        await supabase.from("notifications_log").insert({
          doc_id: payload.doc_id,
          canal: "EMAIL",
          statut: "SENT",
          payload_envoye: { to: email, subject: emailSubject },
        });
      } else {
        results.emails_failed++;
        await supabase.from("notifications_log").insert({
          doc_id: payload.doc_id,
          canal: "EMAIL",
          statut: "FAILED",
          error_message: "Erreur lors de l'envoi",
          payload_envoye: { to: email, subject: emailSubject },
        });
      }
    }

    // Envoyer les SMS
    for (const phone of phones) {
      const success = await sendSMS(phone, smsText);
      
      if (success) {
        results.sms_sent++;
        await supabase.from("notifications_log").insert({
          doc_id: payload.doc_id,
          canal: "SMS",
          statut: "SENT",
          payload_envoye: { to: phone, message: smsText.substring(0, 100) },
        });
      } else {
        results.sms_failed++;
        await supabase.from("notifications_log").insert({
          doc_id: payload.doc_id,
          canal: "SMS",
          statut: "FAILED",
          error_message: "Erreur lors de l'envoi",
          payload_envoye: { to: phone, message: smsText.substring(0, 100) },
        });
      }
    }

    // Log sécurisé
    await logEvent(supabase, payload.doc_id, "notification_urgency", "SUCCESS", {
      urgence_niveau: payload.urgence_niveau,
      results,
    }, { pii: false, hashPII: false });

    console.log(`[notify-urgency] Notifications envoyées:`, results);

    return new Response(
      JSON.stringify({
        success: true,
        results,
        message: `${results.emails_sent} emails et ${results.sms_sent} SMS envoyés`,
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 200 }
    );

    } catch (error) {
      console.error("[notify-urgency] Erreur:", error);
      
      return new Response(
        JSON.stringify({
          error: error instanceof Error ? error.message : "Erreur inconnue",
        }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 500 }
      );
    }
  };

  try {
    return await Promise.race([processRequest(), timeoutPromise]) as Response;
  } catch (error) {
    if (error instanceof Error && error.message.includes("Timeout")) {
      return new Response(
        JSON.stringify({ error: error.message }),
        { status: 408, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }
    throw error;
  }
});
