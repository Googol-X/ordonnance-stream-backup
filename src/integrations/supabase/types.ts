export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "13.0.5"
  }
  public: {
    Tables: {
      audit_logs: {
        Row: {
          action: string | null
          actor_user_id: string | null
          created_at_utc: string
          details_json: Json
          doc_id: string | null
          duration_ms: number | null
          error_message: string | null
          event: string
          function_name: string | null
          id: string
          ip_address: unknown
          metadata_json: Json | null
          success: boolean | null
          user_agent: string | null
        }
        Insert: {
          action?: string | null
          actor_user_id?: string | null
          created_at_utc?: string
          details_json?: Json
          doc_id?: string | null
          duration_ms?: number | null
          error_message?: string | null
          event: string
          function_name?: string | null
          id?: string
          ip_address?: unknown
          metadata_json?: Json | null
          success?: boolean | null
          user_agent?: string | null
        }
        Update: {
          action?: string | null
          actor_user_id?: string | null
          created_at_utc?: string
          details_json?: Json
          doc_id?: string | null
          duration_ms?: number | null
          error_message?: string | null
          event?: string
          function_name?: string | null
          id?: string
          ip_address?: unknown
          metadata_json?: Json | null
          success?: boolean | null
          user_agent?: string | null
        }
        Relationships: []
      }
      audit_reports: {
        Row: {
          created_at_utc: string
          date_execution: string
          metadata_json: Json | null
          points_faibles: Json
          points_forts: Json
          report_id: string
          reviewer_id: string | null
          score: number
        }
        Insert: {
          created_at_utc?: string
          date_execution?: string
          metadata_json?: Json | null
          points_faibles?: Json
          points_forts?: Json
          report_id?: string
          reviewer_id?: string | null
          score: number
        }
        Update: {
          created_at_utc?: string
          date_execution?: string
          metadata_json?: Json | null
          points_faibles?: Json
          points_forts?: Json
          report_id?: string
          reviewer_id?: string | null
          score?: number
        }
        Relationships: []
      }
      circuit_breaker_state: {
        Row: {
          breaker_id: string
          breaker_name: string
          created_at_utc: string
          failure_count: number
          last_failure_at: string | null
          last_success_at: string | null
          metadata_json: Json | null
          opened_at: string | null
          reset_timeout_seconds: number
          status: string
          threshold_failures: number
          updated_at_utc: string
        }
        Insert: {
          breaker_id?: string
          breaker_name: string
          created_at_utc?: string
          failure_count?: number
          last_failure_at?: string | null
          last_success_at?: string | null
          metadata_json?: Json | null
          opened_at?: string | null
          reset_timeout_seconds?: number
          status?: string
          threshold_failures?: number
          updated_at_utc?: string
        }
        Update: {
          breaker_id?: string
          breaker_name?: string
          created_at_utc?: string
          failure_count?: number
          last_failure_at?: string | null
          last_success_at?: string | null
          metadata_json?: Json | null
          opened_at?: string | null
          reset_timeout_seconds?: number
          status?: string
          threshold_failures?: number
          updated_at_utc?: string
        }
        Relationships: []
      }
      dict_import_reports: {
        Row: {
          created_at_utc: string
          report_id: string
          report_json: Json
          version: string
        }
        Insert: {
          created_at_utc?: string
          report_id?: string
          report_json?: Json
          version: string
        }
        Update: {
          created_at_utc?: string
          report_id?: string
          report_json?: Json
          version?: string
        }
        Relationships: []
      }
      dictionnaire_preanalytiques: {
        Row: {
          consignes: string[]
          created_at: string
          delai_optimal_heures: number | null
          flags: string[]
          test_key: string
          updated_at: string | null
          updated_by: string | null
          version: string | null
        }
        Insert: {
          consignes?: string[]
          created_at?: string
          delai_optimal_heures?: number | null
          flags?: string[]
          test_key: string
          updated_at?: string | null
          updated_by?: string | null
          version?: string | null
        }
        Update: {
          consignes?: string[]
          created_at?: string
          delai_optimal_heures?: number | null
          flags?: string[]
          test_key?: string
          updated_at?: string | null
          updated_by?: string | null
          version?: string | null
        }
        Relationships: []
      }
      dictionnaire_preanalytiques_versions: {
        Row: {
          created_at: string
          description: string | null
          metadata: Json | null
          test_count: number
          version: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          metadata?: Json | null
          test_count: number
          version: string
        }
        Update: {
          created_at?: string
          description?: string | null
          metadata?: Json | null
          test_count?: number
          version?: string
        }
        Relationships: []
      }
      dictionnaire_tests: {
        Row: {
          canonical_name: string
          created_at: string
          panel_id: string | null
          synonyms: string[]
          test_key: string
          updated_at: string | null
          updated_by: string | null
        }
        Insert: {
          canonical_name: string
          created_at?: string
          panel_id?: string | null
          synonyms?: string[]
          test_key: string
          updated_at?: string | null
          updated_by?: string | null
        }
        Update: {
          canonical_name?: string
          created_at?: string
          panel_id?: string | null
          synonyms?: string[]
          test_key?: string
          updated_at?: string | null
          updated_by?: string | null
        }
        Relationships: []
      }
      dictionnaire_unites: {
        Row: {
          conversion_factor: number | null
          created_at: string
          unite_alternatives: string[]
          unite_key: string
          unite_standard: string
        }
        Insert: {
          conversion_factor?: number | null
          created_at?: string
          unite_alternatives?: string[]
          unite_key: string
          unite_standard: string
        }
        Update: {
          conversion_factor?: number | null
          created_at?: string
          unite_alternatives?: string[]
          unite_key?: string
          unite_standard?: string
        }
        Relationships: []
      }
      dictionnaire_urgences: {
        Row: {
          active: boolean
          created_at: string
          deadline_hours: number | null
          id: string
          reason: string | null
          rule_key: string
          rule_type: string
          score_weight: number
          updated_at: string | null
          updated_by: string | null
          urgence_niveau: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          deadline_hours?: number | null
          id?: string
          reason?: string | null
          rule_key: string
          rule_type: string
          score_weight?: number
          updated_at?: string | null
          updated_by?: string | null
          urgence_niveau: string
        }
        Update: {
          active?: boolean
          created_at?: string
          deadline_hours?: number | null
          id?: string
          reason?: string | null
          rule_key?: string
          rule_type?: string
          score_weight?: number
          updated_at?: string | null
          updated_by?: string | null
          urgence_niveau?: string
        }
        Relationships: []
      }
      document_access: {
        Row: {
          access_type: string
          assigned_at: string
          assigned_by: string | null
          doc_id: string
          expires_at: string | null
          granted_at: string | null
          granted_by: string | null
          id: string
          metadata: Json | null
          role: string | null
          user_id: string
        }
        Insert: {
          access_type: string
          assigned_at?: string
          assigned_by?: string | null
          doc_id: string
          expires_at?: string | null
          granted_at?: string | null
          granted_by?: string | null
          id?: string
          metadata?: Json | null
          role?: string | null
          user_id: string
        }
        Update: {
          access_type?: string
          assigned_at?: string
          assigned_by?: string | null
          doc_id?: string
          expires_at?: string | null
          granted_at?: string | null
          granted_by?: string | null
          id?: string
          metadata?: Json | null
          role?: string | null
          user_id?: string
        }
        Relationships: []
      }
      document_intake: {
        Row: {
          completed_at: string | null
          created_at: string
          error_details: Json | null
          file_size_bytes: number | null
          id: string
          intake_id: string
          mime_type: string | null
          original_filename: string | null
          patient_id: string | null
          received_at: string
          source_metadata: Json | null
          source_type: string
          status: string
          storage_uri: string
          updated_at: string
        }
        Insert: {
          completed_at?: string | null
          created_at?: string
          error_details?: Json | null
          file_size_bytes?: number | null
          id?: string
          intake_id: string
          mime_type?: string | null
          original_filename?: string | null
          patient_id?: string | null
          received_at?: string
          source_metadata?: Json | null
          source_type: string
          status?: string
          storage_uri: string
          updated_at?: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          error_details?: Json | null
          file_size_bytes?: number | null
          id?: string
          intake_id?: string
          mime_type?: string | null
          original_filename?: string | null
          patient_id?: string | null
          received_at?: string
          source_metadata?: Json | null
          source_type?: string
          status?: string
          storage_uri?: string
          updated_at?: string
        }
        Relationships: []
      }
      dossiers_patient: {
        Row: {
          created_at_utc: string
          doc_id: string
          dossier_json: Json
          id: string
          purged_at_utc: string | null
          retention_state: Database["public"]["Enums"]["retention_state"] | null
        }
        Insert: {
          created_at_utc?: string
          doc_id: string
          dossier_json: Json
          id?: string
          purged_at_utc?: string | null
          retention_state?:
            | Database["public"]["Enums"]["retention_state"]
            | null
        }
        Update: {
          created_at_utc?: string
          doc_id?: string
          dossier_json?: Json
          id?: string
          purged_at_utc?: string | null
          retention_state?:
            | Database["public"]["Enums"]["retention_state"]
            | null
        }
        Relationships: [
          {
            foreignKeyName: "dossiers_patient_doc_id_fkey"
            columns: ["doc_id"]
            isOneToOne: true
            referencedRelation: "ingestions"
            referencedColumns: ["doc_id"]
          },
        ]
      }
      frozen_configs: {
        Row: {
          config_hash: string | null
          config_id: string
          config_name: string
          config_snapshot: Json
          config_version: string
          created_at_utc: string
          frozen_at: string
          frozen_by: string | null
          metadata: Json | null
        }
        Insert: {
          config_hash?: string | null
          config_id?: string
          config_name: string
          config_snapshot: Json
          config_version: string
          created_at_utc?: string
          frozen_at?: string
          frozen_by?: string | null
          metadata?: Json | null
        }
        Update: {
          config_hash?: string | null
          config_id?: string
          config_name?: string
          config_snapshot?: Json
          config_version?: string
          created_at_utc?: string
          frozen_at?: string
          frozen_by?: string | null
          metadata?: Json | null
        }
        Relationships: []
      }
      gdpr_reports: {
        Row: {
          created_at_utc: string
          id: string
          issues: Json
          report_date: string
          stats: Json
          status: string
        }
        Insert: {
          created_at_utc?: string
          id?: string
          issues?: Json
          report_date?: string
          stats?: Json
          status: string
        }
        Update: {
          created_at_utc?: string
          id?: string
          issues?: Json
          report_date?: string
          stats?: Json
          status?: string
        }
        Relationships: []
      }
      hds_audit_manual_runs: {
        Row: {
          alert_count: number | null
          archive_path: string | null
          created_at_utc: string
          cron_rate: number | null
          error_rate: number | null
          executed_at: string
          executed_by: string | null
          id: string
          metadata_json: Json | null
          pii_rate: number | null
          report_id: string | null
          score: number
          status: string
        }
        Insert: {
          alert_count?: number | null
          archive_path?: string | null
          created_at_utc?: string
          cron_rate?: number | null
          error_rate?: number | null
          executed_at?: string
          executed_by?: string | null
          id?: string
          metadata_json?: Json | null
          pii_rate?: number | null
          report_id?: string | null
          score: number
          status: string
        }
        Update: {
          alert_count?: number | null
          archive_path?: string | null
          created_at_utc?: string
          cron_rate?: number | null
          error_rate?: number | null
          executed_at?: string
          executed_by?: string | null
          id?: string
          metadata_json?: Json | null
          pii_rate?: number | null
          report_id?: string | null
          score?: number
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "hds_audit_manual_runs_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "audit_reports"
            referencedColumns: ["report_id"]
          },
          {
            foreignKeyName: "hds_audit_manual_runs_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "audit_reports_view"
            referencedColumns: ["report_id"]
          },
        ]
      }
      hds_monitoring_reports: {
        Row: {
          actor_user_id: string | null
          alerts_count: number | null
          audit_errors_rate: number | null
          created_at: string
          cron_success_rate: number | null
          environment: string
          id: string
          pii_sanitization_rate: number | null
          report_json: Json
          score: number
        }
        Insert: {
          actor_user_id?: string | null
          alerts_count?: number | null
          audit_errors_rate?: number | null
          created_at?: string
          cron_success_rate?: number | null
          environment?: string
          id?: string
          pii_sanitization_rate?: number | null
          report_json?: Json
          score: number
        }
        Update: {
          actor_user_id?: string | null
          alerts_count?: number | null
          audit_errors_rate?: number | null
          created_at?: string
          cron_success_rate?: number | null
          environment?: string
          id?: string
          pii_sanitization_rate?: number | null
          report_json?: Json
          score?: number
        }
        Relationships: []
      }
      hds_recovery_diagnostics: {
        Row: {
          causes_identified: Json
          completed_at_utc: string | null
          corrective_actions: Json
          created_at_utc: string
          id: string
          previous_score: number
          recovery_duration_minutes: number | null
          report_path: string | null
          restored_score: number | null
          snapshot_id: string | null
          status: string
          triggered_at: string
        }
        Insert: {
          causes_identified?: Json
          completed_at_utc?: string | null
          corrective_actions?: Json
          created_at_utc?: string
          id?: string
          previous_score: number
          recovery_duration_minutes?: number | null
          report_path?: string | null
          restored_score?: number | null
          snapshot_id?: string | null
          status?: string
          triggered_at?: string
        }
        Update: {
          causes_identified?: Json
          completed_at_utc?: string | null
          corrective_actions?: Json
          created_at_utc?: string
          id?: string
          previous_score?: number
          recovery_duration_minutes?: number | null
          report_path?: string | null
          restored_score?: number | null
          snapshot_id?: string | null
          status?: string
          triggered_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "hds_recovery_diagnostics_snapshot_id_fkey"
            columns: ["snapshot_id"]
            isOneToOne: false
            referencedRelation: "recovery_integrity_checksums"
            referencedColumns: ["id"]
          },
        ]
      }
      incidents: {
        Row: {
          actions_taken: Json | null
          created_at_utc: string
          description: string
          detected_at_utc: string
          incident_id: string
          incident_type: string
          metrics_json: Json | null
          resolution_notes: string | null
          resolved_at_utc: string | null
          resolved_by: string | null
          severity: string
          status: string
          symptoms_json: Json | null
          title: string
          updated_at_utc: string
        }
        Insert: {
          actions_taken?: Json | null
          created_at_utc?: string
          description: string
          detected_at_utc?: string
          incident_id?: string
          incident_type: string
          metrics_json?: Json | null
          resolution_notes?: string | null
          resolved_at_utc?: string | null
          resolved_by?: string | null
          severity: string
          status?: string
          symptoms_json?: Json | null
          title: string
          updated_at_utc?: string
        }
        Update: {
          actions_taken?: Json | null
          created_at_utc?: string
          description?: string
          detected_at_utc?: string
          incident_id?: string
          incident_type?: string
          metrics_json?: Json | null
          resolution_notes?: string | null
          resolved_at_utc?: string | null
          resolved_by?: string | null
          severity?: string
          status?: string
          symptoms_json?: Json | null
          title?: string
          updated_at_utc?: string
        }
        Relationships: []
      }
      ingestions: {
        Row: {
          confidence_global: number | null
          created_at_utc: string
          doc_id: string
          error_code: string | null
          error_message: string | null
          ocr_vendor: string
          ocr_version: string | null
          pages: number | null
          purged_at_utc: string | null
          rejection_reason: string | null
          retention_state: Database["public"]["Enums"]["retention_state"] | null
          review_status: string | null
          reviewed_at_utc: string | null
          reviewed_by: string | null
          runtime_ms: number | null
          status: string
          storage_uri: string
        }
        Insert: {
          confidence_global?: number | null
          created_at_utc?: string
          doc_id: string
          error_code?: string | null
          error_message?: string | null
          ocr_vendor: string
          ocr_version?: string | null
          pages?: number | null
          purged_at_utc?: string | null
          rejection_reason?: string | null
          retention_state?:
            | Database["public"]["Enums"]["retention_state"]
            | null
          review_status?: string | null
          reviewed_at_utc?: string | null
          reviewed_by?: string | null
          runtime_ms?: number | null
          status: string
          storage_uri: string
        }
        Update: {
          confidence_global?: number | null
          created_at_utc?: string
          doc_id?: string
          error_code?: string | null
          error_message?: string | null
          ocr_vendor?: string
          ocr_version?: string | null
          pages?: number | null
          purged_at_utc?: string | null
          rejection_reason?: string | null
          retention_state?:
            | Database["public"]["Enums"]["retention_state"]
            | null
          review_status?: string | null
          reviewed_at_utc?: string | null
          reviewed_by?: string | null
          runtime_ms?: number | null
          status?: string
          storage_uri?: string
        }
        Relationships: []
      }
      intake_sources: {
        Row: {
          created_at_utc: string
          doc_id: string
          from_hash: string | null
          intake_id: string
          metadata_json: Json | null
          source: string
          storage_uri: string
        }
        Insert: {
          created_at_utc?: string
          doc_id: string
          from_hash?: string | null
          intake_id?: string
          metadata_json?: Json | null
          source: string
          storage_uri: string
        }
        Update: {
          created_at_utc?: string
          doc_id?: string
          from_hash?: string | null
          intake_id?: string
          metadata_json?: Json | null
          source?: string
          storage_uri?: string
        }
        Relationships: []
      }
      monitoring_snapshots: {
        Row: {
          created_at_utc: string
          hour_bucket: string | null
          kpis_json: Json | null
          snapshot_date: string
          snapshot_id: string
          snapshot_json: Json
        }
        Insert: {
          created_at_utc?: string
          hour_bucket?: string | null
          kpis_json?: Json | null
          snapshot_date: string
          snapshot_id?: string
          snapshot_json: Json
        }
        Update: {
          created_at_utc?: string
          hour_bucket?: string | null
          kpis_json?: Json | null
          snapshot_date?: string
          snapshot_id?: string
          snapshot_json?: Json
        }
        Relationships: []
      }
      notifications_log: {
        Row: {
          canal: string
          created_at_utc: string | null
          doc_id: string
          error_message: string | null
          horodatage_utc: string
          notification_id: string
          patient_id: string | null
          payload_envoye: Json | null
          statut: string
        }
        Insert: {
          canal: string
          created_at_utc?: string | null
          doc_id: string
          error_message?: string | null
          horodatage_utc?: string
          notification_id?: string
          patient_id?: string | null
          payload_envoye?: Json | null
          statut: string
        }
        Update: {
          canal?: string
          created_at_utc?: string | null
          doc_id?: string
          error_message?: string | null
          horodatage_utc?: string
          notification_id?: string
          patient_id?: string | null
          payload_envoye?: Json | null
          statut?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_log_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["patient_id"]
          },
        ]
      }
      ocr_jobs: {
        Row: {
          completed_at: string | null
          confidence_score: number | null
          created_at: string
          duration_ms: number | null
          error_message: string | null
          id: string
          intake_id: string
          job_id: string
          page_count: number | null
          provider: string
          raw_response: Json | null
          retry_count: number | null
          started_at: string | null
          status: string
        }
        Insert: {
          completed_at?: string | null
          confidence_score?: number | null
          created_at?: string
          duration_ms?: number | null
          error_message?: string | null
          id?: string
          intake_id: string
          job_id: string
          page_count?: number | null
          provider?: string
          raw_response?: Json | null
          retry_count?: number | null
          started_at?: string | null
          status?: string
        }
        Update: {
          completed_at?: string | null
          confidence_score?: number | null
          created_at?: string
          duration_ms?: number | null
          error_message?: string | null
          id?: string
          intake_id?: string
          job_id?: string
          page_count?: number | null
          provider?: string
          raw_response?: Json | null
          retry_count?: number | null
          started_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "ocr_jobs_intake_id_fkey"
            columns: ["intake_id"]
            isOneToOne: false
            referencedRelation: "document_intake"
            referencedColumns: ["id"]
          },
        ]
      }
      ocr_payloads: {
        Row: {
          created_at_utc: string
          doc_id: string
          id: string
          payload_json: Json
          purged_at_utc: string | null
          retention_state: Database["public"]["Enums"]["retention_state"] | null
        }
        Insert: {
          created_at_utc?: string
          doc_id: string
          id?: string
          payload_json: Json
          purged_at_utc?: string | null
          retention_state?:
            | Database["public"]["Enums"]["retention_state"]
            | null
        }
        Update: {
          created_at_utc?: string
          doc_id?: string
          id?: string
          payload_json?: Json
          purged_at_utc?: string | null
          retention_state?:
            | Database["public"]["Enums"]["retention_state"]
            | null
        }
        Relationships: [
          {
            foreignKeyName: "ocr_payloads_doc_id_fkey"
            columns: ["doc_id"]
            isOneToOne: true
            referencedRelation: "ingestions"
            referencedColumns: ["doc_id"]
          },
        ]
      }
      ocr_usage_tracking: {
        Row: {
          cost_usd: number
          created_at_utc: string
          document_count: number
          free_tier_remaining: number
          id: string
          last_alert_threshold: number | null
          month_period: string
          provider: string
          updated_at_utc: string
        }
        Insert: {
          cost_usd?: number
          created_at_utc?: string
          document_count?: number
          free_tier_remaining?: number
          id?: string
          last_alert_threshold?: number | null
          month_period: string
          provider?: string
          updated_at_utc?: string
        }
        Update: {
          cost_usd?: number
          created_at_utc?: string
          document_count?: number
          free_tier_remaining?: number
          id?: string
          last_alert_threshold?: number | null
          month_period?: string
          provider?: string
          updated_at_utc?: string
        }
        Relationships: []
      }
      parsed_tests: {
        Row: {
          created_at_utc: string
          doc_id: string
          id: string
          purged_at_utc: string | null
          retention_state: Database["public"]["Enums"]["retention_state"] | null
          stats_json: Json | null
          tests_json: Json
        }
        Insert: {
          created_at_utc?: string
          doc_id: string
          id?: string
          purged_at_utc?: string | null
          retention_state?:
            | Database["public"]["Enums"]["retention_state"]
            | null
          stats_json?: Json | null
          tests_json: Json
        }
        Update: {
          created_at_utc?: string
          doc_id?: string
          id?: string
          purged_at_utc?: string | null
          retention_state?:
            | Database["public"]["Enums"]["retention_state"]
            | null
          stats_json?: Json | null
          tests_json?: Json
        }
        Relationships: [
          {
            foreignKeyName: "parsed_tests_doc_id_fkey"
            columns: ["doc_id"]
            isOneToOne: false
            referencedRelation: "ingestions"
            referencedColumns: ["doc_id"]
          },
        ]
      }
      parsing_results: {
        Row: {
          created_at: string
          error_message: string | null
          id: string
          intake_id: string
          low_confidence_count: number | null
          ocr_job_id: string | null
          parsed_at: string | null
          stats: Json | null
          status: string
          test_count: number | null
          tests_extracted: Json
        }
        Insert: {
          created_at?: string
          error_message?: string | null
          id?: string
          intake_id: string
          low_confidence_count?: number | null
          ocr_job_id?: string | null
          parsed_at?: string | null
          stats?: Json | null
          status?: string
          test_count?: number | null
          tests_extracted?: Json
        }
        Update: {
          created_at?: string
          error_message?: string | null
          id?: string
          intake_id?: string
          low_confidence_count?: number | null
          ocr_job_id?: string | null
          parsed_at?: string | null
          stats?: Json | null
          status?: string
          test_count?: number | null
          tests_extracted?: Json
        }
        Relationships: [
          {
            foreignKeyName: "parsing_results_intake_id_fkey"
            columns: ["intake_id"]
            isOneToOne: false
            referencedRelation: "document_intake"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "parsing_results_ocr_job_id_fkey"
            columns: ["ocr_job_id"]
            isOneToOne: false
            referencedRelation: "ocr_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      patient_messages: {
        Row: {
          categorized_instructions: Json | null
          created_at: string
          delivered_at: string | null
          delivery_channel: string | null
          delivery_status: string | null
          error_message: string | null
          id: string
          intake_id: string
          message_content: string
          message_type: string
          parsing_result_id: string | null
          sent_at: string | null
          urgency_evaluation_id: string | null
        }
        Insert: {
          categorized_instructions?: Json | null
          created_at?: string
          delivered_at?: string | null
          delivery_channel?: string | null
          delivery_status?: string | null
          error_message?: string | null
          id?: string
          intake_id: string
          message_content: string
          message_type?: string
          parsing_result_id?: string | null
          sent_at?: string | null
          urgency_evaluation_id?: string | null
        }
        Update: {
          categorized_instructions?: Json | null
          created_at?: string
          delivered_at?: string | null
          delivery_channel?: string | null
          delivery_status?: string | null
          error_message?: string | null
          id?: string
          intake_id?: string
          message_content?: string
          message_type?: string
          parsing_result_id?: string | null
          sent_at?: string | null
          urgency_evaluation_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "patient_messages_intake_id_fkey"
            columns: ["intake_id"]
            isOneToOne: false
            referencedRelation: "document_intake"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "patient_messages_parsing_result_id_fkey"
            columns: ["parsing_result_id"]
            isOneToOne: false
            referencedRelation: "parsing_results"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "patient_messages_urgency_evaluation_id_fkey"
            columns: ["urgency_evaluation_id"]
            isOneToOne: false
            referencedRelation: "urgency_evaluations"
            referencedColumns: ["id"]
          },
        ]
      }
      patients: {
        Row: {
          canal_prefere: string | null
          consentement_notification: boolean
          consentement_notification_history: Json | null
          created_at_utc: string
          doc_id: string | null
          email: string | null
          patient_id: string
          telephone: string | null
          updated_at_utc: string
        }
        Insert: {
          canal_prefere?: string | null
          consentement_notification?: boolean
          consentement_notification_history?: Json | null
          created_at_utc?: string
          doc_id?: string | null
          email?: string | null
          patient_id?: string
          telephone?: string | null
          updated_at_utc?: string
        }
        Update: {
          canal_prefere?: string | null
          consentement_notification?: boolean
          consentement_notification_history?: Json | null
          created_at_utc?: string
          doc_id?: string | null
          email?: string | null
          patient_id?: string
          telephone?: string | null
          updated_at_utc?: string
        }
        Relationships: []
      }
      pilot_kpis_daily: {
        Row: {
          anomalies: Json | null
          avg_confidence: number | null
          channel_stats: Json | null
          consignes_count_avg: number | null
          created_at_utc: string | null
          docs_processed: number
          latency_avg_ms: number | null
          latency_p95_ms: number | null
          metadata: Json | null
          no_pii_in_logs: boolean | null
          oracle_accuracy_consignes: number | null
          oracle_accuracy_tests: number | null
          pass_rate: number | null
          run_id: string | null
          snapshot_date: string
          snapshot_id: string
          urgence_match_rate: number | null
        }
        Insert: {
          anomalies?: Json | null
          avg_confidence?: number | null
          channel_stats?: Json | null
          consignes_count_avg?: number | null
          created_at_utc?: string | null
          docs_processed?: number
          latency_avg_ms?: number | null
          latency_p95_ms?: number | null
          metadata?: Json | null
          no_pii_in_logs?: boolean | null
          oracle_accuracy_consignes?: number | null
          oracle_accuracy_tests?: number | null
          pass_rate?: number | null
          run_id?: string | null
          snapshot_date: string
          snapshot_id?: string
          urgence_match_rate?: number | null
        }
        Update: {
          anomalies?: Json | null
          avg_confidence?: number | null
          channel_stats?: Json | null
          consignes_count_avg?: number | null
          created_at_utc?: string | null
          docs_processed?: number
          latency_avg_ms?: number | null
          latency_p95_ms?: number | null
          metadata?: Json | null
          no_pii_in_logs?: boolean | null
          oracle_accuracy_consignes?: number | null
          oracle_accuracy_tests?: number | null
          pass_rate?: number | null
          run_id?: string | null
          snapshot_date?: string
          snapshot_id?: string
          urgence_match_rate?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "pilot_kpis_daily_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "pilot_shadow_runs"
            referencedColumns: ["run_id"]
          },
        ]
      }
      pilot_oracles: {
        Row: {
          created_at_utc: string | null
          doc_id: string
          expected_consignes: Json
          expected_tests: Json
          expected_urgence: string | null
          metadata: Json | null
          oracle_id: string
        }
        Insert: {
          created_at_utc?: string | null
          doc_id: string
          expected_consignes?: Json
          expected_tests?: Json
          expected_urgence?: string | null
          metadata?: Json | null
          oracle_id?: string
        }
        Update: {
          created_at_utc?: string | null
          doc_id?: string
          expected_consignes?: Json
          expected_tests?: Json
          expected_urgence?: string | null
          metadata?: Json | null
          oracle_id?: string
        }
        Relationships: []
      }
      pilot_shadow_runs: {
        Row: {
          avg_confidence: number | null
          batch_size: number
          channel_stats: Json | null
          consignes_count_avg: number | null
          created_at_utc: string
          current_step: string | null
          docs_processing: Json | null
          environment: string | null
          executed_by: string | null
          failure_reasons: Json | null
          final_status: string | null
          finished_at: string | null
          frozen_dict_version: string | null
          frozen_rules_version: string | null
          frozen_sanitization_version: string | null
          go_no_go_criteria: Json | null
          latency_avg_ms: number | null
          latency_p95_ms: number | null
          metadata: Json | null
          no_pii_in_logs: boolean | null
          oracle_accuracy_consignes: number | null
          oracle_accuracy_tests: number | null
          oracle_details: Json | null
          oracle_provided: boolean | null
          pass_rate: number | null
          pilot_name: string
          progress_pct: number | null
          report_json: Json | null
          report_pdf_url: string | null
          run_id: string
          started_at: string
          updated_at_utc: string
        }
        Insert: {
          avg_confidence?: number | null
          batch_size: number
          channel_stats?: Json | null
          consignes_count_avg?: number | null
          created_at_utc?: string
          current_step?: string | null
          docs_processing?: Json | null
          environment?: string | null
          executed_by?: string | null
          failure_reasons?: Json | null
          final_status?: string | null
          finished_at?: string | null
          frozen_dict_version?: string | null
          frozen_rules_version?: string | null
          frozen_sanitization_version?: string | null
          go_no_go_criteria?: Json | null
          latency_avg_ms?: number | null
          latency_p95_ms?: number | null
          metadata?: Json | null
          no_pii_in_logs?: boolean | null
          oracle_accuracy_consignes?: number | null
          oracle_accuracy_tests?: number | null
          oracle_details?: Json | null
          oracle_provided?: boolean | null
          pass_rate?: number | null
          pilot_name: string
          progress_pct?: number | null
          report_json?: Json | null
          report_pdf_url?: string | null
          run_id?: string
          started_at?: string
          updated_at_utc?: string
        }
        Update: {
          avg_confidence?: number | null
          batch_size?: number
          channel_stats?: Json | null
          consignes_count_avg?: number | null
          created_at_utc?: string
          current_step?: string | null
          docs_processing?: Json | null
          environment?: string | null
          executed_by?: string | null
          failure_reasons?: Json | null
          final_status?: string | null
          finished_at?: string | null
          frozen_dict_version?: string | null
          frozen_rules_version?: string | null
          frozen_sanitization_version?: string | null
          go_no_go_criteria?: Json | null
          latency_avg_ms?: number | null
          latency_p95_ms?: number | null
          metadata?: Json | null
          no_pii_in_logs?: boolean | null
          oracle_accuracy_consignes?: number | null
          oracle_accuracy_tests?: number | null
          oracle_details?: Json | null
          oracle_provided?: boolean | null
          pass_rate?: number | null
          pilot_name?: string
          progress_pct?: number | null
          report_json?: Json | null
          report_pdf_url?: string | null
          run_id?: string
          started_at?: string
          updated_at_utc?: string
        }
        Relationships: []
      }
      pipeline_events: {
        Row: {
          _env: string | null
          _redactions: number | null
          _sanitized: boolean | null
          _ts: string | null
          created_at_utc: string
          doc_id: string
          error_message: string | null
          event_id: string
          payload_json: Json | null
          runtime_ms: number | null
          severity: string | null
          status: string
          step: string
        }
        Insert: {
          _env?: string | null
          _redactions?: number | null
          _sanitized?: boolean | null
          _ts?: string | null
          created_at_utc?: string
          doc_id: string
          error_message?: string | null
          event_id?: string
          payload_json?: Json | null
          runtime_ms?: number | null
          severity?: string | null
          status: string
          step: string
        }
        Update: {
          _env?: string | null
          _redactions?: number | null
          _sanitized?: boolean | null
          _ts?: string | null
          created_at_utc?: string
          doc_id?: string
          error_message?: string | null
          event_id?: string
          payload_json?: Json | null
          runtime_ms?: number | null
          severity?: string | null
          status?: string
          step?: string
        }
        Relationships: [
          {
            foreignKeyName: "pipeline_events_doc_id_fkey"
            columns: ["doc_id"]
            isOneToOne: false
            referencedRelation: "ingestions"
            referencedColumns: ["doc_id"]
          },
        ]
      }
      preprod_reports: {
        Row: {
          created_at_utc: string
          details_json: Json | null
          environment: string | null
          errors_json: Json | null
          failed_checks: number | null
          passed_checks: number | null
          report_id: string
          report_type: string
          score: number | null
          status: string
          total_checks: number | null
          warnings_count: number | null
        }
        Insert: {
          created_at_utc?: string
          details_json?: Json | null
          environment?: string | null
          errors_json?: Json | null
          failed_checks?: number | null
          passed_checks?: number | null
          report_id?: string
          report_type: string
          score?: number | null
          status: string
          total_checks?: number | null
          warnings_count?: number | null
        }
        Update: {
          created_at_utc?: string
          details_json?: Json | null
          environment?: string | null
          errors_json?: Json | null
          failed_checks?: number | null
          passed_checks?: number | null
          report_id?: string
          report_type?: string
          score?: number | null
          status?: string
          total_checks?: number | null
          warnings_count?: number | null
        }
        Relationships: []
      }
      preprod_runs: {
        Row: {
          confidence_global: number | null
          created_at_utc: string
          doc_id: string
          errors_json: Json | null
          message_generated: boolean | null
          metadata_json: Json | null
          nb_tests_extraits: number | null
          parsing_success: boolean | null
          pii_leak_detected: boolean | null
          pipeline_status: string | null
          run_id: string
          test_case_number: number
          urgence_niveau: string | null
        }
        Insert: {
          confidence_global?: number | null
          created_at_utc?: string
          doc_id: string
          errors_json?: Json | null
          message_generated?: boolean | null
          metadata_json?: Json | null
          nb_tests_extraits?: number | null
          parsing_success?: boolean | null
          pii_leak_detected?: boolean | null
          pipeline_status?: string | null
          run_id?: string
          test_case_number: number
          urgence_niveau?: string | null
        }
        Update: {
          confidence_global?: number | null
          created_at_utc?: string
          doc_id?: string
          errors_json?: Json | null
          message_generated?: boolean | null
          metadata_json?: Json | null
          nb_tests_extraits?: number | null
          parsing_success?: boolean | null
          pii_leak_detected?: boolean | null
          pipeline_status?: string | null
          run_id?: string
          test_case_number?: number
          urgence_niveau?: string | null
        }
        Relationships: []
      }
      preprod_test_cases: {
        Row: {
          active: boolean | null
          created_at_utc: string
          description: string | null
          doc_id: string | null
          expected_tests: number | null
          expected_urgence: string | null
          test_id: string
          test_number: number
        }
        Insert: {
          active?: boolean | null
          created_at_utc?: string
          description?: string | null
          doc_id?: string | null
          expected_tests?: number | null
          expected_urgence?: string | null
          test_id?: string
          test_number: number
        }
        Update: {
          active?: boolean | null
          created_at_utc?: string
          description?: string | null
          doc_id?: string | null
          expected_tests?: number | null
          expected_urgence?: string | null
          test_id?: string
          test_number?: number
        }
        Relationships: []
      }
      production_alerts: {
        Row: {
          acknowledged_at: string | null
          acknowledged_by: string | null
          alert_id: string
          alert_type: string
          created_at_utc: string
          message: string
          metadata_json: Json | null
          resolved_at: string | null
          severity: string
          status: string
        }
        Insert: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          alert_id?: string
          alert_type: string
          created_at_utc?: string
          message: string
          metadata_json?: Json | null
          resolved_at?: string | null
          severity: string
          status?: string
        }
        Update: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          alert_id?: string
          alert_type?: string
          created_at_utc?: string
          message?: string
          metadata_json?: Json | null
          resolved_at?: string | null
          severity?: string
          status?: string
        }
        Relationships: []
      }
      production_pilot_runs: {
        Row: {
          created_at_utc: string
          id: string
          pilot_lbm: string
          report_json: Json
          run_id: string
          status: string
          updated_at_utc: string | null
        }
        Insert: {
          created_at_utc?: string
          id?: string
          pilot_lbm: string
          report_json?: Json
          run_id: string
          status: string
          updated_at_utc?: string | null
        }
        Update: {
          created_at_utc?: string
          id?: string
          pilot_lbm?: string
          report_json?: Json
          run_id?: string
          status?: string
          updated_at_utc?: string | null
        }
        Relationships: []
      }
      profiles: {
        Row: {
          created_at: string
          email: string
          full_name: string | null
          id: string
          notification_email: boolean | null
          notification_pipeline_errors: boolean | null
          notification_urgence_u1: boolean | null
          notification_urgence_u2: boolean | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          email: string
          full_name?: string | null
          id: string
          notification_email?: boolean | null
          notification_pipeline_errors?: boolean | null
          notification_urgence_u1?: boolean | null
          notification_urgence_u2?: boolean | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          email?: string
          full_name?: string | null
          id?: string
          notification_email?: boolean | null
          notification_pipeline_errors?: boolean | null
          notification_urgence_u1?: boolean | null
          notification_urgence_u2?: boolean | null
          updated_at?: string
        }
        Relationships: []
      }
      qa_batch_reports: {
        Row: {
          avg_confidence: number | null
          avg_consignes_count: number | null
          avg_latency_ms: number | null
          avg_tests_extracted: number | null
          batch_name: string
          created_at_utc: string
          environment: string
          failed_docs: number
          finished_at_utc: string | null
          pii_sanitized_pct: number | null
          processed_docs: number
          report_id: string
          results_json: Json | null
          total_docs: number
          urgence_distribution: Json | null
        }
        Insert: {
          avg_confidence?: number | null
          avg_consignes_count?: number | null
          avg_latency_ms?: number | null
          avg_tests_extracted?: number | null
          batch_name: string
          created_at_utc?: string
          environment?: string
          failed_docs?: number
          finished_at_utc?: string | null
          pii_sanitized_pct?: number | null
          processed_docs?: number
          report_id?: string
          results_json?: Json | null
          total_docs?: number
          urgence_distribution?: Json | null
        }
        Update: {
          avg_confidence?: number | null
          avg_consignes_count?: number | null
          avg_latency_ms?: number | null
          avg_tests_extracted?: number | null
          batch_name?: string
          created_at_utc?: string
          environment?: string
          failed_docs?: number
          finished_at_utc?: string | null
          pii_sanitized_pct?: number | null
          processed_docs?: number
          report_id?: string
          results_json?: Json | null
          total_docs?: number
          urgence_distribution?: Json | null
        }
        Relationships: []
      }
      rate_limit_counters: {
        Row: {
          count: number
          expires_at: string
          id: string
          key: string
          window_start: string
        }
        Insert: {
          count?: number
          expires_at: string
          id?: string
          key: string
          window_start?: string
        }
        Update: {
          count?: number
          expires_at?: string
          id?: string
          key?: string
          window_start?: string
        }
        Relationships: []
      }
      realtime_ingestions: {
        Row: {
          confidence_global: number | null
          created_at_utc: string
          doc_id: string
          error_code: string | null
          error_message: string | null
          id: string
          metadata_json: Json | null
          runtime_ms: number | null
          source: string
          status: string
          step: string | null
          updated_at_utc: string
          urgence_niveau: string | null
        }
        Insert: {
          confidence_global?: number | null
          created_at_utc?: string
          doc_id: string
          error_code?: string | null
          error_message?: string | null
          id?: string
          metadata_json?: Json | null
          runtime_ms?: number | null
          source: string
          status: string
          step?: string | null
          updated_at_utc?: string
          urgence_niveau?: string | null
        }
        Update: {
          confidence_global?: number | null
          created_at_utc?: string
          doc_id?: string
          error_code?: string | null
          error_message?: string | null
          id?: string
          metadata_json?: Json | null
          runtime_ms?: number | null
          source?: string
          status?: string
          step?: string | null
          updated_at_utc?: string
          urgence_niveau?: string | null
        }
        Relationships: []
      }
      recovery_integrity_checksums: {
        Row: {
          checksum_sha256: string
          created_at_utc: string
          id: string
          metadata_json: Json | null
          snapshot_path: string
          snapshot_timestamp: string
          tables_included: string[]
        }
        Insert: {
          checksum_sha256: string
          created_at_utc?: string
          id?: string
          metadata_json?: Json | null
          snapshot_path: string
          snapshot_timestamp?: string
          tables_included: string[]
        }
        Update: {
          checksum_sha256?: string
          created_at_utc?: string
          id?: string
          metadata_json?: Json | null
          snapshot_path?: string
          snapshot_timestamp?: string
          tables_included?: string[]
        }
        Relationships: []
      }
      registre_rgpd: {
        Row: {
          base_legale: string
          created_at_utc: string
          dernier_update_utc: string
          donnees_traitees: Json
          duree_conservation: number
          finalite: string
          id: string
          mesures_techniques: Json
          sous_traitants: Json
          traitement: string
        }
        Insert: {
          base_legale: string
          created_at_utc?: string
          dernier_update_utc?: string
          donnees_traitees?: Json
          duree_conservation: number
          finalite: string
          id?: string
          mesures_techniques?: Json
          sous_traitants?: Json
          traitement: string
        }
        Update: {
          base_legale?: string
          created_at_utc?: string
          dernier_update_utc?: string
          donnees_traitees?: Json
          duree_conservation?: number
          finalite?: string
          id?: string
          mesures_techniques?: Json
          sous_traitants?: Json
          traitement?: string
        }
        Relationships: []
      }
      review_audit: {
        Row: {
          action_type: string
          after_json: Json | null
          audit_id: string
          before_json: Json | null
          doc_id: string
          field_name: string | null
          justification: string | null
          timestamp_utc: string
          user_id: string | null
        }
        Insert: {
          action_type: string
          after_json?: Json | null
          audit_id?: string
          before_json?: Json | null
          doc_id: string
          field_name?: string | null
          justification?: string | null
          timestamp_utc?: string
          user_id?: string | null
        }
        Update: {
          action_type?: string
          after_json?: Json | null
          audit_id?: string
          before_json?: Json | null
          doc_id?: string
          field_name?: string | null
          justification?: string | null
          timestamp_utc?: string
          user_id?: string | null
        }
        Relationships: []
      }
      review_drafts: {
        Row: {
          consignes_override: Json | null
          doc_id: string
          draft_id: string
          tests_json: Json
          updated_at_utc: string
          urgency_override: Json | null
          user_id: string | null
        }
        Insert: {
          consignes_override?: Json | null
          doc_id: string
          draft_id?: string
          tests_json?: Json
          updated_at_utc?: string
          urgency_override?: Json | null
          user_id?: string | null
        }
        Update: {
          consignes_override?: Json | null
          doc_id?: string
          draft_id?: string
          tests_json?: Json
          updated_at_utc?: string
          urgency_override?: Json | null
          user_id?: string | null
        }
        Relationships: []
      }
      rgpd_audit: {
        Row: {
          created_at: string
          doc_id: string | null
          executed_at: string
          executed_by: string | null
          id: string
          intake_id: string | null
          metadata: Json
          operation_type: string
          reason: string | null
          records_affected: number
          tables_affected: string[]
        }
        Insert: {
          created_at?: string
          doc_id?: string | null
          executed_at?: string
          executed_by?: string | null
          id?: string
          intake_id?: string | null
          metadata?: Json
          operation_type: string
          reason?: string | null
          records_affected?: number
          tables_affected?: string[]
        }
        Update: {
          created_at?: string
          doc_id?: string | null
          executed_at?: string
          executed_by?: string | null
          id?: string
          intake_id?: string | null
          metadata?: Json
          operation_type?: string
          reason?: string | null
          records_affected?: number
          tables_affected?: string[]
        }
        Relationships: []
      }
      roadmap_items: {
        Row: {
          assigned_to: string | null
          complexity: string | null
          created_at_utc: string
          dependencies: Json | null
          description: string | null
          estimated_date: string | null
          item_id: string
          linked_incidents: Json | null
          linked_runbook_items: Json | null
          notes: string | null
          phase: string
          phase_number: number
          priority: string
          progress_pct: number | null
          status: string
          title: string
          updated_at_utc: string
        }
        Insert: {
          assigned_to?: string | null
          complexity?: string | null
          created_at_utc?: string
          dependencies?: Json | null
          description?: string | null
          estimated_date?: string | null
          item_id?: string
          linked_incidents?: Json | null
          linked_runbook_items?: Json | null
          notes?: string | null
          phase: string
          phase_number: number
          priority: string
          progress_pct?: number | null
          status?: string
          title: string
          updated_at_utc?: string
        }
        Update: {
          assigned_to?: string | null
          complexity?: string | null
          created_at_utc?: string
          dependencies?: Json | null
          description?: string | null
          estimated_date?: string | null
          item_id?: string
          linked_incidents?: Json | null
          linked_runbook_items?: Json | null
          notes?: string | null
          phase?: string
          phase_number?: number
          priority?: string
          progress_pct?: number | null
          status?: string
          title?: string
          updated_at_utc?: string
        }
        Relationships: []
      }
      rules_outputs: {
        Row: {
          _sanitization_applied: boolean
          consignes_json: Json
          created_at_utc: string
          doc_id: string
          flags_json: Json
          id: string
          message_patient: string
          purged_at_utc: string | null
          retention_state: Database["public"]["Enums"]["retention_state"] | null
          urgence_json: Json
        }
        Insert: {
          _sanitization_applied?: boolean
          consignes_json: Json
          created_at_utc?: string
          doc_id: string
          flags_json?: Json
          id?: string
          message_patient: string
          purged_at_utc?: string | null
          retention_state?:
            | Database["public"]["Enums"]["retention_state"]
            | null
          urgence_json: Json
        }
        Update: {
          _sanitization_applied?: boolean
          consignes_json?: Json
          created_at_utc?: string
          doc_id?: string
          flags_json?: Json
          id?: string
          message_patient?: string
          purged_at_utc?: string | null
          retention_state?:
            | Database["public"]["Enums"]["retention_state"]
            | null
          urgence_json?: Json
        }
        Relationships: [
          {
            foreignKeyName: "rules_outputs_doc_id_fkey"
            columns: ["doc_id"]
            isOneToOne: false
            referencedRelation: "ingestions"
            referencedColumns: ["doc_id"]
          },
        ]
      }
      runbook_reports: {
        Row: {
          alerts_json: Json | null
          checks_performed: Json
          created_at_utc: string
          executed_by: string | null
          recommendations_json: Json | null
          report_id: string
          report_type: string
          results_json: Json
          status: string
        }
        Insert: {
          alerts_json?: Json | null
          checks_performed?: Json
          created_at_utc?: string
          executed_by?: string | null
          recommendations_json?: Json | null
          report_id?: string
          report_type: string
          results_json?: Json
          status: string
        }
        Update: {
          alerts_json?: Json | null
          checks_performed?: Json
          created_at_utc?: string
          executed_by?: string | null
          recommendations_json?: Json | null
          report_id?: string
          report_type?: string
          results_json?: Json
          status?: string
        }
        Relationships: []
      }
      shared_dossier_links: {
        Row: {
          access_count: number
          created_at_utc: string
          created_by: string | null
          doc_id: string
          expires_at_utc: string
          last_accessed_at: string | null
          link_id: string
          max_accesses: number | null
          metadata_json: Json | null
          revoked: boolean
          revoked_at_utc: string | null
          revoked_by: string | null
        }
        Insert: {
          access_count?: number
          created_at_utc?: string
          created_by?: string | null
          doc_id: string
          expires_at_utc: string
          last_accessed_at?: string | null
          link_id?: string
          max_accesses?: number | null
          metadata_json?: Json | null
          revoked?: boolean
          revoked_at_utc?: string | null
          revoked_by?: string | null
        }
        Update: {
          access_count?: number
          created_at_utc?: string
          created_by?: string | null
          doc_id?: string
          expires_at_utc?: string
          last_accessed_at?: string | null
          link_id?: string
          max_accesses?: number | null
          metadata_json?: Json | null
          revoked?: boolean
          revoked_at_utc?: string | null
          revoked_by?: string | null
        }
        Relationships: []
      }
      shared_link_access_log: {
        Row: {
          accessed_at: string
          id: string
          ip_address: unknown
          link_id: string | null
          metadata_json: Json | null
          user_agent: string | null
        }
        Insert: {
          accessed_at?: string
          id?: string
          ip_address?: unknown
          link_id?: string | null
          metadata_json?: Json | null
          user_agent?: string | null
        }
        Update: {
          accessed_at?: string
          id?: string
          ip_address?: unknown
          link_id?: string | null
          metadata_json?: Json | null
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "shared_link_access_log_link_id_fkey"
            columns: ["link_id"]
            isOneToOne: false
            referencedRelation: "shared_dossier_links"
            referencedColumns: ["link_id"]
          },
        ]
      }
      system_alerts: {
        Row: {
          alert_id: string
          alert_type: string
          created_at_utc: string
          doc_id: string | null
          message: string
          metadata: Json | null
          resolved: boolean | null
          severity: string
        }
        Insert: {
          alert_id?: string
          alert_type: string
          created_at_utc?: string
          doc_id?: string | null
          message: string
          metadata?: Json | null
          resolved?: boolean | null
          severity: string
        }
        Update: {
          alert_id?: string
          alert_type?: string
          created_at_utc?: string
          doc_id?: string | null
          message?: string
          metadata?: Json | null
          resolved?: boolean | null
          severity?: string
        }
        Relationships: []
      }
      system_config: {
        Row: {
          config_id: string
          config_key: string
          config_type: string
          config_value: string
          description: string | null
          environment: string
          updated_at_utc: string
          updated_by: string | null
        }
        Insert: {
          config_id?: string
          config_key: string
          config_type?: string
          config_value: string
          description?: string | null
          environment?: string
          updated_at_utc?: string
          updated_by?: string | null
        }
        Update: {
          config_id?: string
          config_key?: string
          config_type?: string
          config_value?: string
          description?: string | null
          environment?: string
          updated_at_utc?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      test_coverage_results: {
        Row: {
          created_at: string
          doc_id: string
          error_message: string | null
          processing_time_ms: number | null
          result_id: string
          run_id: string
          tests_detected: string[]
          tests_expected: string[]
          tests_missed: string[]
        }
        Insert: {
          created_at?: string
          doc_id: string
          error_message?: string | null
          processing_time_ms?: number | null
          result_id?: string
          run_id: string
          tests_detected?: string[]
          tests_expected?: string[]
          tests_missed?: string[]
        }
        Update: {
          created_at?: string
          doc_id?: string
          error_message?: string | null
          processing_time_ms?: number | null
          result_id?: string
          run_id?: string
          tests_detected?: string[]
          tests_expected?: string[]
          tests_missed?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "test_coverage_results_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "test_coverage_runs"
            referencedColumns: ["run_id"]
          },
        ]
      }
      test_coverage_runs: {
        Row: {
          checkpoint_data: Json | null
          completed_at: string | null
          created_at: string
          metadata_json: Json
          processed_prescriptions: number
          run_id: string
          started_at: string
          status: string
          total_prescriptions: number
          total_tests_detected: number
          total_tests_expected: number
          version: number
        }
        Insert: {
          checkpoint_data?: Json | null
          completed_at?: string | null
          created_at?: string
          metadata_json?: Json
          processed_prescriptions?: number
          run_id?: string
          started_at?: string
          status?: string
          total_prescriptions?: number
          total_tests_detected?: number
          total_tests_expected?: number
          version?: number
        }
        Update: {
          checkpoint_data?: Json | null
          completed_at?: string | null
          created_at?: string
          metadata_json?: Json
          processed_prescriptions?: number
          run_id?: string
          started_at?: string
          status?: string
          total_prescriptions?: number
          total_tests_detected?: number
          total_tests_expected?: number
          version?: number
        }
        Relationships: []
      }
      urgency_evaluations: {
        Row: {
          created_at: string
          deadline_hours: number | null
          evaluated_at: string
          id: string
          intake_id: string
          matched_rules: Json | null
          parsing_result_id: string | null
          reason: string | null
          urgency_level: string
          urgency_score: number | null
        }
        Insert: {
          created_at?: string
          deadline_hours?: number | null
          evaluated_at?: string
          id?: string
          intake_id: string
          matched_rules?: Json | null
          parsing_result_id?: string | null
          reason?: string | null
          urgency_level: string
          urgency_score?: number | null
        }
        Update: {
          created_at?: string
          deadline_hours?: number | null
          evaluated_at?: string
          id?: string
          intake_id?: string
          matched_rules?: Json | null
          parsing_result_id?: string | null
          reason?: string | null
          urgency_level?: string
          urgency_score?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "urgency_evaluations_intake_id_fkey"
            columns: ["intake_id"]
            isOneToOne: false
            referencedRelation: "document_intake"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "urgency_evaluations_parsing_result_id_fkey"
            columns: ["parsing_result_id"]
            isOneToOne: false
            referencedRelation: "parsing_results"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          created_at_utc: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          created_at_utc?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at_utc?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      validation_logs: {
        Row: {
          created_at_utc: string
          status: string
          validation_id: string
          validation_report: Json
          validation_type: string
        }
        Insert: {
          created_at_utc?: string
          status: string
          validation_id?: string
          validation_report?: Json
          validation_type: string
        }
        Update: {
          created_at_utc?: string
          status?: string
          validation_id?: string
          validation_report?: Json
          validation_type?: string
        }
        Relationships: []
      }
    }
    Views: {
      audit_logs_view: {
        Row: {
          action: string | null
          actor_user_id: string | null
          created_at_utc: string | null
          details_json: Json | null
          doc_id: string | null
          duration_ms: number | null
          event: string | null
          ip_address: unknown
          success: boolean | null
        }
        Insert: {
          action?: string | null
          actor_user_id?: string | null
          created_at_utc?: string | null
          details_json?: Json | null
          doc_id?: string | null
          duration_ms?: number | null
          event?: string | null
          ip_address?: unknown
          success?: boolean | null
        }
        Update: {
          action?: string | null
          actor_user_id?: string | null
          created_at_utc?: string | null
          details_json?: Json | null
          doc_id?: string | null
          duration_ms?: number | null
          event?: string | null
          ip_address?: unknown
          success?: boolean | null
        }
        Relationships: []
      }
      audit_reports_view: {
        Row: {
          created_at_utc: string | null
          date_execution: string | null
          points_faibles: Json | null
          points_forts: Json | null
          report_id: string | null
          score: number | null
        }
        Insert: {
          created_at_utc?: string | null
          date_execution?: string | null
          points_faibles?: Json | null
          points_forts?: Json | null
          report_id?: string | null
          score?: number | null
        }
        Update: {
          created_at_utc?: string | null
          date_execution?: string | null
          points_faibles?: Json | null
          points_forts?: Json | null
          report_id?: string | null
          score?: number | null
        }
        Relationships: []
      }
      cron_job_runs_view: {
        Row: {
          command: string | null
          database: string | null
          duration: unknown
          end_time: string | null
          job_pid: number | null
          jobid: number | null
          return_message: string | null
          runid: number | null
          start_time: string | null
          status: string | null
          username: string | null
        }
        Insert: {
          command?: string | null
          database?: string | null
          duration?: never
          end_time?: string | null
          job_pid?: number | null
          jobid?: number | null
          return_message?: string | null
          runid?: number | null
          start_time?: string | null
          status?: string | null
          username?: string | null
        }
        Update: {
          command?: string | null
          database?: string | null
          duration?: never
          end_time?: string | null
          job_pid?: number | null
          jobid?: number | null
          return_message?: string | null
          runid?: number | null
          start_time?: string | null
          status?: string | null
          username?: string | null
        }
        Relationships: []
      }
      cron_jobs_view: {
        Row: {
          active: boolean | null
          command: string | null
          database: string | null
          jobid: number | null
          jobname: string | null
          nodename: string | null
          nodeport: number | null
          schedule: string | null
          username: string | null
        }
        Insert: {
          active?: boolean | null
          command?: string | null
          database?: string | null
          jobid?: number | null
          jobname?: string | null
          nodename?: string | null
          nodeport?: number | null
          schedule?: string | null
          username?: string | null
        }
        Update: {
          active?: boolean | null
          command?: string | null
          database?: string | null
          jobid?: number | null
          jobname?: string | null
          nodename?: string | null
          nodeport?: number | null
          schedule?: string | null
          username?: string | null
        }
        Relationships: []
      }
      hds_kpis_ocr_summary: {
        Row: {
          cost_usd: number | null
          document_count: number | null
          free_tier_remaining: number | null
          last_alert_threshold: number | null
          month_period: string | null
          provider: string | null
          status: string | null
          updated_at_utc: string | null
          usage_percentage: number | null
        }
        Insert: {
          cost_usd?: number | null
          document_count?: number | null
          free_tier_remaining?: number | null
          last_alert_threshold?: number | null
          month_period?: string | null
          provider?: string | null
          status?: never
          updated_at_utc?: string | null
          usage_percentage?: never
        }
        Update: {
          cost_usd?: number | null
          document_count?: number | null
          free_tier_remaining?: number | null
          last_alert_threshold?: number | null
          month_period?: string | null
          provider?: string | null
          status?: never
          updated_at_utc?: string | null
          usage_percentage?: never
        }
        Relationships: []
      }
      realtime_kpis: {
        Row: {
          avg_confidence_global: number | null
          avg_low_confidence: number | null
          avg_tests_extraits: number | null
          avg_total_runtime_ms: number | null
          max_confidence: number | null
          median_confidence: number | null
          min_confidence: number | null
          pipeline_failed: number | null
          pipeline_success: number | null
          total_documents: number | null
          total_dossiers_patient: number | null
          urgence_u0_count: number | null
          urgence_u1_count: number | null
          urgence_u2_count: number | null
          urgence_u3_count: number | null
        }
        Relationships: []
      }
      realtime_kpis_extended: {
        Row: {
          avg_confidence_global: number | null
          avg_total_runtime_ms: number | null
          max_confidence: number | null
          median_confidence: number | null
          min_confidence: number | null
          p95_runtime_ms: number | null
          p99_runtime_ms: number | null
          pipeline_failed: number | null
          pipeline_success: number | null
          sanitization_rate_pct: number | null
          sanitized_logs_count: number | null
          total_documents: number | null
          total_dossiers: number | null
          total_redactions: number | null
          urgence_u0_count: number | null
          urgence_u1_count: number | null
          urgence_u2_count: number | null
          urgence_u3_count: number | null
        }
        Relationships: []
      }
      realtime_kpis_v2: {
        Row: {
          avg_confidence_global: number | null
          avg_low_confidence: number | null
          avg_tests_extraits: number | null
          avg_total_runtime_ms: number | null
          max_confidence: number | null
          median_confidence: number | null
          min_confidence: number | null
          p95_runtime_ms: number | null
          pipeline_failed: number | null
          pipeline_success: number | null
          pipeline_timeout_rate: number | null
          timeout_count: number | null
          total_documents: number | null
          total_dossiers_patient: number | null
          total_runs: number | null
          urgence_u0_count: number | null
          urgence_u1_count: number | null
          urgence_u2_count: number | null
          urgence_u3_count: number | null
        }
        Relationships: []
      }
    }
    Functions: {
      anonymize_pii: { Args: { _intake_id: string }; Returns: Json }
      calculate_config_hash: { Args: { snapshot: Json }; Returns: string }
      calculate_kpis: {
        Args: { end_date: string; start_date: string }
        Returns: Json
      }
      check_rate_limit: {
        Args: { _key: string; _limit: number; _window_seconds?: number }
        Returns: boolean
      }
      check_rls_status: {
        Args: never
        Returns: {
          policies_count: number
          rls_enabled: boolean
          rls_forced: boolean
          schemaname: string
          tablename: string
        }[]
      }
      cleanup_old_alerts: { Args: never; Returns: number }
      cleanup_old_audit_logs: { Args: never; Returns: undefined }
      cleanup_old_realtime_ingestions: { Args: never; Returns: undefined }
      current_role: {
        Args: never
        Returns: Database["public"]["Enums"]["app_role"]
      }
      get_audit_sanitization_rate: {
        Args: { days_back?: number }
        Returns: {
          avg_redactions_per_log: number
          sanitization_rate: number
          sanitized_logs: number
          total_logs: number
          total_redactions: number
        }[]
      }
      get_ocr_cost_summary: {
        Args: never
        Returns: {
          alerts_active: number
          cost_usd: number
          current_month: string
          documents_used: number
          free_remaining: number
          status: string
          usage_pct: number
        }[]
      }
      get_pipeline_stats: {
        Args: { last_n_docs?: number }
        Returns: {
          avg_runtime_ms: number
          critical_urgency_count: number
          low_confidence_rate: number
          success_rate: number
          total_docs: number
        }[]
      }
      grant_role: {
        Args: {
          grant_reason?: string
          target_role: Database["public"]["Enums"]["app_role"]
          target_user_id: string
        }
        Returns: undefined
      }
      has_document_access: {
        Args: { _doc_id: string; _required_access?: string; _user_id: string }
        Returns: boolean
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_shared_link_valid: { Args: { _link_id: string }; Returns: boolean }
      purge_old_data_30d: { Args: never; Returns: Json }
      purge_old_data_7d: { Args: never; Returns: Json }
      revoke_role: { Args: { target_user_id: string }; Returns: undefined }
      toggle_cron_job: {
        Args: { job_id: number; should_activate: boolean }
        Returns: Json
      }
      trigger_cron_job: { Args: { job_id: number }; Returns: Json }
    }
    Enums: {
      app_role:
        | "admin"
        | "viewer_kpis"
        | "user"
        | "reviewer"
        | "operator"
        | "practitioner"
        | "viewer"
        | "patient"
      retention_state: "LIVE" | "PURGED" | "ANONYMIZED"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: [
        "admin",
        "viewer_kpis",
        "user",
        "reviewer",
        "operator",
        "practitioner",
        "viewer",
        "patient",
      ],
      retention_state: ["LIVE", "PURGED", "ANONYMIZED"],
    },
  },
} as const
