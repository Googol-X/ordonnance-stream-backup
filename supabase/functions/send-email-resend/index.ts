import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.80.0";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// Hash function for email anonymization
async function hashEmail(email: string): Promise<string> {
  const msgBuffer = new TextEncoder().encode(email);
  const hashBuffer = await crypto.subtle.digest('SHA-256', msgBuffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { to, subject, text, html, doc_id, patient_id } = await req.json();

    if (!to || !subject || (!text && !html)) {
      return new Response(
        JSON.stringify({ error: 'Missing required fields: to, subject, and (text or html)' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');
    const RESEND_FROM = Deno.env.get('RESEND_FROM');
    const RESEND_BASE = Deno.env.get('RESEND_BASE') || 'https://api.resend.com';

    if (!RESEND_API_KEY || !RESEND_FROM) {
      console.error('Missing RESEND_API_KEY or RESEND_FROM environment variables');
      return new Response(
        JSON.stringify({ error: 'Email service not configured' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Send email via Resend API
    const emailPayload = {
      from: RESEND_FROM,
      to: [to],
      subject,
      text,
      html,
    };

    console.log('Sending email via Resend API...');
    const resendResponse = await fetch(`${RESEND_BASE}/emails`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(emailPayload),
    });

    const resendData = await resendResponse.json();

    if (!resendResponse.ok) {
      console.error('Resend API error:', resendData);
      
      // Log failed notification
      const supabase = createClient(
        Deno.env.get('SUPABASE_URL') ?? '',
        Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
      );

      const toHash = await hashEmail(to);
      await supabase.from('notifications_log').insert({
        doc_id,
        patient_id,
        canal: 'EMAIL',
        statut: 'FAILED',
        payload_envoye: {
          to_hash: toHash,
          subject_len: subject.length,
          provider: 'resend'
        },
        error_message: JSON.stringify(resendData),
      });

      return new Response(
        JSON.stringify({ error: 'Failed to send email', details: resendData }),
        { status: resendResponse.status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    console.log('Email sent successfully:', resendData);

    // Log successful notification
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    const toHash = await hashEmail(to);
    const logResult = await supabase.from('notifications_log').insert({
      notification_id: resendData.id,
      doc_id,
      patient_id,
      canal: 'EMAIL',
      statut: 'SENT',
      payload_envoye: {
        to_hash: toHash,
        subject_len: subject.length,
        provider: 'resend',
        provider_status: resendResponse.status
      },
    });

    if (logResult.error) {
      console.error('Error logging notification:', logResult.error);
    }

    return new Response(
      JSON.stringify({ 
        success: true,
        id: resendData.id,
        created_at: resendData.created_at || new Date().toISOString(),
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (error) {
    console.error('Error in send-email-resend function:', error);
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : 'Unknown error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
