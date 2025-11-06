-- Create roadmap_items table for product roadmap
CREATE TABLE public.roadmap_items (
  item_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  phase TEXT NOT NULL, -- 'PHASE_1_RELIABILITY', 'PHASE_2_PATIENT', 'PHASE_3_OPERATOR', 'PHASE_4_SECURITY', 'PHASE_5_INTEGRATIONS'
  phase_number INTEGER NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'BACKLOG', -- 'BACKLOG', 'IN_PROGRESS', 'TESTING', 'DONE', 'BLOCKED'
  priority TEXT NOT NULL, -- 'MUST_HAVE', 'SHOULD_HAVE', 'COULD_HAVE', 'WONT_HAVE'
  estimated_date DATE,
  complexity TEXT, -- 'LOW', 'MEDIUM', 'HIGH'
  dependencies JSONB DEFAULT '[]'::jsonb,
  linked_incidents JSONB DEFAULT '[]'::jsonb,
  linked_runbook_items JSONB DEFAULT '[]'::jsonb,
  progress_pct INTEGER DEFAULT 0,
  assigned_to TEXT,
  notes TEXT,
  created_at_utc TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at_utc TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.roadmap_items ENABLE ROW LEVEL SECURITY;

-- Everyone can read roadmap
CREATE POLICY "Everyone can read roadmap_items"
ON public.roadmap_items
FOR SELECT
TO authenticated
USING (true);

-- Admin can manage roadmap
CREATE POLICY "Admin can manage roadmap_items"
ON public.roadmap_items
FOR ALL
TO authenticated
USING (has_role(auth.uid(), 'admin'::app_role))
WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

-- Create indexes
CREATE INDEX idx_roadmap_phase_status ON public.roadmap_items(phase, status);
CREATE INDEX idx_roadmap_priority ON public.roadmap_items(priority);
CREATE INDEX idx_roadmap_estimated_date ON public.roadmap_items(estimated_date);