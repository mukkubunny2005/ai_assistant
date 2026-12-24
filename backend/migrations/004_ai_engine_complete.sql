-- AI Controller – Complete AI Engine Integration
-- Migration 004: Multi-Provider Registry, Key-Specific Model Access,
-- Playground Sessions & Messages, AI Configuration Hierarchy, and Usage/Error Tracking
-- Safe & non-destructive: preserves all existing tables and rows.

-- 1. Broaden provider_type check constraint for all 14+ providers & future admin-registered providers
ALTER TABLE public.ai_providers
  DROP CONSTRAINT IF EXISTS ai_providers_provider_type_check;

ALTER TABLE public.ai_providers
  ADD CONSTRAINT ai_providers_provider_type_check
  CHECK (char_length(provider_type) BETWEEN 1 AND 64);

-- 2. Extend api_credentials with usage, error summary, and last_used_at
ALTER TABLE public.api_credentials
  ADD COLUMN IF NOT EXISTS last_used_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS last_error_summary TEXT,
  ADD COLUMN IF NOT EXISTS usage_count INTEGER NOT NULL DEFAULT 0;

-- 3. Extend ai_models with discovery tracking & key reference
ALTER TABLE public.ai_models
  ADD COLUMN IF NOT EXISTS discovered_by_credential_id UUID REFERENCES public.api_credentials(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS last_discovered_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS last_error_summary TEXT;

-- 4. api_key_model_access (per-key model availability mapping)
CREATE TABLE IF NOT EXISTS public.api_key_model_access (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider_id UUID NOT NULL REFERENCES public.ai_providers(id) ON DELETE CASCADE,
  credential_id UUID NOT NULL REFERENCES public.api_credentials(id) ON DELETE CASCADE,
  model_id UUID NOT NULL REFERENCES public.ai_models(id) ON DELETE CASCADE,
  is_accessible BOOLEAN NOT NULL DEFAULT true,
  last_discovered_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_tested_at TIMESTAMPTZ,
  last_error_summary TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_api_key_model_access UNIQUE (credential_id, model_id)
);
CREATE INDEX IF NOT EXISTS idx_key_model_access_cred ON public.api_key_model_access(credential_id, is_accessible);
CREATE INDEX IF NOT EXISTS idx_key_model_access_model ON public.api_key_model_access(model_id);

-- 5. Extend app_settings (AI Configuration hierarchy: Provider -> API Key -> Model)
ALTER TABLE public.app_settings
  ADD COLUMN IF NOT EXISTS default_credential_id UUID REFERENCES public.api_credentials(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS fallback_credential_id UUID REFERENCES public.api_credentials(id) ON DELETE SET NULL;

-- 6. model_test_sessions & model_test_messages (dedicated API Playground chat workspace)
CREATE TABLE IF NOT EXISTS public.model_test_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT 'Playground Test Session',
  provider_id UUID REFERENCES public.ai_providers(id) ON DELETE SET NULL,
  credential_id UUID REFERENCES public.api_credentials(id) ON DELETE SET NULL,
  model_id UUID REFERENCES public.ai_models(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_model_test_sessions_user ON public.model_test_sessions(user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS public.model_test_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  session_id UUID NOT NULL REFERENCES public.model_test_sessions(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
  content TEXT NOT NULL DEFAULT '',
  provider_id UUID REFERENCES public.ai_providers(id) ON DELETE SET NULL,
  credential_id UUID REFERENCES public.api_credentials(id) ON DELETE SET NULL,
  model_identifier TEXT,
  status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'error')),
  latency_ms INTEGER,
  usage_metadata JSONB,
  usage_source TEXT NOT NULL DEFAULT 'unavailable' CHECK (usage_source IN ('provider_reported', 'unavailable')),
  error_category TEXT,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_model_test_messages_session ON public.model_test_messages(session_id, created_at ASC);

-- 7. Extend usage_logs & provider_test_logs for credential attribution & error logs
ALTER TABLE public.usage_logs
  ADD COLUMN IF NOT EXISTS credential_id UUID REFERENCES public.api_credentials(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS error_summary TEXT;

ALTER TABLE public.provider_test_logs
  ADD COLUMN IF NOT EXISTS credential_id UUID REFERENCES public.api_credentials(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS response_preview TEXT,
  ADD COLUMN IF NOT EXISTS usage_metadata JSONB;

-- 8. Row Level Security policies on new AI Engine tables
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'api_key_model_access', 'model_test_sessions', 'model_test_messages'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I_select_own ON public.%I;', tbl, tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I_insert_own ON public.%I;', tbl, tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I_update_own ON public.%I;', tbl, tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I_delete_own ON public.%I;', tbl, tbl);

    EXECUTE format(
      'CREATE POLICY %I_select_own ON public.%I FOR SELECT USING (auth.uid() = user_id);',
      tbl, tbl
    );
    EXECUTE format(
      'CREATE POLICY %I_insert_own ON public.%I FOR INSERT WITH CHECK (auth.uid() = user_id);',
      tbl, tbl
    );
    EXECUTE format(
      'CREATE POLICY %I_update_own ON public.%I FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);',
      tbl, tbl
    );
    EXECUTE format(
      'CREATE POLICY %I_delete_own ON public.%I FOR DELETE USING (auth.uid() = user_id);',
      tbl, tbl
    );
  END LOOP;
END $$;

-- 9. Updated-at triggers
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['api_key_model_access', 'model_test_sessions']
  LOOP
    EXECUTE format(
      'DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I;
       CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I
       FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();',
      tbl, tbl, tbl, tbl
    );
  END LOOP;
END $$;
