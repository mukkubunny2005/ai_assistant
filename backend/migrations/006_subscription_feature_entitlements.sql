-- Migration 006: explicit file, voice, and phone-control subscription entitlements.
-- Preserve existing administrator choices; fill missing flags with safe plan defaults.
-- The Free Plan always retains normal AI chat and never receives phone-control access.

UPDATE public.subscription_plans
SET feature_permissions =
  COALESCE(feature_permissions, '{}'::jsonb)
  || jsonb_build_object(
    'ai_chat',
      CASE
        WHEN slug = 'free' THEN true
        ELSE COALESCE(feature_permissions->'ai_chat', 'false'::jsonb)
      END,
    'file_analysis',
      COALESCE(feature_permissions->'file_analysis', to_jsonb(slug IN ('pro', 'premium'))),
    'voice_assistant',
      COALESCE(feature_permissions->'voice_assistant', to_jsonb(slug IN ('pro', 'premium'))),
    'phone_control',
      CASE
        WHEN slug = 'free' THEN false
        ELSE COALESCE(feature_permissions->'phone_control', to_jsonb(slug IN ('pro', 'premium')))
      END
  );
