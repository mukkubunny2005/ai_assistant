-- AI Controller – Web Control Center & Platform
-- Migration 003: Multi-Tenant Subscriptions, Free Trial Engine, Payments,
-- User Memory, Usage Tracking, Admin Controls, and Admin Audit Logs
-- Safe & non-destructive: preserves all existing tables and data.

-- 1. Extend profiles with role, account_status, suspension metadata, and activity timestamp
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  ADD COLUMN IF NOT EXISTS account_status TEXT NOT NULL DEFAULT 'active' CHECK (account_status IN ('active', 'suspended')),
  ADD COLUMN IF NOT EXISTS suspended_reason TEXT,
  ADD COLUMN IF NOT EXISTS last_active_at TIMESTAMPTZ;

-- 2. Extend ai_providers & ai_models for global admin management and plan-based access
ALTER TABLE public.ai_providers
  ADD COLUMN IF NOT EXISTS is_global_admin_managed BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS allowed_plan_slugs JSONB NOT NULL DEFAULT '["free","pro","premium"]'::jsonb;

ALTER TABLE public.ai_models
  ADD COLUMN IF NOT EXISTS allowed_plan_slugs JSONB NOT NULL DEFAULT '["free","pro","premium"]'::jsonb;

-- 3. subscription_plans (Free, Pro, Premium — dynamically managed by Admin)
CREATE TABLE IF NOT EXISTS public.subscription_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  price_cents INTEGER NOT NULL DEFAULT 0 CHECK (price_cents >= 0),
  currency TEXT NOT NULL DEFAULT 'USD',
  billing_period TEXT NOT NULL DEFAULT 'monthly' CHECK (billing_period IN ('free', 'monthly', 'yearly', 'lifetime')),
  daily_ai_requests_limit INTEGER NOT NULL DEFAULT 25 CHECK (daily_ai_requests_limit >= 0),
  monthly_ai_requests_limit INTEGER NOT NULL DEFAULT 300 CHECK (monthly_ai_requests_limit >= 0),
  max_memories INTEGER NOT NULL DEFAULT 25 CHECK (max_memories >= 0),
  feature_permissions JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Seed initial Free, Pro, and Premium plans idempotently
INSERT INTO public.subscription_plans (
  slug, name, description, price_cents, currency, billing_period,
  daily_ai_requests_limit, monthly_ai_requests_limit, max_memories,
  feature_permissions, is_active, sort_order
)
VALUES
  (
    'free',
    'Free',
    'Always-available base tier with core AI assistant, tasks, and limited daily usage.',
    0, 'USD', 'free', 25, 300, 25,
    '{"ai_chat":true,"tasks":true,"personal_memory":true,"streaming":false,"automations":false,"excel_export":false,"priority_models":false}'::jsonb,
    true, 1
  ),
  (
    'pro',
    'Pro',
    'Expanded AI request quotas, streaming responses, automations, and Excel workflows.',
    1900, 'USD', 'monthly', 250, 5000, 250,
    '{"ai_chat":true,"tasks":true,"personal_memory":true,"streaming":true,"automations":true,"excel_export":true,"priority_models":false}'::jsonb,
    true, 2
  ),
  (
    'premium',
    'Premium',
    'Full access to all enabled AI models, maximum usage quotas, automations, and priority features.',
    4900, 'USD', 'monthly', 2000, 40000, 2000,
    '{"ai_chat":true,"tasks":true,"personal_memory":true,"streaming":true,"automations":true,"excel_export":true,"priority_models":true}'::jsonb,
    true, 3
  )
ON CONFLICT (slug) DO NOTHING;

