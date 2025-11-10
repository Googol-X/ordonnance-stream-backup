import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.80.0";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface SecurityThreshold {
  name: string;
  query: string;
  threshold: number;
  windowMinutes: number;
  severity: 'critical' | 'high' | 'medium';
}

const SECURITY_THRESHOLDS: SecurityThreshold[] = [
  {
    name: 'Failed Authentication Attempts',
    query: "action ILIKE '%auth%' AND (action ILIKE '%failed%' OR action ILIKE '%unauthorized%' OR status_code IN (401, 403))",
    threshold: 50,
    windowMinutes: 60,
    severity: 'critical'
  },
  {
    name: 'AUDIT_ERROR_SPIKE',
    query: "success = false",
    threshold: 10,
    windowMinutes: 5,
    severity: 'critical'
  },
  {
    name: 'ACCESS_DENIED_BURST',
    query: "event ILIKE '%unauthorized%' OR event ILIKE '%forbidden%' OR event ILIKE '%access_denied%' OR action ILIKE '%denied%'",
    threshold: 5,
    windowMinutes: 1,
    severity: 'critical'
  },
  {
    name: 'Rate Limited Requests',
    query: "status_code = 429",
    threshold: 100,
    windowMinutes: 60,
    severity: 'high'
  },
  {
    name: 'Blocked IPs',
    query: "action = 'IP_BLOCKED'",
    threshold: 20,
    windowMinutes: 60,
    severity: 'high'
  },
  {
    name: 'Abnormal Execution Times',
    query: "duration_ms > 5000",
    threshold: 30,
    windowMinutes: 60,
    severity: 'medium'
  },
  {
    name: 'Unsanitized Audit Logs',
    query: "details_json->>'_sanitized' IS NULL OR (details_json->>'_sanitized')::boolean = false",
    threshold: 5,
    windowMinutes: 30,
    severity: 'critical'
  }
];

async function checkThreshold(
  supabase: any,
  threshold: SecurityThreshold
): Promise<{ exceeded: boolean; count: number; details: any[] }> {
  const windowStart = new Date(Date.now() - threshold.windowMinutes * 60 * 1000);
  
  const { data, error } = await supabase
    .from('audit_logs')
    .select('*')
    .gte('created_at_utc', windowStart.toISOString())
    .or(threshold.query);

  if (error) {
    console.error(`Error checking threshold for ${threshold.name}:`, error);
    return { exceeded: false, count: 0, details: [] };
  }

  const count = data?.length || 0;
  const exceeded = count >= threshold.threshold;

  return { exceeded, count, details: data || [] };
}

async function sendEmailAlert(
  supabase: any,
  threshold: SecurityThreshold,
  count: number,
  details: any[]
): Promise<void> {
  const recipients = await getAlertRecipients(supabase, 'email');
  if (recipients.length === 0) {
    console.log('No email recipients configured for security alerts');
    return;
  }

  const topIPs = [...new Set(details.map(d => d.ip_address).filter(Boolean))].slice(0, 10);
  
  const subject = `🚨 SECURITY ALERT: ${threshold.name} [${threshold.severity.toUpperCase()}]`;
  const html = `
    <h1 style="color: #dc2626;">Security Alert - ${threshold.name}</h1>
    <p><strong>Severity:</strong> ${threshold.severity.toUpperCase()}</p>
    <p><strong>Threshold:</strong> ${threshold.threshold} events in ${threshold.windowMinutes} minutes</p>
    <p><strong>Current Count:</strong> ${count} events</p>
    <p><strong>Time Window:</strong> Last ${threshold.windowMinutes} minutes</p>
    
    <h2>Top IP Addresses:</h2>
    <ul>
      ${topIPs.map(ip => `<li>${ip}</li>`).join('')}
    </ul>
    
    <p>Please investigate this security incident immediately.</p>
    <p><small>Automated alert from Security Monitoring System</small></p>
  `;

  const text = `
SECURITY ALERT: ${threshold.name}
Severity: ${threshold.severity.toUpperCase()}
Threshold: ${threshold.threshold} events in ${threshold.windowMinutes} minutes
Current Count: ${count} events
Time Window: Last ${threshold.windowMinutes} minutes

Top IP Addresses:
${topIPs.map(ip => `- ${ip}`).join('\n')}

Please investigate this security incident immediately.
  `;

  for (const email of recipients) {
    try {
      const { error } = await supabase.functions.invoke('send-email-resend', {
        body: {
          to: email,
          subject,
          text,
          html
        }
      });

      if (error) {
        console.error(`Failed to send email to ${email}:`, error);
      } else {
        console.log(`Security alert email sent to ${email}`);
      }
    } catch (err) {
      console.error(`Error sending email to ${email}:`, err);
    }
  }
}

