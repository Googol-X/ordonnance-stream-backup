import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import { z } from "https://deno.land/x/zod@v3.22.4/mod.ts";
import { corsHeaders } from "../_shared/cors.ts";
import { requireAuth } from "../_shared/security-v2.ts";

const ExportRequestSchema = z.object({
  format: z.enum(['csv', 'json']),
  data_type: z.enum(['monitoring_reports', 'recovery_diagnostics', 'quarterly_reports', 'alerts']),
  start_date: z.string().optional(),
  end_date: z.string().optional()
}).strict();

function sanitizeCsvValue(value: any): string {
  if (value === null || value === undefined) return '';
  
  let strValue = typeof value === 'object' 
    ? JSON.stringify(value) 
    : String(value);
  
  // ✅ Sanitize potential formula characters to prevent CSV injection
  // If value starts with =, +, -, @, tab, or carriage return
  if (/^[=+\-@\t\r]/.test(strValue)) {
    strValue = "'" + strValue; // Prefix with single quote to escape formula
  }
  
  // Escape double quotes
  strValue = strValue.replace(/"/g, '""');
  
  return `"${strValue}"`;
}

function jsonToCsv(data: any[]): string {
  if (!data || data.length === 0) return '';

  const headers = Object.keys(data[0]);
  const csvRows = [headers.join(',')];

  for (const row of data) {
    const values = headers.map(header => sanitizeCsvValue(row[header]));
    csvRows.push(values.join(','));
  }

  return csvRows.join('\n');
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const ctx = await requireAuth(req, ['admin']);
    
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    const body = await req.json();
    const validated = ExportRequestSchema.parse(body);

    const { format, data_type, start_date, end_date } = validated;
    const startFilter = start_date || new Date(0).toISOString();
    const endFilter = end_date || new Date().toISOString();

    console.log(`[EXPORT] Exporting ${data_type} as ${format} from ${startFilter} to ${endFilter}`);

    let data: any[] = [];
    let fileName = `hds_audit_export_${data_type}_${Date.now()}`;

    switch (data_type) {
      case 'monitoring_reports': {
        const { data: reports, error } = await supabase
          .from('hds_monitoring_reports')
          .select('*')
          .gte('created_at_utc', startFilter)
          .lte('created_at_utc', endFilter)
          .order('created_at_utc', { ascending: false });

        if (error) throw error;
        data = reports || [];
        break;
      }

      case 'recovery_diagnostics': {
        const { data: diagnostics, error } = await supabase
          .from('hds_recovery_diagnostics')
          .select('*')
          .gte('created_at_utc', startFilter)
          .lte('created_at_utc', endFilter)
          .order('created_at_utc', { ascending: false });

        if (error) throw error;
        data = diagnostics || [];
        break;
      }

      case 'quarterly_reports': {
        // Fetch from storage bucket
        const { data: files, error: listError } = await supabase.storage
          .from('hds-archive')
          .list('quarterly');

        if (listError) throw listError;

        const allReports = [];
        for (const file of files || []) {
          const { data: fileData, error: downloadError } = await supabase.storage
            .from('hds-archive')
            .download(`quarterly/${file.name}`);

          if (downloadError) {
            console.warn(`Failed to download ${file.name}:`, downloadError.message);
            continue;
          }

          const text = await fileData.text();
          const json = JSON.parse(text);
          allReports.push(json);
        }

        data = allReports;
        break;
      }

      case 'alerts': {
        const { data: alerts, error } = await supabase
          .from('production_alerts')
          .select('*')
          .gte('created_at_utc', startFilter)
          .lte('created_at_utc', endFilter)
          .order('created_at_utc', { ascending: false });

        if (error) throw error;
        data = alerts || [];
        break;
      }
    }

    console.log(`[EXPORT] Retrieved ${data.length} records`);

    if (format === 'csv') {
      const csv = jsonToCsv(data);
      return new Response(csv, {
        headers: {
          ...corsHeaders,
          'Content-Type': 'text/csv',
          'Content-Disposition': `attachment; filename="${fileName}.csv"`
        }
      });
    } else {
      return new Response(JSON.stringify(data, null, 2), {
        headers: {
          ...corsHeaders,
          'Content-Type': 'application/json',
          'Content-Disposition': `attachment; filename="${fileName}.json"`
        }
      });
    }

  } catch (error: any) {
    console.error('[EXPORT] Error:', error);
    return new Response(JSON.stringify({
      error: error.message
    }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
});
