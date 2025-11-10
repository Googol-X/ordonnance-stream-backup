import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.3';
import { corsHeaders } from '../_shared/cors.ts';
import { sanitizePII, containsPII } from '../_shared/sanitize-pii.ts';

const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

interface SanitizationReport {
  table: string;
  total_rows: number;
  rows_with_pii: number;
  rows_sanitized: number;
  fields_sanitized: string[];
  errors: number;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  const supabase = createClient(supabaseUrl, supabaseServiceKey);

  try {
    const { dry_run = false, tables = [] } = await req.json();
    
    console.log(`🧹 PII Emergency Sanitization - Starting (dry_run: ${dry_run})`);
    
    const report: SanitizationReport[] = [];
    
    // Define sensitive tables and their PII fields
    const sensitiveTableConfigs = [
      {
        table: 'patients',
        fields: ['nom', 'prenom', 'email', 'telephone', 'adresse', 'date_naissance'],
        id_field: 'patient_id'
      },
      {
        table: 'dossiers_patient',
        fields: ['metadata_json'],
        id_field: 'doc_id'
      },
      {
        table: 'notifications_log',
        fields: ['message_text', 'recipient_info'],
        id_field: 'id'
      },
      {
        table: 'intake_sources',
        fields: ['source_metadata'],
        id_field: 'id'
      },
      {
        table: 'audit_logs',
        fields: ['details_json', 'metadata_json'],
        id_field: 'id'
      },
    ];

    // Filter tables if specified
    const tablesToProcess = tables.length > 0
      ? sensitiveTableConfigs.filter(t => tables.includes(t.table))
      : sensitiveTableConfigs;

    for (const config of tablesToProcess) {
      console.log(`📊 Processing table: ${config.table}`);
      
      const tableReport: SanitizationReport = {
        table: config.table,
        total_rows: 0,
        rows_with_pii: 0,
        rows_sanitized: 0,
        fields_sanitized: config.fields,
        errors: 0,
      };

      // Fetch all rows from the table
      const { data: rows, error: fetchError } = await supabase
        .from(config.table)
        .select('*');

      if (fetchError) {
        console.error(`❌ Error fetching ${config.table}:`, fetchError);
        tableReport.errors++;
        report.push(tableReport);
        continue;
      }

      tableReport.total_rows = rows?.length || 0;

      for (const row of rows || []) {
        let hasPII = false;
        const updates: any = {};

        // Check each sensitive field
        for (const field of config.fields) {
          const value = row[field];
          
          if (!value) continue;

          // Handle JSON fields
          if (typeof value === 'object') {
            const jsonStr = JSON.stringify(value);
            if (containsPII(jsonStr)) {
              hasPII = true;
              const { text, redactions } = await sanitizePII(jsonStr, { hashPII: true });
              try {
                updates[field] = JSON.parse(text);
              } catch {
                updates[field] = { sanitized: text, redactions };
              }
            }
          } 
          // Handle text fields
          else if (typeof value === 'string') {
            if (containsPII(value)) {
              hasPII = true;
              const { text } = await sanitizePII(value, { hashPII: true });
              updates[field] = text;
            }
          }
        }

        if (hasPII) {
          tableReport.rows_with_pii++;

          if (!dry_run && Object.keys(updates).length > 0) {
            // Apply sanitization
            const { error: updateError } = await supabase
              .from(config.table)
              .update(updates)
              .eq(config.id_field, row[config.id_field]);

            if (updateError) {
              console.error(`❌ Error updating ${config.table} row ${row[config.id_field]}:`, updateError);
              tableReport.errors++;
            } else {
              tableReport.rows_sanitized++;
            }
          }
        }
      }

      report.push(tableReport);
      console.log(`✅ ${config.table}: ${tableReport.rows_with_pii} rows with PII detected`);
    }

    // Calculate overall stats
    const totalPII = report.reduce((sum, r) => sum + r.rows_with_pii, 0);
    const totalSanitized = report.reduce((sum, r) => sum + r.rows_sanitized, 0);
    const totalErrors = report.reduce((sum, r) => sum + r.errors, 0);
    const totalRows = report.reduce((sum, r) => sum + r.total_rows, 0);

    const sanitizationRate = totalRows > 0 
      ? ((totalRows - totalPII + totalSanitized) / totalRows * 100).toFixed(2)
      : 0;

    // Insert audit log
    if (!dry_run) {
      await supabase.from('audit_logs').insert({
        event: 'pii_emergency_sanitization',
        action: 'sanitize',
        function_name: 'pii-emergency-sanitization',
        success: totalErrors === 0,
        details_json: {
          tables_processed: report.length,
          total_rows: totalRows,
          rows_with_pii: totalPII,
          rows_sanitized: totalSanitized,
          sanitization_rate: sanitizationRate,
          report
        },
        metadata_json: {
          dry_run,
          timestamp: new Date().toISOString()
        }
      });
    }

    return new Response(
      JSON.stringify({
        success: true,
        dry_run,
        summary: {
          tables_processed: report.length,
          total_rows: totalRows,
          rows_with_pii_detected: totalPII,
          rows_sanitized: totalSanitized,
          sanitization_rate: `${sanitizationRate}%`,
          errors: totalErrors
        },
        report,
        message: dry_run 
          ? `🔍 Dry run complete. Found ${totalPII} rows with PII across ${report.length} tables.`
          : `✅ Sanitization complete. ${totalSanitized} rows sanitized with ${totalErrors} errors.`
      }),
      { 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200
      }
    );

  } catch (error: any) {
    console.error('❌ PII Emergency Sanitization Error:', error);
    return new Response(
      JSON.stringify({ 
        success: false, 
        error: error.message,
        support_code: `PII-${Date.now().toString(36).toUpperCase()}`
      }),
      { 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 500
      }
    );
  }
});
