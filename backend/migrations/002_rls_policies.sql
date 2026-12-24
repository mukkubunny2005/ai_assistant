-- AI Controller – Web Control Center
-- Migration 002: Strict Row Level Security (RLS) Policies
-- Ensures users can NEVER read, insert, update, or delete another user's rows.

-- 1. profiles (ownership column is `id`)
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS profiles_select_own ON public.profiles;
DROP POLICY IF EXISTS profiles_insert_own ON public.profiles;
DROP POLICY IF EXISTS profiles_update_own ON public.profiles;
DROP POLICY IF EXISTS profiles_delete_own ON public.profiles;

CREATE POLICY profiles_select_own ON public.profiles FOR SELECT USING (auth.uid() = id);
CREATE POLICY profiles_insert_own ON public.profiles FOR INSERT WITH CHECK (auth.uid() = id);
CREATE POLICY profiles_update_own ON public.profiles FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id);
CREATE POLICY profiles_delete_own ON public.profiles FOR DELETE USING (auth.uid() = id);

-- 2. All user-owned tables with `user_id`
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'ai_providers', 'api_credentials', 'ai_models', 'model_configs',
    'app_settings', 'conversations', 'chat_messages', 'tasks',
    'automations', 'automation_logs', 'devices', 'permissions',
    'audit_logs', 'notifications', 'provider_test_logs'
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