async function sendSMSAlert(
  threshold: SecurityThreshold,
  count: number
): Promise<void> {
  const TWILIO_ACCOUNT_SID = Deno.env.get('TWILIO_ACCOUNT_SID');
  const TWILIO_AUTH_TOKEN = Deno.env.get('TWILIO_AUTH_TOKEN');
  const TWILIO_PHONE_FROM = Deno.env.get('TWILIO_WHATSAPP_FROM')?.replace('whatsapp:', '') || Deno.env.get('TWILIO_PHONE_FROM');

  if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN || !TWILIO_PHONE_FROM) {
    console.log('Twilio not configured, skipping SMS alerts');
    return;
  }

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  );

  const recipients = await getAlertRecipients(supabase, 'sms');
  if (recipients.length === 0) {
    console.log('No SMS recipients configured for security alerts');
    return;
  }

  const message = `🚨 SECURITY ALERT [${threshold.severity.toUpperCase()}]: ${threshold.name} - ${count} events in ${threshold.windowMinutes}min (threshold: ${threshold.threshold}). Investigate immediately.`;

  const auth = btoa(`${TWILIO_ACCOUNT_SID}:${TWILIO_AUTH_TOKEN}`);

  for (const phone of recipients) {
    try {
      const response = await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${TWILIO_ACCOUNT_SID}/Messages.json`,
        {
          method: 'POST',
          headers: {
            'Authorization': `Basic ${auth}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: new URLSearchParams({
            From: TWILIO_PHONE_FROM,
            To: phone,
            Body: message,
          }),
        }
      );

      if (!response.ok) {
        const error = await response.text();
        console.error(`Failed to send SMS to ${phone}:`, error);
      } else {
        console.log(`Security alert SMS sent to ${phone}`);
      }
    } catch (err) {
      console.error(`Error sending SMS to ${phone}:`, err);
    }
  }
}

async function getAlertRecipients(supabase: any, type: 'email' | 'sms'): Promise<string[]> {
  const configKey = type === 'email' ? 'security_alert_emails' : 'security_alert_phones';
  
  const { data, error } = await supabase
    .from('system_config')
    .select('config_value')
    .eq('config_key', configKey)
    .maybeSingle();

  if (error || !data) {
    console.log(`No ${type} recipients configured:`, error);
    return [];
  }

  try {
    const recipients = JSON.parse(data.config_value);
    return Array.isArray(recipients) ? recipients : [];
  } catch (err) {
    console.error(`Error parsing ${type} recipients:`, err);
    return [];
  }
}

async function logAlert(
  supabase: any,
  threshold: SecurityThreshold,
  count: number
): Promise<void> {
  const { error } = await supabase
    .from('system_alerts')
    .insert({
      alert_type: 'SECURITY_THRESHOLD',
      severity: threshold.severity,
      message: `${threshold.name}: ${count} events in ${threshold.windowMinutes} minutes (threshold: ${threshold.threshold})`,
      details: {
        threshold_name: threshold.name,
        count,
        threshold: threshold.threshold,
        window_minutes: threshold.windowMinutes,
        query: threshold.query
      },
      status: 'ACTIVE'
    });

  if (error) {
    console.error('Error logging alert:', error);
  }
}

async function checkRecentAlert(
  supabase: any,
  threshold: SecurityThreshold
): Promise<boolean> {
  // Check if we've sent an alert for this threshold in the last 30 minutes to avoid spam
  const recentAlertWindow = new Date(Date.now() - 30 * 60 * 1000);
  
  const { data, error } = await supabase
    .from('system_alerts')
    .select('id')
    .eq('alert_type', 'SECURITY_THRESHOLD')
    .gte('created_at_utc', recentAlertWindow.toISOString())
    .contains('details', { threshold_name: threshold.name })
    .maybeSingle();

  if (error) {
    console.error('Error checking recent alerts:', error);
    return false;
  }

  return data !== null;
}

