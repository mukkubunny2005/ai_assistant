-- Enforce exactly one API credential binding per AI model.
-- Keep the model's existing discovered_by_credential_id as the source of truth.
-- For legacy models without that field, choose one existing accessible mapping deterministically.
UPDATE ai_models AS m
SET discovered_by_credential_id = chosen.credential_id
FROM (
  SELECT DISTINCT ON (model_id) model_id, credential_id
  FROM api_key_model_access
  WHERE is_accessible = TRUE
  ORDER BY model_id, created_at ASC, credential_id ASC
) AS chosen
WHERE m.id = chosen.model_id
  AND m.discovered_by_credential_id IS NULL;

DELETE FROM api_key_model_access AS access
USING ai_models AS model
WHERE access.model_id = model.id
  AND (
    model.discovered_by_credential_id IS NULL
    OR access.credential_id <> model.discovered_by_credential_id
  );

-- One access row maximum per model, regardless of which credential attempts to map it.
CREATE UNIQUE INDEX IF NOT EXISTS uq_api_key_model_single_credential
  ON api_key_model_access (model_id);

-- Ensure a model's assigned credential belongs to the same provider.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'fk_ai_model_assigned_credential'
  ) THEN
    ALTER TABLE ai_models
      ADD CONSTRAINT fk_ai_model_assigned_credential
      FOREIGN KEY (discovered_by_credential_id)
      REFERENCES api_credentials(id)
      ON DELETE SET NULL;
  END IF;
END $$;
