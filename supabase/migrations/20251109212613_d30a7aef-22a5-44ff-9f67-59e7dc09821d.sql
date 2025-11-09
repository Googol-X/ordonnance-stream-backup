-- Enable realtime for audit_logs table
ALTER TABLE public.audit_logs REPLICA IDENTITY FULL;

-- Add the table to the supabase_realtime publication if not already present
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 
        FROM pg_publication_tables 
        WHERE pubname = 'supabase_realtime' 
        AND tablename = 'audit_logs'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.audit_logs;
    END IF;
END $$;