async function checkCronJobFailures(supabase: any): Promise<{
  exceeded: boolean;
  count: number;
  details: any[];
}> {
  // Check for cron job failures in the last hour
  const windowStart = new Date(Date.now() - 60 * 60 * 1000);
  
  const { data, error } = await supabase
    .from('cron_job_runs_view')
    .select('*')
    .gte('start_time', windowStart.toISOString())
    .eq('status', 'failed');

  if (error) {
    console.error('Error checking cron job failures:', error);
    return { exceeded: false, count: 0, details: [] };
  }

  const failedJobs = data || [];
  const count = failedJobs.length;

  // Group failures by job_id to detect repeated failures
  const jobFailureCounts = failedJobs.reduce((acc: Record<number, number>, run: any) => {
    acc[run.jobid] = (acc[run.jobid] || 0) + 1;
    return acc;
  }, {});

  // Alert if any job has failed 3+ times in the last hour
  const repeatedFailures = Object.entries(jobFailureCounts).filter(([_, count]) => (count as number) >= 3);
  const exceeded = repeatedFailures.length > 0 || count >= 5;

  return { 
    exceeded, 
    count, 
    details: exceeded ? failedJobs : [] 
  };
}

async function sendCronJobFailureAlert(
  supabase: any,
  count: number,
  details: any[]
): Promise<void> {
  const recipients = await getAlertRecipients(supabase, 'email');
  if (recipients.length === 0) {
    console.log('No email recipients configured for cron job alerts');
    return;
  }

  // Group failures by job
  const failuresByJob = details.reduce((acc: Record<number, any[]>, run: any) => {
    if (!acc[run.jobid]) acc[run.jobid] = [];
    acc[run.jobid].push(run);
    return acc;
  }, {});

  const jobSummary = Object.entries(failuresByJob)
    .map(([jobId, runs]: [string, any[]]) => {
      const jobName = runs[0]?.command?.match(/audit-logs-cleanup/i) 
        ? 'audit-logs-cleanup'
        : `Job #${jobId}`;
      return `<li><strong>${jobName}</strong>: ${runs.length} échec(s)</li>`;
    })
    .join('');

  const subject = `🚨 ALERT CRITIQUE: Échecs répétés de Cron Jobs`;
  const html = `
    <h1 style="color: #dc2626;">Alerte Cron Jobs - Échecs Répétés</h1>
    <p><strong>Sévérité:</strong> CRITICAL</p>
    <p><strong>Nombre total d'échecs:</strong> ${count} dans la dernière heure</p>
    
    <h2>Résumé par tâche:</h2>
    <ul>
      ${jobSummary}
    </ul>
    
    <h3>Derniers échecs:</h3>
    <table style="border-collapse: collapse; width: 100%;">
      <thead>
        <tr style="background: #f3f4f6;">
          <th style="border: 1px solid #ddd; padding: 8px;">Job ID</th>
          <th style="border: 1px solid #ddd; padding: 8px;">Heure</th>
          <th style="border: 1px solid #ddd; padding: 8px;">Message</th>
        </tr>
      </thead>
      <tbody>
        ${details.slice(0, 10).map(run => `
          <tr>
            <td style="border: 1px solid #ddd; padding: 8px;">#${run.jobid}</td>
            <td style="border: 1px solid #ddd; padding: 8px;">${new Date(run.start_time).toLocaleString('fr-FR')}</td>
            <td style="border: 1px solid #ddd; padding: 8px; font-size: 12px;">${run.return_message || 'N/A'}</td>
          </tr>
        `).join('')}
      </tbody>
    </table>
    
    <p style="margin-top: 20px;">
      <strong>Action requise:</strong> Vérifiez les logs des cron jobs et corrigez les problèmes identifiés.
      Accédez à la page de gestion des cron jobs pour plus de détails.
    </p>
    <p><small>Alerte automatique du système de monitoring</small></p>
  `;

  const text = `
ALERTE CRITIQUE: Échecs répétés de Cron Jobs

Nombre total d'échecs: ${count} dans la dernière heure

Résumé par tâche:
${Object.entries(failuresByJob).map(([jobId, runs]: [string, any[]]) => 
  `- Job #${jobId}: ${runs.length} échec(s)`
).join('\n')}

