import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// Fonction pour normaliser les numéros français au format E.164
function normalizePhoneNumber(phone: string): string {
  if (!phone) return '';
  
  // Supprimer les espaces et caractères spéciaux
  let cleaned = phone.replace(/[\s\-\(\)\.]/g, '');
  
  // Si le numéro commence par 0 (format français)
  if (cleaned.startsWith('0')) {
    // Remplacer le 0 par +33
    return '+33' + cleaned.substring(1);
  }
  
  // Si le numéro commence déjà par +, on le garde tel quel
  if (cleaned.startsWith('+')) {
    return cleaned;
  }
  
  // Sinon, on suppose que c'est un numéro français sans le 0
  return '+33' + cleaned;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { doc_id } = await req.json();

    if (!doc_id) {
      throw new Error('Missing doc_id');
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    // Récupérer les coordonnées du patient
    const { data: patient, error: patientError } = await supabase
      .from('patients')
      .select('email, telephone, consentement_notification, canal_prefere')
      .eq('doc_id', doc_id)
      .maybeSingle();

    if (patientError) {
      console.error('[notify-patient] Error fetching patient:', patientError);
      throw patientError;
    }

    if (!patient) {
      console.error(`[notify-patient] No patient found for doc_id: ${doc_id}`);
      throw new Error('Patient not found');
    }

    if (!patient.consentement_notification) {
      console.log(`[notify-patient] Patient has not consented for ${doc_id}`);
      return new Response(
        JSON.stringify({ success: false, message: 'No consent' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Récupérer le message patient généré
    const { data: dossier, error: dossierError } = await supabase
      .from('dossiers_patient')
      .select('dossier_json')
      .eq('doc_id', doc_id)
      .maybeSingle();

    if (dossierError || !dossier) {
      console.error('[notify-patient] Error fetching dossier:', dossierError);
      throw new Error('Dossier not found');
    }

    const messageText = dossier.dossier_json?.message_text || '';
    const urgence = dossier.dossier_json?.urgence?.niveau || 'U0';
    const consignes = dossier.dossier_json?.consignes || [];

    // Générer le lien sécurisé vers le dossier
    const dossierUrl = `${Deno.env.get('SUPABASE_URL')?.replace('supabase.co', 'supabase.app')}/patient/dossier/${doc_id}`;

    const urgenceEmoji = urgence === 'U1' ? '🔴 URGENT' : urgence === 'U2' ? '🟠 IMPORTANT' : '🟢';
    const urgenceLabel = urgence === 'U1' ? 'URGENCE VITALE - Action immédiate requise' : 
                         urgence === 'U2' ? 'URGENCE IMPORTANTE - 24h maximum' : 
                         'Résultats disponibles';

    // Envoyer l'email
    if (patient.email) {
      try {
        const resendApiKey = Deno.env.get('RESEND_API_KEY');
        if (!resendApiKey) {
          throw new Error('RESEND_API_KEY not configured');
        }
        const resendFrom = Deno.env.get('RESEND_FROM');
        console.log(`[notify-patient] 📧 RESEND_FROM loaded: ${resendFrom ? '✅ YES' : '❌ NO'}`);
        console.log(`[notify-patient] 📧 RESEND_API_KEY loaded: ✅ YES`);
        
        const consignesHtml = consignes.length > 0 
          ? `<h2>Consignes à respecter :</h2>
             <ul style="list-style: disc; padding-left: 20px;">
               ${consignes.map((c: any) => {
                 if (typeof c === 'string') {
                   return `<li>${c}</li>`;
                 } else if (c.consignes && Array.isArray(c.consignes)) {
                   return c.consignes.map((txt: string) => `<li>${txt}</li>`).join('');
                 }
                 return '';
               }).join('')}
             </ul>`
          : '<p>Aucune consigne particulière.</p>';

        const emailHtml = `
          <!DOCTYPE html>
          <html>
            <head>
              <meta charset="utf-8">
              <style>
                body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
                .container { max-width: 600px; margin: 0 auto; padding: 20px; }
                .header { background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; padding: 30px; border-radius: 10px 10px 0 0; text-align: center; }
                .urgence { background: ${urgence === 'U1' ? '#ef4444' : urgence === 'U2' ? '#f97316' : '#10b981'}; color: white; padding: 15px; border-radius: 8px; margin: 20px 0; text-align: center; font-weight: bold; font-size: 18px; }
                .content { background: #f9fafb; padding: 30px; border-radius: 0 0 10px 10px; }
                .button { display: inline-block; background: #667eea; color: white; padding: 12px 30px; text-decoration: none; border-radius: 8px; font-weight: bold; margin: 20px 0; }
                .footer { text-align: center; margin-top: 30px; color: #6b7280; font-size: 12px; }
              </style>
            </head>
            <body>
              <div class="container">
                <div class="header">
                  <h1>🏥 Résultats d'Analyses Prêts</h1>
                </div>
                <div class="content">
                  <div class="urgence">${urgenceEmoji} ${urgenceLabel}</div>
                  
                  ${consignesHtml}
                  
                  <div style="background: white; padding: 20px; border-radius: 8px; margin: 20px 0;">
                    <h3>Message complet :</h3>
                    <p style="white-space: pre-line;">${messageText}</p>
                  </div>
                  
                  <div style="text-align: center;">
                    <a href="${dossierUrl}" class="button">📋 Voir mon dossier complet</a>
                  </div>
                  
                  <div class="footer">
                    <p>⚕️ Ce message contient des informations médicales confidentielles</p>
                    <p>Document: ${doc_id}</p>
                  </div>
                </div>
              </div>
            </body>
          </html>
        `;

        const resendResponse = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${resendApiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: (() => {
              const from = Deno.env.get('RESEND_FROM');
              if (!from) {
                throw new Error('RESEND_FROM not configured - email cannot be sent');
              }
              return from;
            })(),
            to: [patient.email],
            subject: `${urgenceEmoji} Vos résultats d'analyses sont prêts`,
            html: emailHtml,
          }),
        });

        if (!resendResponse.ok) {
          const errorText = await resendResponse.text();
          throw new Error(`Resend API error: ${errorText}`);
        }

        console.log(`[notify-patient] Email sent to ${patient.email}`);

        await supabase.from('notifications_log').insert({
          doc_id,
          canal: 'email',
          statut: 'SUCCESS',
          payload_envoye: { to: patient.email, urgence },
        });
      } catch (emailError) {
        console.error('[notify-patient] Email error:', emailError);
        await supabase.from('notifications_log').insert({
          doc_id,
          canal: 'email',
          statut: 'FAILED',
          error_message: emailError instanceof Error ? emailError.message : String(emailError),
        });
      }
    }

    // Envoyer le SMS
    if (patient.telephone) {
      try {
        const twilioSid = Deno.env.get('TWILIO_ACCOUNT_SID');
        const twilioToken = Deno.env.get('TWILIO_AUTH_TOKEN');
        const twilioFrom = Deno.env.get('TWILIO_WHATSAPP_FROM');

        console.log(`[notify-patient] 📱 TWILIO_ACCOUNT_SID loaded: ${twilioSid ? '✅ YES' : '❌ NO'}`);
        console.log(`[notify-patient] 📱 TWILIO_AUTH_TOKEN loaded: ${twilioToken ? '✅ YES' : '❌ NO'}`);
        console.log(`[notify-patient] 📱 TWILIO_WHATSAPP_FROM loaded: ${twilioFrom ? '✅ YES (' + twilioFrom + ')' : '❌ NO'}`);

        if (!twilioSid || !twilioToken) {
          throw new Error('Twilio credentials not configured');
        }
        if (!twilioFrom) {
          throw new Error('TWILIO_WHATSAPP_FROM not configured');
        }

        const smsBody = `${urgenceEmoji} Vos analyses sont prêtes (${urgenceLabel})\n\n` +
                       `${consignes.length > 0 ? `Consignes: ${consignes.slice(0, 2).map((c: any) => typeof c === 'string' ? c : c.consignes?.[0] || '').join(', ')}...\n\n` : ''}` +
                       `Voir détails: ${dossierUrl}`;

        // Normaliser le numéro de téléphone au format E.164
        const normalizedPhone = normalizePhoneNumber(patient.telephone);
        console.log(`[notify-patient] 📱 Phone normalization: ${patient.telephone} → ${normalizedPhone}`);

        const twilioUrl = `https://api.twilio.com/2010-04-01/Accounts/${twilioSid}/Messages.json`;
        const authHeader = `Basic ${btoa(`${twilioSid}:${twilioToken}`)}`;

        const response = await fetch(twilioUrl, {
          method: 'POST',
          headers: {
            'Authorization': authHeader,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: new URLSearchParams({
            From: twilioFrom,
            To: normalizedPhone,
            Body: smsBody,
          }).toString(),
        });

        if (!response.ok) {
          const errorText = await response.text();
          throw new Error(`Twilio API error: ${errorText}`);
        }

        console.log(`[notify-patient] SMS sent to ${normalizedPhone} (original: ${patient.telephone})`);

        await supabase.from('notifications_log').insert({
          doc_id,
          canal: 'sms',
          statut: 'SUCCESS',
          payload_envoye: { to: normalizedPhone, original: patient.telephone, urgence },
        });
      } catch (smsError) {
        console.error('[notify-patient] SMS error:', smsError);
        await supabase.from('notifications_log').insert({
          doc_id,
          canal: 'sms',
          statut: 'FAILED',
          error_message: smsError instanceof Error ? smsError.message : String(smsError),
        });
      }
    }

    return new Response(
      JSON.stringify({ success: true, message: 'Notifications sent' }),
      { 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200 
      }
    );
  } catch (error: any) {
    console.error('[notify-patient] Error:', error);
    return new Response(
      JSON.stringify({ error: error.message }),
      { 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 500 
      }
    );
  }
});
