-- Migration 005: AI File Analysis Center, Advanced Token/Cost Analytics, and Mobile Sync Prep
-- Non-destructive incremental schema additions with RLS isolation.

ALTER TABLE public.usage_logs
  ADD COLUMN IF NOT EXISTS input_tokens INTEGER,
  ADD COLUMN IF NOT EXISTS output_tokens INTEGER,
  ADD COLUMN IF NOT EXISTS estimated_cost_usd NUMERIC(12, 6),
  ADD COLUMN IF NOT EXISTS cost_source TEXT NOT NULL DEFAULT 'unavailable';

ALTER TABLE public.chat_messages
  ADD COLUMN IF NOT EXISTS attachment_ids JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.devices
  ADD COLUMN IF NOT EXISTS app_version TEXT,
  ADD COLUMN IF NOT EXISTS device_token_hash TEXT;

CREATE TABLE IF NOT EXISTS public.uploaded_files (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  filename TEXT NOT NULL,
  file_ext TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  sha256_hash TEXT NOT NULL,
  extracted_text TEXT NOT NULL DEFAULT '',
  summary_preview TEXT,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  image_b64 TEXT,
  retention_days INTEGER NOT NULL DEFAULT 30,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_uploaded_files_user_created
  ON public.uploaded_files(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.file_analyses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  file_id UUID NOT NULL REFERENCES public.uploaded_files(id) ON DELETE CASCADE,
  provider_id UUID REFERENCES public.ai_providers(id) ON DELETE SET NULL,
  model_identifier TEXT,
  prompt TEXT NOT NULL,
  response TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'completed',
  latency_ms INTEGER,
  usage_metadata JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_file_analyses_file_created
  ON public.file_analyses(file_id, created_at DESC);

ALTER TABLE public.uploaded_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.file_analyses ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'uploaded_files' AND policyname = 'uploaded_files_owner_all'
  ) THEN
    CREATE POLICY "uploaded_files_owner_all" ON public.uploaded_files
      FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'file_analyses' AND policyname = 'file_analyses_owner_all'
  ) THEN
    CREATE POLICY "file_analyses_owner_all" ON public.file_analyses
      FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_uploaded_files_updated_at') THEN
    CREATE TRIGGER trg_uploaded_files_updated_at
    BEFORE UPDATE ON public.uploaded_files
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
  END IF;
END $$;
