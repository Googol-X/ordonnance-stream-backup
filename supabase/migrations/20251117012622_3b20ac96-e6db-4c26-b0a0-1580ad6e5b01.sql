-- Add version field for optimistic locking on test_coverage_runs
ALTER TABLE test_coverage_runs
ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1;

-- Add checkpoint field for fault tolerance
ALTER TABLE test_coverage_runs
ADD COLUMN IF NOT EXISTS checkpoint_data jsonb DEFAULT '{}'::jsonb;

-- Add index for faster polling queries
CREATE INDEX IF NOT EXISTS idx_test_coverage_runs_status ON test_coverage_runs(status);

-- Update existing runs to have version 1
UPDATE test_coverage_runs SET version = 1 WHERE version IS NULL;

COMMENT ON COLUMN test_coverage_runs.version IS 'Version for optimistic locking to prevent race conditions';
COMMENT ON COLUMN test_coverage_runs.checkpoint_data IS 'Checkpoint data for resuming failed batches';