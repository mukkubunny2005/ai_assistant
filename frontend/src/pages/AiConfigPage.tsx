import { AlertTriangle, RotateCcw, Save, Sliders } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Input,
  LoadingState,
  Select,
  Slider,
  Switch,
  Textarea,
} from '../components/ui';
import { useAppState } from '../contexts/appStateStore';
import { useToast } from '../contexts/toastStore';
import { apiClient, ApiClientError } from '../services/apiClient';
import type { AIConfiguration, AIModel, AIProvider, ApiCredential } from '../types/domain';

function modelMatchesKey(model: AIModel, credId: string | null) {
  if (!model.isEnabled) return false;
  if (!credId) return true;
  const ids = model.accessibleCredentialIds ?? [];
  return ids.length === 0 || ids.includes(credId) || model.discoveredByCredentialId === credId;
}

function AiConfigForm({
  initialConfig,
  providers,
  credentials,
  models,
  accessToken,
  refreshBackendState,
  entitlements,
}: {
  initialConfig: AIConfiguration;
  providers: AIProvider[];
  credentials: ApiCredential[];
  models: AIModel[];
  accessToken: string | null;
  entitlements: import('../types/domain').UserEntitlements | null;
  refreshBackendState: () => Promise<void>;
}) {
  const { addToast } = useToast();
  const [draft, setDraft] = useState(initialConfig);
  const [saving, setSaving] = useState(false);

  const enabledProviders = providers.filter((p) => p.isEnabled);
  const defaultKeys = credentials.filter(
    (c) => c.providerId === draft.defaultProviderId && c.isEnabled,
  );
  const planSlug = entitlements?.plan.slug;
  const defaultModels = models.filter(
    (m) =>
      m.providerId === draft.defaultProviderId &&
      modelMatchesKey(m, draft.defaultCredentialId) &&
      (!planSlug || m.allowedPlanSlugs.includes(planSlug)),
  );

  const fallbackKeys = credentials.filter(
    (c) => c.providerId === draft.fallbackProviderId && c.isEnabled,
  );
  const fallbackModels = models.filter(
    (m) =>
      (!draft.fallbackProviderId || m.providerId === draft.fallbackProviderId) &&
      modelMatchesKey(m, draft.fallbackCredentialId) &&
      (!planSlug || m.allowedPlanSlugs.includes(planSlug)),
  );

  const selectedModel = models.find((m) => m.id === draft.defaultModelId);
  const maxAllowedForModel = selectedModel?.maxOutputLimit ?? 16384;

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!accessToken) {
      addToast({ title: 'Authentication required', type: 'error' });
      return;
    }
    if (draft.defaultProviderId && !enabledProviders.some((p) => p.id === draft.defaultProviderId)) {
      addToast({ title: 'Selected default provider is disabled', type: 'error' });
      return;
    }
    if (draft.defaultCredentialId && !defaultKeys.some((k) => k.id === draft.defaultCredentialId)) {
      addToast({ title: 'Selected API key is disabled or invalid for this provider', type: 'error' });
      return;
    }
    if (draft.defaultModelId && !defaultModels.some((m) => m.id === draft.defaultModelId)) {
      addToast({
        title: 'Selected default model must be enabled and accessible by the chosen API key',
        type: 'error',
      });
      return;
    }
    if (draft.maxOutputTokens < 64 || draft.maxOutputTokens > maxAllowedForModel) {
      addToast({
        title: `Max output tokens must be between 64 and ${maxAllowedForModel}`,
        type: 'error',
      });
      return;
    }

    setSaving(true);
    try {
      await apiClient.patch(
        '/settings',
        {
          ai_enabled: draft.aiEnabled,
          default_provider_id: draft.defaultProviderId || null,
          default_credential_id: draft.defaultCredentialId || null,
          default_model_id: draft.defaultModelId || null,
          fallback_provider_id: draft.fallbackProviderId || null,
          fallback_credential_id: draft.fallbackCredentialId || null,
          fallback_model_id: draft.fallbackModelId || null,
          system_instructions: draft.systemInstructions,
          temperature: draft.temperature,
          max_output_tokens: draft.maxOutputTokens,
          context_turns: draft.contextTurns,
          stream_responses: draft.streamResponses,
          markdown_formatting: draft.markdownFormatting,
          concise_mode: draft.conciseMode,
        },
        accessToken,
      );
      await refreshBackendState();
      addToast({ title: 'AI Configuration saved to Supabase', type: 'success' });
    } catch (err) {
      addToast({
        title: 'Failed to save configuration',
        description: err instanceof ApiClientError ? err.message : 'Backend validation failed',
        type: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    if (!accessToken) return;
    await apiClient.post('/settings/reset', {}, accessToken);
    await refreshBackendState();
    addToast({ title: 'AI Configuration reset to defaults', type: 'warning' });
  };

  return (
    <form onSubmit={handleSave} className="space-y-6">
      <Card>
        <CardHeader
          title="Engine Control & Hierarchy Routing"
          subtitle="Provider → API Key → Enabled Accessible Model hierarchy enforced by FastAPI"
          icon={<Sliders className="h-4 w-4" />}
          action={
            <Badge variant={draft.aiEnabled ? 'success' : 'warning'}>
              {draft.aiEnabled ? 'Engine Active' : 'Engine Paused'}
            </Badge>
          }
        />
        <CardBody className="space-y-5">
          <Switch
            checked={draft.aiEnabled}
            onChange={(aiEnabled) => setDraft((prev) => ({ ...prev, aiEnabled }))}
            label="Enable AI Execution"
            description="When paused, AI Chat and completions are blocked safely."
          />

          <div className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/35 p-4">
            <p className="text-xs font-semibold text-[var(--accent-neon)]">
              Primary Default Configuration (Provider → Key → Enabled Model)
            </p>
            <div className="grid gap-4 sm:grid-cols-3">
              <Select
                id="cfg-def-prov"
                label="1. Default Provider"
                value={draft.defaultProviderId}
                onChange={(e) => {
                  const provId = e.target.value;
                  const firstKey = credentials.find((c) => c.providerId === provId && c.isEnabled);
                  const firstModel = models.find(
                    (m) =>
                      m.providerId === provId &&
                      modelMatchesKey(m, firstKey?.id ?? null) &&
                      (!planSlug || m.allowedPlanSlugs.includes(planSlug)),
                  );
                  setDraft((prev) => ({
                    ...prev,
                    defaultProviderId: provId,
                    defaultCredentialId: firstKey?.id ?? null,
                    defaultModelId: firstModel?.id ?? '',
                  }));
                }}
              >
                <option value="">Select Enabled Provider</option>
                {enabledProviders.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.displayName}
                  </option>
                ))}
              </Select>

              <Select
                id="cfg-def-key"
                label="2. Default API Key"
                value={draft.defaultCredentialId ?? ''}
                onChange={(e) => {
                  const credId = e.target.value || null;
                  const firstModel = models.find(
                    (m) =>
                      m.providerId === draft.defaultProviderId &&
                      modelMatchesKey(m, credId) &&
                      (!planSlug || m.allowedPlanSlugs.includes(planSlug)),
                  );
                  setDraft((prev) => ({
                    ...prev,
                    defaultCredentialId: credId,
                    defaultModelId: firstModel?.id ?? '',
                  }));
                }}
              >
                <option value="">Select Enabled API Key</option>
                {defaultKeys.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.label} ({k.keyPrefix}••{k.keyLast4})
                  </option>
                ))}
              </Select>

              <Select
                id="cfg-def-model"
                label="3. Default Enabled Model"
                value={draft.defaultModelId}
                onChange={(e) => setDraft((prev) => ({ ...prev, defaultModelId: e.target.value }))}
              >
                <option value="">
                  {defaultModels.length === 0 ? 'No enabled models for this key' : 'Select Enabled Model'}
                </option>
                {defaultModels.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.displayName} ({m.modelIdentifier})
                  </option>
                ))}
              </Select>
            </div>
            {draft.defaultProviderId && defaultModels.length === 0 && (
              <div className="flex items-center gap-2 text-xs text-amber-300">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                <span>
                  Enable at least one accessible model for this API key in Model Manager before saving it as default.
                </span>
              </div>
            )}
          </div>

          <div className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/25 p-4">
            <p className="text-xs font-semibold text-[var(--text-secondary)]">
              Optional Fallback Configuration
            </p>
            <div className="grid gap-4 sm:grid-cols-3">
              <Select
                id="cfg-fb-prov"
                label="Fallback Provider"
                value={draft.fallbackProviderId ?? ''}
                onChange={(e) => {
                  const provId = e.target.value || null;
                  const fbKey = provId
                    ? credentials.find((c) => c.providerId === provId && c.isEnabled)
                    : null;
                  const fbMod = provId
                    ? models.find(
                        (m) =>
                          m.providerId === provId &&
                          modelMatchesKey(m, fbKey?.id ?? null) &&
                          (!planSlug || m.allowedPlanSlugs.includes(planSlug)),
                      )
                    : null;
                  setDraft((prev) => ({
                    ...prev,
                    fallbackProviderId: provId,
                    fallbackCredentialId: fbKey?.id ?? null,
                    fallbackModelId: fbMod?.id ?? null,
                  }));
                }}
              >
                <option value="">None (Fail explicitly)</option>
                {enabledProviders.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.displayName}
                  </option>
                ))}
              </Select>

              <Select
                id="cfg-fb-key"
                label="Fallback API Key"
                value={draft.fallbackCredentialId ?? ''}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, fallbackCredentialId: e.target.value || null }))
                }
              >
                <option value="">None</option>
                {fallbackKeys.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.label} ({k.keyPrefix}••{k.keyLast4})
                  </option>
                ))}
              </Select>

              <Select
                id="cfg-fb-model"
                label="Fallback Model"
                value={draft.fallbackModelId ?? ''}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, fallbackModelId: e.target.value || null }))
                }
              >
                <option value="">None</option>
                {fallbackModels.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.displayName}
                  </option>
                ))}
              </Select>
            </div>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Generation & Behavior Parameters"
          subtitle="System instructions, sampling temperature, token limits, and response preferences"
        />
        <CardBody className="space-y-5">
          <Textarea
            id="cfg-sys"
            label="Global System Instructions"
            value={draft.systemInstructions}
            onChange={(e) => setDraft((prev) => ({ ...prev, systemInstructions: e.target.value }))}
            rows={4}
          />

          <div className="grid gap-5 sm:grid-cols-2">
            <Slider
              label="Temperature"
              value={draft.temperature}
              min={0}
              max={2}
              step={0.1}
              onChange={(temperature) => setDraft((prev) => ({ ...prev, temperature }))}
              hint="Lower values produce deterministic technical output."
            />

            <Input
              id="cfg-max-tokens"
              type="number"
              label={`Max Output Tokens (Limit: ${maxAllowedForModel})`}
              value={draft.maxOutputTokens}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, maxOutputTokens: Number(e.target.value) }))
              }
              min={64}
              max={maxAllowedForModel}
            />

            <Slider
              label="Context History Turns"
              value={draft.contextTurns}
              min={2}
              max={40}
              step={2}
              onChange={(contextTurns) => setDraft((prev) => ({ ...prev, contextTurns }))}
              hint="Maximum recent turns included in prompt context."
            />
          </div>

          <div className="grid gap-4 border-t border-[var(--border-subtle)] pt-4 sm:grid-cols-3">
            <Switch
              checked={draft.streamResponses}
              onChange={(streamResponses) => setDraft((prev) => ({ ...prev, streamResponses }))}
              label="Stream Responses"
              description="Use SSE streaming where supported"
            />
            <Switch
              checked={draft.markdownFormatting}
              onChange={(markdownFormatting) =>
                setDraft((prev) => ({ ...prev, markdownFormatting }))
              }
              label="Markdown Formatting"
              description="Render code blocks and headings"
            />
            <Switch
              checked={draft.conciseMode}
              onChange={(conciseMode) => setDraft((prev) => ({ ...prev, conciseMode }))}
              label="Concise Preference"
              description="Hint model for brief answers"
            />
          </div>
        </CardBody>
      </Card>

      <div className="flex flex-wrap justify-end gap-3">
        <Button variant="secondary" icon={<RotateCcw className="h-4 w-4" />} onClick={handleReset}>
          Reset Configuration
        </Button>
        <Button type="submit" loading={saving} icon={<Save className="h-4 w-4" />}>
          Save Configuration
        </Button>
      </div>
    </form>
  );
}

export function AiConfigPage() {
  const {
    aiConfig,
    providers,
    credentials,
    models,
    entitlements,
    isLoadingData,
    accessToken,
    refreshBackendState,
  } = useAppState();

  if (isLoadingData) {
    return <LoadingState label="Loading AI configuration..." />;
  }

  return (
    <AiConfigForm
      key={JSON.stringify(aiConfig)}
      initialConfig={aiConfig}
      providers={providers}
      credentials={credentials}
      models={models}
      accessToken={accessToken}
      refreshBackendState={refreshBackendState}
      entitlements={entitlements}
    />
  );
}