Action requise: Vérifiez les logs des cron jobs et corrigez les problèmes identifiés.
  `;

  for (const email of recipients) {
    try {
      const { error } = await supabase.functions.invoke('send-email-resend', {
        body: { to: email, subject, text, html }
      });

      if (error) {
        console.error(`Failed to send cron alert to ${email}:`, error);
      } else {
        console.log(`Cron job alert sent to ${email}`);
      }
    } catch (err) {
      console.error(`Error sending cron alert to ${email}:`, err);
    }
  }
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    const results = [];

    // Check standard security thresholds
    for (const threshold of SECURITY_THRESHOLDS) {
      console.log(`Checking threshold: ${threshold.name}`);
      
      const { exceeded, count, details } = await checkThreshold(supabase, threshold);
      
      if (exceeded) {
        console.log(`⚠️ Threshold exceeded for ${threshold.name}: ${count} events`);
        
        // Check if we've already sent an alert recently
        const recentAlertExists = await checkRecentAlert(supabase, threshold);
        
        if (recentAlertExists) {
          console.log(`Skipping alert for ${threshold.name} - recent alert already sent`);
          results.push({
            threshold: threshold.name,
            exceeded: true,
            count,
            alert_sent: false,
            reason: 'Recent alert exists'
          });
          continue;
        }

        // Send alerts
        await Promise.all([
          sendEmailAlert(supabase, threshold, count, details),
          sendSMSAlert(threshold, count),
          logAlert(supabase, threshold, count)
        ]);

        results.push({
          threshold: threshold.name,
          exceeded: true,
          count,
          alert_sent: true
        });
      } else {
        console.log(`✓ Threshold OK for ${threshold.name}: ${count}/${threshold.threshold} events`);
        results.push({
          threshold: threshold.name,
          exceeded: false,
          count
        });
      }
    }

    // Check cron job failures
    console.log('Checking cron job failures...');
    const cronResult = await checkCronJobFailures(supabase);
    
    if (cronResult.exceeded) {
      console.log(`⚠️ Cron job failures detected: ${cronResult.count} failures`);
      
      // Check for recent cron failure alerts
      const recentCronAlert = await checkRecentAlert(supabase, {
        name: 'Cron Job Failures',
        query: '',
        threshold: 5,
        windowMinutes: 60,
        severity: 'critical'
      });

      if (!recentCronAlert) {
        await Promise.all([
          sendCronJobFailureAlert(supabase, cronResult.count, cronResult.details),
          supabase.from('system_alerts').insert({
            alert_type: 'CRON_JOB_FAILURES',
            severity: 'critical',
            message: `Cron job failures detected: ${cronResult.count} failures in last hour`,
            details: {
              failure_count: cronResult.count,
              failed_jobs: cronResult.details.map(d => ({
                job_id: d.jobid,
                start_time: d.start_time,
                message: d.return_message
              }))
            },
            status: 'ACTIVE'
          })
        ]);

        results.push({
          threshold: 'Cron Job Failures',
          exceeded: true,
          count: cronResult.count,
          alert_sent: true
        });
      } else {
        results.push({
          threshold: 'Cron Job Failures',
          exceeded: true,
          count: cronResult.count,
          alert_sent: false,
          reason: 'Recent alert exists'
        });
      }
    } else {
      console.log(`✓ Cron jobs OK: ${cronResult.count} failures`);
      results.push({
        threshold: 'Cron Job Failures',
        exceeded: false,
        count: cronResult.count
      });
    }

    return new Response(
      JSON.stringify({
        success: true,
        checked_at: new Date().toISOString(),
        results
      }),
      {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      }
    );
  } catch (error) {
    console.error('Error in security-alert-monitor:', error);
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : 'Unknown error' }),
      {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      }
    );
  }
});
