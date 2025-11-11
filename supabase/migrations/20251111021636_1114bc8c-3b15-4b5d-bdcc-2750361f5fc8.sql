-- Add notification preference columns to profiles table
ALTER TABLE public.profiles 
  ADD COLUMN IF NOT EXISTS notification_urgence_u1 BOOLEAN DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS notification_urgence_u2 BOOLEAN DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS notification_pipeline_errors BOOLEAN DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS notification_email BOOLEAN DEFAULT TRUE;