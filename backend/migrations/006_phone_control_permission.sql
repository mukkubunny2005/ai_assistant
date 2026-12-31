-- 006_phone_control_permission.sql
-- Adds the server-enforced phone_control feature permission flag to existing plans and global controls.

UPDATE subscription_plans
SET feature_permissions = COALESCE(feature_permissions, '{}'::jsonb) || '{"phone_control": false}'::jsonb
WHERE slug = 'free' AND NOT (COALESCE(feature_permissions, '{}'::jsonb) ? 'phone_control');

UPDATE subscription_plans
SET feature_permissions = COALESCE(feature_permissions, '{}'::jsonb) || '{"phone_control": true}'::jsonb
WHERE slug IN ('pro', 'premium') AND NOT (COALESCE(feature_permissions, '{}'::jsonb) ? 'phone_control');

UPDATE global_app_controls
SET enabled_features = COALESCE(enabled_features, '{}'::jsonb) || '{"phone_control": true}'::jsonb
WHERE id = 'global' AND NOT (COALESCE(enabled_features, '{}'::jsonb) ? 'phone_control');
