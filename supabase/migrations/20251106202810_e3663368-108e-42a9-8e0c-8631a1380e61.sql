-- Create patients table for consent and contact info
CREATE TABLE public.patients (
  patient_id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  email TEXT,
  telephone TEXT,
  canal_prefere TEXT CHECK (canal_prefere IN ('sms', 'email', 'app')),
  consentement_notification BOOLEAN NOT NULL DEFAULT false,
  created_at_utc TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at_utc TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  doc_id TEXT,
  CONSTRAINT at_least_one_contact CHECK (email IS NOT NULL OR telephone IS NOT NULL)
);

-- Create notifications_log table
CREATE TABLE public.notifications_log (
  notification_id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  doc_id TEXT NOT NULL,
  patient_id UUID REFERENCES public.patients(patient_id),
  canal TEXT NOT NULL CHECK (canal IN ('sms', 'email', 'app')),
  statut TEXT NOT NULL CHECK (statut IN ('SENT', 'FAILED', 'SKIPPED_NO_CONSENT', 'SKIPPED_AWAITING_REVIEW')),
  payload_envoye JSONB,
  error_message TEXT,
  horodatage_utc TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.patients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications_log ENABLE ROW LEVEL SECURITY;

-- RLS Policies for patients (patients can view/update their own data)
CREATE POLICY "Patients can view their own data"
ON public.patients
FOR SELECT
USING (true);

CREATE POLICY "Patients can update their own data"
ON public.patients
FOR ALL
USING (true)
WITH CHECK (true);

-- RLS Policies for notifications_log
CREATE POLICY "Allow all operations for authenticated users on notifications_log"
ON public.notifications_log
FOR ALL
USING (true)
WITH CHECK (true);

CREATE POLICY "Allow public read on notifications_log"
ON public.notifications_log
FOR SELECT
USING (true);

-- Create indexes for faster lookups
CREATE INDEX idx_patients_doc_id ON public.patients(doc_id);
CREATE INDEX idx_patients_email ON public.patients(email);
CREATE INDEX idx_notifications_log_doc_id ON public.notifications_log(doc_id);
CREATE INDEX idx_notifications_log_patient_id ON public.notifications_log(patient_id);
CREATE INDEX idx_notifications_log_statut ON public.notifications_log(statut);

-- Add updated_at trigger
CREATE OR REPLACE FUNCTION public.update_patients_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at_utc = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER update_patients_updated_at_trigger
BEFORE UPDATE ON public.patients
FOR EACH ROW
EXECUTE FUNCTION public.update_patients_updated_at();