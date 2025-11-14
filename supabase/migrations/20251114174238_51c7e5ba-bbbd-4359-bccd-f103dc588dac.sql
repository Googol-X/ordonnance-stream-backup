-- ============================================================
-- CANONICAL DOCUMENT INTAKE MODEL - CORE TABLES
-- ============================================================

-- Main document intake tracking table
CREATE TABLE IF NOT EXISTS public.document_intake (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    intake_id TEXT NOT NULL UNIQUE,
    source_type TEXT NOT NULL, -- 'email', 'whatsapp', 'scanner', 'upload'
    source_metadata JSONB DEFAULT '{}'::jsonb,
    received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    status TEXT NOT NULL DEFAULT 'RECEIVED', -- 'RECEIVED', 'PROCESSING', 'COMPLETED', 'FAILED'
    patient_id UUID,
    storage_uri TEXT NOT NULL,
    file_size_bytes BIGINT,
    mime_type TEXT,
    original_filename TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMPTZ,
    error_details JSONB
);

CREATE INDEX idx_document_intake_status ON public.document_intake(status);
CREATE INDEX idx_document_intake_received_at ON public.document_intake(received_at DESC);
CREATE INDEX idx_document_intake_patient_id ON public.document_intake(patient_id) WHERE patient_id IS NOT NULL;
CREATE INDEX idx_document_intake_source_type ON public.document_intake(source_type);

-- OCR processing jobs
CREATE TABLE IF NOT EXISTS public.ocr_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    intake_id UUID NOT NULL REFERENCES public.document_intake(id) ON DELETE CASCADE,
    job_id TEXT NOT NULL UNIQUE,
    provider TEXT NOT NULL DEFAULT 'google', -- 'google', 'mock'
    status TEXT NOT NULL DEFAULT 'PENDING', -- 'PENDING', 'PROCESSING', 'COMPLETED', 'FAILED'
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    duration_ms INTEGER,
    page_count INTEGER,
    confidence_score NUMERIC(5,4),
    raw_response JSONB,
    error_message TEXT,
    retry_count INTEGER DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_ocr_jobs_intake_id ON public.ocr_jobs(intake_id);
CREATE INDEX idx_ocr_jobs_status ON public.ocr_jobs(status);
CREATE INDEX idx_ocr_jobs_created_at ON public.ocr_jobs(created_at DESC);

-- Parsed test results
CREATE TABLE IF NOT EXISTS public.parsing_results (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    intake_id UUID NOT NULL REFERENCES public.document_intake(id) ON DELETE CASCADE,
    ocr_job_id UUID REFERENCES public.ocr_jobs(id) ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'PENDING', -- 'PENDING', 'COMPLETED', 'FAILED'
    tests_extracted JSONB NOT NULL DEFAULT '[]'::jsonb,
    test_count INTEGER DEFAULT 0,
    low_confidence_count INTEGER DEFAULT 0,
    stats JSONB DEFAULT '{}'::jsonb,
    parsed_at TIMESTAMPTZ,
    error_message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_parsing_results_intake_id ON public.parsing_results(intake_id);
CREATE INDEX idx_parsing_results_status ON public.parsing_results(status);
CREATE INDEX idx_parsing_results_test_count ON public.parsing_results(test_count);

-- Urgency evaluations
CREATE TABLE IF NOT EXISTS public.urgency_evaluations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    intake_id UUID NOT NULL REFERENCES public.document_intake(id) ON DELETE CASCADE,
    parsing_result_id UUID REFERENCES public.parsing_results(id) ON DELETE SET NULL,
    urgency_level TEXT NOT NULL, -- 'U0', 'U1', 'U2', 'U3'
    urgency_score INTEGER DEFAULT 0,
    deadline_hours INTEGER,
    reason TEXT,
    matched_rules JSONB DEFAULT '[]'::jsonb,
    evaluated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_urgency_evaluations_intake_id ON public.urgency_evaluations(intake_id);
CREATE INDEX idx_urgency_evaluations_urgency_level ON public.urgency_evaluations(urgency_level);
CREATE INDEX idx_urgency_evaluations_evaluated_at ON public.urgency_evaluations(evaluated_at DESC);

-- Patient messages
CREATE TABLE IF NOT EXISTS public.patient_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    intake_id UUID NOT NULL REFERENCES public.document_intake(id) ON DELETE CASCADE,
    parsing_result_id UUID REFERENCES public.parsing_results(id) ON DELETE SET NULL,
    urgency_evaluation_id UUID REFERENCES public.urgency_evaluations(id) ON DELETE SET NULL,
    message_type TEXT NOT NULL DEFAULT 'instructions', -- 'instructions', 'urgency_alert', 'confirmation'
    message_content TEXT NOT NULL,
    categorized_instructions JSONB DEFAULT '{}'::jsonb, -- {jeun: [], restrictions: [], timing: [], transport: [], autres: []}
    delivery_channel TEXT, -- 'email', 'sms', 'whatsapp'
    delivery_status TEXT DEFAULT 'PENDING', -- 'PENDING', 'SENT', 'DELIVERED', 'FAILED'
    sent_at TIMESTAMPTZ,
    delivered_at TIMESTAMPTZ,
    error_message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_patient_messages_intake_id ON public.patient_messages(intake_id);
CREATE INDEX idx_patient_messages_delivery_status ON public.patient_messages(delivery_status);
CREATE INDEX idx_patient_messages_message_type ON public.patient_messages(message_type);
CREATE INDEX idx_patient_messages_created_at ON public.patient_messages(created_at DESC);

-- Trigger to update updated_at on document_intake
CREATE OR REPLACE FUNCTION update_document_intake_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trigger_update_document_intake_updated_at
    BEFORE UPDATE ON public.document_intake
    FOR EACH ROW
    EXECUTE FUNCTION update_document_intake_updated_at();