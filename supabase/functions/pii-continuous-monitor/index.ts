import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.3';
import { corsHeaders } from '../_shared/cors.ts';
import { containsPII } from '../_shared/sanitize-pii.ts';

const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

interface PIIMonitoringResult {
  timestamp: string;
  pii_sanitization_rate: number;
  tables_checked: number;
  pii_leaks_detected: number;
  critical_alerts: number;
  status: 'COMPLIANT' | 'WARNING' | 'CRITICAL';
  details: Array<{
    table: string;
    rows_checked: number;
    pii_detected: number;
    pii_rate: number;
  }>;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  const supabase = createClient(supabaseUrl, supabaseServiceKey);

  try {
    console.log('🔍 PII Continuous Monitor - Starting hourly check');

    const result: PIIMonitoringResult = {
      timestamp: new Date().toISOString(),
      pii_sanitization_rate: 0,
      tables_checked: 0,
      pii_leaks_detected: 0,
      critical_alerts: 0,
      status: 'COMPLIANT',
      details: []
    };

    // Tables to monitor
    const tablesToCheck = [
      { name: 'patients', fields: ['nom', 'prenom', 'email', 'telephone', 'adresse'] },
      { name: 'dossiers_patient', fields: ['metadata_json'] },
      { name: 'notifications_log', fields: ['message_text', 'recipient_info'] },
      { name: 'audit_logs', fields: ['details_json', 'metadata_json'] },
      { name: 'pipeline_events', fields: ['payload_json', 'error_message'] },
    ];

    let totalRowsChecked = 0;
    let totalPIIDetected = 0;

    for (const table of tablesToCheck) {
      // Sample recent rows (last 100)
      const { data: rows, error } = await supabase
        .from(table.name)
        .select('*')
        .order('created_at_utc', { ascending: false })
        .limit(100);

      if (error) {
        console.error(`❌ Error checking ${table.name}:`, error);
        continue;
      }

      let piiDetectedInTable = 0;
      const rowsChecked = rows?.length || 0;

      for (const row of rows || []) {
        for (const field of table.fields) {
          const value = row[field];
          if (!value) continue;

          const textToCheck = typeof value === 'string' 
            ? value 
            : JSON.stringify(value);

          if (containsPII(textToCheck)) {
            piiDetectedInTable++;
            totalPIIDetected++;
            break; // Count once per row
          }
        }
      }

      totalRowsChecked += rowsChecked;
      result.tables_checked++;

      const tableRate = rowsChecked > 0 
        ? ((rowsChecked - piiDetectedInTable) / rowsChecked * 100) 
        : 100;

      result.details.push({
        table: table.name,
        rows_checked: rowsChecked,
        pii_detected: piiDetectedInTable,
        pii_rate: parseFloat(tableRate.toFixed(2))
      });
    }

    // Calculate overall sanitization rate
    result.pii_sanitization_rate = totalRowsChecked > 0
      ? parseFloat(((totalRowsChecked - totalPIIDetected) / totalRowsChecked * 100).toFixed(2))
      : 100;

    result.pii_leaks_detected = totalPIIDetected;

    // Determine status and create alerts if needed
    if (result.pii_sanitization_rate < 95) {
      result.status = 'CRITICAL';
      result.critical_alerts++;

      // Create system alert
      await supabase.from('system_alerts').insert({
        alert_type: 'pii_leak_detected',
        severity: 'critical',
        message: `PII Sanitization Rate critically low: ${result.pii_sanitization_rate}%`,
        details_json: {
          pii_leaks_detected: totalPIIDetected,
          tables_affected: result.details.filter(d => d.pii_detected > 0).map(d => d.table),
          sanitization_rate: result.pii_sanitization_rate
        },
        source: 'pii-continuous-monitor',
        resolved: false
      });

      console.error(`🚨 CRITICAL: PII Sanitization Rate: ${result.pii_sanitization_rate}%`);
    } else if (result.pii_sanitization_rate < 99) {
      result.status = 'WARNING';
      console.warn(`⚠️ WARNING: PII Sanitization Rate: ${result.pii_sanitization_rate}%`);
    } else {
      result.status = 'COMPLIANT';
      console.log(`✅ COMPLIANT: PII Sanitization Rate: ${result.pii_sanitization_rate}%`);
    }

    // Log monitoring result
    await supabase.from('audit_logs').insert({
      event: 'pii_continuous_monitor',
      action: 'check',
      function_name: 'pii-continuous-monitor',
      success: true,
      details_json: {
        sanitization_rate: result.pii_sanitization_rate,
        status: result.status,
        pii_leaks: totalPIIDetected,
        tables_checked: result.tables_checked
      },
      metadata_json: {
        timestamp: result.timestamp,
        details: result.details
      }
    });

    return new Response(
      JSON.stringify({
        success: true,
        result
      }),
      { 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200
      }
    );

  } catch (error: any) {
    console.error('❌ PII Continuous Monitor Error:', error);

    // Log error
    const supabase = createClient(supabaseUrl, supabaseServiceKey);
    await supabase.from('audit_logs').insert({
      event: 'pii_continuous_monitor',
      action: 'check',
      function_name: 'pii-continuous-monitor',
      success: false,
      details_json: { error: error.message },
      metadata_json: { timestamp: new Date().toISOString() }
    });

    return new Response(
      JSON.stringify({ 
        success: false, 
        error: 'Monitoring check failed',
        support_code: `MON-${Date.now().toString(36).toUpperCase()}`
      }),
      { 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 500
      }
    );
  }
});