-- 4. user_subscriptions
CREATE TABLE IF NOT EXISTS public.user_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  plan_id UUID NOT NULL REFERENCES public.subscription_plans(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'trial' CHECK (status IN ('trial', 'active', 'expired', 'cancelled')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ,
  trial_started_at TIMESTAMPTZ,
  trial_expires_at TIMESTAMPTZ,
  auto_downgraded_at TIMESTAMPTZ,
  assigned_by_admin BOOLEAN NOT NULL DEFAULT false,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_user_subscriptions_user_status ON public.user_subscriptions(user_id, status);

-- 5. trial_history (prevents repeated trials on simple account recreation)
CREATE TABLE IF NOT EXISTS public.trial_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  email_normalized TEXT NOT NULL UNIQUE,
  trial_days INTEGER NOT NULL DEFAULT 7,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  outcome TEXT NOT NULL DEFAULT 'active' CHECK (outcome IN ('active', 'converted', 'expired')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 6. payments (with unique external_payment_id for idempotency)
CREATE TABLE IF NOT EXISTS public.payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  subscription_id UUID REFERENCES public.user_subscriptions(id) ON DELETE SET NULL,
  plan_id UUID NOT NULL REFERENCES public.subscription_plans(id) ON DELETE RESTRICT,
  external_payment_id TEXT NOT NULL UNIQUE,
  provider TEXT NOT NULL DEFAULT 'manual',
  amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
  currency TEXT NOT NULL DEFAULT 'USD',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('paid', 'pending', 'failed', 'refunded')),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_payments_user_created ON public.payments(user_id, created_at DESC);

-- 7. feature_permissions (plan-scoped feature overrides)
CREATE TABLE IF NOT EXISTS public.feature_permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id UUID NOT NULL REFERENCES public.subscription_plans(id) ON DELETE CASCADE,
  feature_key TEXT NOT NULL,
  is_enabled BOOLEAN NOT NULL DEFAULT true,
  limits JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_plan_feature_key UNIQUE (plan_id, feature_key)
);

-- 8. user_memory (strictly private per-user memory)
CREATE TABLE IF NOT EXISTS public.user_memory (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  memory_key TEXT NOT NULL,
  content TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'general',
  importance INTEGER NOT NULL DEFAULT 1 CHECK (importance BETWEEN 1 AND 5),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_user_memory_key UNIQUE (user_id, memory_key)
);
CREATE INDEX IF NOT EXISTS idx_user_memory_user ON public.user_memory(user_id);

-- 9. usage_logs (server-recorded AI usage for quota enforcement & real analytics)
CREATE TABLE IF NOT EXISTS public.usage_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider_id UUID REFERENCES public.ai_providers(id) ON DELETE SET NULL,
  model_identifier TEXT,
  request_type TEXT NOT NULL DEFAULT 'chat',
  status TEXT NOT NULL DEFAULT 'success' CHECK (status IN ('success', 'failed', 'blocked')),
  latency_ms INTEGER,
  tokens_reported INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_usage_logs_user_created ON public.usage_logs(user_id, created_at DESC);

-- 10. global_app_controls (Admin App Control Center singleton)
CREATE TABLE IF NOT EXISTS public.global_app_controls (
  id TEXT PRIMARY KEY DEFAULT 'global',
  maintenance_mode BOOLEAN NOT NULL DEFAULT false,
  maintenance_message TEXT NOT NULL DEFAULT 'System maintenance in progress. Please try again shortly.',
  emergency_ai_stop BOOLEAN NOT NULL DEFAULT false,
  min_supported_app_version TEXT NOT NULL DEFAULT '1.0.0',
  trial_duration_days INTEGER NOT NULL DEFAULT 7 CHECK (trial_duration_days >= 0 AND trial_duration_days <= 90),
  announcement_title TEXT,
  announcement_body TEXT,
  announcement_active BOOLEAN NOT NULL DEFAULT false,
  enabled_features JSONB NOT NULL DEFAULT '{"ai_chat":true,"tasks":true,"personal_memory":true,"automations":true,"excel_export":true}'::jsonb,
  provider_availability JSONB NOT NULL DEFAULT '{"gemini":true,"openai":true,"anthropic":true,"groq":true,"custom":true}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.global_app_controls (id) VALUES ('global') ON CONFLICT (id) DO NOTHING;

-- 11. admin_audit_logs
CREATE TABLE IF NOT EXISTS public.admin_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_admin_audit_created ON public.admin_audit_logs(created_at DESC);

-- 12. Row Level Security for new tables
ALTER TABLE public.subscription_plans ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS plans_read_authenticated ON public.subscription_plans;
CREATE POLICY plans_read_authenticated ON public.subscription_plans
  FOR SELECT TO authenticated USING (true);

ALTER TABLE public.global_app_controls ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS global_controls_read_authenticated ON public.global_app_controls;
CREATE POLICY global_controls_read_authenticated ON public.global_app_controls
  FOR SELECT TO authenticated USING (true);

ALTER TABLE public.feature_permissions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS feature_perms_read_authenticated ON public.feature_permissions;
CREATE POLICY feature_perms_read_authenticated ON public.feature_permissions
  FOR SELECT TO authenticated USING (true);

ALTER TABLE public.user_subscriptions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS user_subscriptions_select_own ON public.user_subscriptions;
CREATE POLICY user_subscriptions_select_own ON public.user_subscriptions
  FOR SELECT USING (auth.uid() = user_id);

ALTER TABLE public.trial_history ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS trial_history_select_own ON public.trial_history;
CREATE POLICY trial_history_select_own ON public.trial_history
  FOR SELECT USING (auth.uid() = user_id);

ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS payments_select_own ON public.payments;
CREATE POLICY payments_select_own ON public.payments
  FOR SELECT USING (auth.uid() = user_id);

ALTER TABLE public.usage_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS usage_logs_select_own ON public.usage_logs;
CREATE POLICY usage_logs_select_own ON public.usage_logs
  FOR SELECT USING (auth.uid() = user_id);

ALTER TABLE public.user_memory ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS user_memory_select_own ON public.user_memory;
DROP POLICY IF EXISTS user_memory_insert_own ON public.user_memory;
DROP POLICY IF EXISTS user_memory_update_own ON public.user_memory;
DROP POLICY IF EXISTS user_memory_delete_own ON public.user_memory;
CREATE POLICY user_memory_select_own ON public.user_memory FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY user_memory_insert_own ON public.user_memory FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY user_memory_update_own ON public.user_memory FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY user_memory_delete_own ON public.user_memory FOR DELETE USING (auth.uid() = user_id);

ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;
-- Admin audit logs are writable/readable strictly via FastAPI service-role / admin checks.

-- Attach updated_at triggers on new mutable tables
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'subscription_plans', 'user_subscriptions', 'feature_permissions', 'user_memory', 'global_app_controls'
  ]
  LOOP
    EXECUTE format(
      'DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I;
       CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I
       FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();',
      tbl, tbl, tbl, tbl
    );
  END LOOP;
END $$;
