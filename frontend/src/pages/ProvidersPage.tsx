import {
  AlertTriangle,
  Cpu,
  Edit3,
  Eye,
  EyeOff,
  FlaskConical,
  KeyRound,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  Input,
  LoadingState,
  Modal,
  Select,
  Switch,
} from '../components/ui';
import { useAppState } from '../contexts/appStateStore';
import { useToast } from '../contexts/toastStore';
import { apiClient } from '../services/apiClient';
import type { AIProvider, ApiCredential, ProviderType } from '../types/domain';

const BUILTIN_PROVIDERS: Array<{
  type: ProviderType;
  label: string;
  requiresBaseUrl?: boolean;
  defaultBaseUrl?: string;
}> = [
  { type: 'gemini', label: 'Google Gemini' },
  { type: 'openai', label: 'OpenAI' },
  { type: 'anthropic', label: 'Anthropic Claude' },
  { type: 'groq', label: 'Groq' },
  { type: 'deepseek', label: 'DeepSeek' },
  { type: 'xai', label: 'xAI' },
  { type: 'mistral', label: 'Mistral' },
  { type: 'cohere', label: 'Cohere' },
  { type: 'perplexity', label: 'Perplexity (Manual models)' },
  { type: 'together', label: 'Together AI' },
  { type: 'fireworks', label: 'Fireworks AI' },
  { type: 'cerebras', label: 'Cerebras' },
  { type: 'openrouter', label: 'OpenRouter' },
  { type: 'custom', label: 'Custom / Future OpenAI-Compatible', requiresBaseUrl: true },
];

export function ProvidersPage() {
  const {
    providers,
    credentials,
    models,
    aiConfig,
    isLoadingData,
    accessToken,
    refreshBackendState,
  } = useAppState();
  const { addToast } = useToast();

  const [providerModalOpen, setProviderModalOpen] = useState(false);
  const [editingProvider, setEditingProvider] = useState<AIProvider | null>(null);
  const [providerType, setProviderType] = useState<ProviderType>('gemini');
  const [customSlug, setCustomSlug] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [baseUrl, setBaseUrl] = useState('');

  const [keyModalProviderId, setKeyModalProviderId] = useState<string | null>(null);
  const [editingCred, setEditingCred] = useState<ApiCredential | null>(null);
  const [keyLabel, setKeyLabel] = useState('');
  const [rawKeyInput, setRawKeyInput] = useState('');
  const [showRawKey, setShowRawKey] = useState(false);

  const [selectedKeyByProvider, setSelectedKeyByProvider] = useState<Record<string, string>>({});
  const [busyKeyId, setBusyKeyId] = useState<string | null>(null);
  const [confirmDeleteCred, setConfirmDeleteCred] = useState<ApiCredential | null>(null);
  const [confirmDeleteProv, setConfirmDeleteProv] = useState<AIProvider | null>(null);

  if (isLoadingData) {
    return <LoadingState label="Loading providers and encrypted credentials..." />;
  }

  const requireAuthToken = () => {
    if (!accessToken) {
      addToast({ title: 'Authentication token required', type: 'error' });
      return null;
    }
    return accessToken;
  };

  const openAddProvider = () => {
    setEditingProvider(null);
    setProviderType('gemini');
    setCustomSlug('');
    setDisplayName('');
    setBaseUrl('');
    setProviderModalOpen(true);
  };

  const openEditProvider = (provider: AIProvider) => {
    setEditingProvider(provider);
    setProviderType(provider.providerType);
    setCustomSlug('');
    setDisplayName(provider.displayName);
    setBaseUrl(provider.baseUrl ?? '');
    setProviderModalOpen(true);
  };

  const openAddKeyModal = (providerId: string, count: number) => {
    const prov = providers.find((p) => p.id === providerId);
    setEditingCred(null);
    setKeyModalProviderId(providerId);
    setKeyLabel(`${prov?.displayName ?? 'Provider'} Key ${String(count + 1).padStart(2, '0')}`);
    setRawKeyInput('');
    setShowRawKey(false);
  };

  const openEditKeyModal = (cred: ApiCredential) => {
    setEditingCred(cred);
    setKeyModalProviderId(cred.providerId);
    setKeyLabel(cred.label);
    setRawKeyInput('');
    setShowRawKey(false);
  };

  const handleSaveProvider = async (e: FormEvent) => {
    e.preventDefault();
    const token = requireAuthToken();
    if (!token) return;
    if (!displayName.trim()) {
      addToast({ title: 'Provider name is required', type: 'error' });
      return;
    }
    const finalType =
      providerType === 'custom' && customSlug.trim()
        ? customSlug.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '-')
        : providerType;
    if (finalType === 'custom' && !baseUrl.trim().startsWith('http')) {
      addToast({ title: 'Custom provider requires a valid http(s) base URL', type: 'error' });
      return;
    }

    try {
      if (editingProvider) {
        await apiClient.patch(
          `/providers/${editingProvider.id}`,
          { display_name: displayName.trim(), base_url: baseUrl.trim() || null },
          token,
        );
      } else {
        await apiClient.post(
          '/providers',
          {
            provider_type: finalType,
            display_name: displayName.trim(),
            base_url: baseUrl.trim() || null,
          },
          token,
        );
      }
      await refreshBackendState();
      addToast({ title: editingProvider ? 'Provider updated' : 'Provider added', type: 'success' });
      setProviderModalOpen(false);
    } catch (err) {
      addToast({
        title: 'Failed to save provider',
        description: err instanceof Error ? err.message : 'Backend error',
        type: 'error',
      });
    }
  };

  const toggleProvider = async (id: string, enabled: boolean) => {
    const token = requireAuthToken();
    if (!token) return;
    try {
      await apiClient.patch(`/providers/${id}`, { is_enabled: enabled }, token);
      await refreshBackendState();
    } catch (err) {
      addToast({
        title: 'Failed to update provider',
        description: err instanceof Error ? err.message : 'Backend error',
        type: 'error',
      });
    }
  };

  const setDefaultProvider = async (id: string) => {
    const token = requireAuthToken();
    if (!token) return;
    await apiClient.post(`/providers/${id}/set-default`, {}, token);
    await refreshBackendState();
    addToast({ title: 'Default provider updated', type: 'success' });
  };

  const setFallbackProvider = async (id: string) => {
    const token = requireAuthToken();
    if (!token) return;
    await apiClient.post(`/providers/${id}/set-fallback`, {}, token);
    await refreshBackendState();
    addToast({ title: 'Fallback provider updated', type: 'success' });
  };

  const executeDeleteProvider = async () => {
    const token = requireAuthToken();
    if (!token || !confirmDeleteProv) return;
    await apiClient.del(`/providers/${confirmDeleteProv.id}`, token);
    setConfirmDeleteProv(null);
    await refreshBackendState();
    addToast({ title: 'Provider removed', type: 'warning' });
  };

  const handleSaveCredential = async (e: FormEvent) => {
    e.preventDefault();
    const token = requireAuthToken();
    if (!token || !keyModalProviderId) return;

    try {
      if (editingCred) {
        const body: { label?: string; api_key?: string } = {
          label: keyLabel.trim() || editingCred.label,
        };
        if (rawKeyInput.trim()) {
          if (rawKeyInput.trim().length < 8) {
            addToast({ title: 'API key looks too short (min 8 chars)', type: 'error' });
            return;
          }
          body.api_key = rawKeyInput.trim();
        }
        await apiClient.patch(`/credentials/${editingCred.id}`, body, token);
        addToast({ title: 'API key updated securely', type: 'success' });
      } else {
        const trimmed = rawKeyInput.trim();
        if (trimmed.length < 8) {
          addToast({ title: 'API key looks too short (min 8 chars)', type: 'error' });
          return;
        }
        await apiClient.post(
          '/credentials',
          {
            provider_id: keyModalProviderId,
            label: keyLabel.trim() || 'Primary API Key',
            api_key: trimmed,
          },
          token,
        );
        addToast({
          title: 'API key encrypted server-side (AES-256-GCM)',
          description: 'Plaintext key cleared from browser memory.',
          type: 'success',
        });
      }
      setRawKeyInput('');
      setShowRawKey(false);
      setKeyModalProviderId(null);
      setEditingCred(null);
      setKeyLabel('');
      await refreshBackendState();
    } catch (err) {
      addToast({
        title: 'Credential save failed',
        description: err instanceof Error ? err.message : 'Backend error',
        type: 'error',
      });
    }
  };

  const toggleCredentialEnabled = async (cred: ApiCredential, enabled: boolean) => {
    const token = requireAuthToken();
    if (!token) return;
    await apiClient.patch(`/credentials/${cred.id}`, { is_enabled: enabled }, token);
    await refreshBackendState();
    addToast({ title: `Key '${cred.label}' ${enabled ? 'enabled' : 'disabled'}`, type: 'info' });
  };

  const validateSingleCredential = async (cred: ApiCredential) => {
    const token = requireAuthToken();
    if (!token) return;
    setBusyKeyId(cred.id);
    try {
      const res = await apiClient.post<{
        status: string;
        latency_ms: number | null;
        error_summary: string | null;
      }>(`/credentials/${cred.id}/validate`, {}, token);
      await refreshBackendState();
      addToast({
        title: res.status === 'success' ? `'${cred.label}' Verified` : `'${cred.label}' Validation Failed`,
        description: `${res.error_summary ?? ''}${res.latency_ms !== null ? ` (${res.latency_ms} ms)` : ''}`,
        type: res.status === 'success' ? 'success' : 'error',
      });
    } catch (err) {
      addToast({
        title: 'Validation request failed',
        description: err instanceof Error ? err.message : 'Backend error',
        type: 'error',
      });
    } finally {
      setBusyKeyId(null);
    }
  };

  const fetchModelsForKey = async (cred: ApiCredential) => {
    const token = requireAuthToken();
    if (!token) return;
    setBusyKeyId(cred.id);
    try {
      const res = await apiClient.post<{
        test_log: { status: string; error_summary: string | null };
        models: unknown[];
      }>(
        `/models/discover/${cred.providerId}`,
        { credential_id: cred.id, enable_discovered: false },
        token,
      );
      await refreshBackendState();
      addToast({
        title:
          res.test_log.status === 'success'
            ? `Fetched ${res.models.length} model(s) for '${cred.label}'`
            : 'Model discovery failed',
        description:
          res.test_log.status === 'success'
            ? 'Review & enable them in Model Manager.'
            : res.test_log.error_summary ?? undefined,
        type: res.test_log.status === 'success' ? 'success' : 'error',
      });
    } catch (err) {
      addToast({
        title: 'Model fetch failed',
        description: err instanceof Error ? err.message : 'Backend error',
        type: 'error',
      });
    } finally {
      setBusyKeyId(null);
    }
  };

  const testProviderWithSelectedKey = async (providerId: string, credId?: string) => {
    const token = requireAuthToken();
    if (!token) return;
    if (!credId) {
      addToast({ title: 'Add and select an enabled API key first', type: 'warning' });
      return;
    }
    setBusyKeyId(credId);
    try {
      const res = await apiClient.post<{
        status: string;
        latency_ms: number | null;
        error_summary: string | null;
      }>(`/providers/${providerId}/test?credential_id=${encodeURIComponent(credId)}`, {}, token);
      await refreshBackendState();
      addToast({
        title: res.status === 'success' ? 'Provider test passed' : 'Provider test failed',
        description: `${res.error_summary ?? ''}${res.latency_ms !== null ? ` (${res.latency_ms} ms)` : ''}`,
        type: res.status === 'success' ? 'success' : 'error',
      });
    } finally {
      setBusyKeyId(null);
    }
  };

  const executeDeleteCredential = async () => {
    const token = requireAuthToken();
    if (!token || !confirmDeleteCred) return;
    await apiClient.del(`/credentials/${confirmDeleteCred.id}`, token);
    setConfirmDeleteCred(null);
    await refreshBackendState();
    addToast({ title: 'API key deleted permanently', type: 'warning' });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--accent-soft)]/35 px-4 py-3 text-xs">
        <div className="flex items-center gap-2.5 text-[var(--text-secondary)]">
          <ShieldCheck className="h-4 w-4 shrink-0 text-[var(--accent-neon)]" />
          <span>
            Supports 14+ providers &amp; multiple API keys per provider. Secrets are AES-256-GCM encrypted in Supabase and never returned to the browser.
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/models">
            <Button variant="outline" size="sm" icon={<Cpu className="h-3.5 w-3.5" />}>
              Model Manager
            </Button>
          </Link>
          <Button size="sm" icon={<Plus className="h-4 w-4" />} onClick={openAddProvider}>
            Add Provider
          </Button>
        </div>
      </div>

      {providers.length === 0 ? (
        <EmptyState
          title="No AI Providers Configured"
          description="Add Google Gemini, OpenAI, Anthropic, Groq, DeepSeek, xAI, Mistral, Cohere, Perplexity, Together AI, Fireworks, Cerebras, OpenRouter, or custom providers."
          action={
            <Button icon={<Plus className="h-4 w-4" />} onClick={openAddProvider}>
              Add First Provider
            </Button>
          }
        />
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          {providers.map((provider) => {
            const providerCreds = credentials.filter((c) => c.providerId === provider.id);
            const activeSelectedKeyId =
              selectedKeyByProvider[provider.id] ??
              providerCreds.find((c) => c.isEnabled)?.id ??
              providerCreds[0]?.id ??
              '';
            const providerModelsCount = models.filter((m) => m.providerId === provider.id).length;

            if (provider.isGlobalAdminManaged) {
              return (
                <Card key={provider.id}>
                  <CardHeader
                    title={provider.displayName}
                    subtitle={`${provider.providerType.toUpperCase()} · ${providerModelsCount} platform model(s) · ${provider.baseUrl ?? 'Official API'}`}
                    icon={<KeyRound className="h-4 w-4" />}
                    action={<Badge variant="violet">Platform managed</Badge>}
                  />
                  <CardBody className="space-y-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={provider.isEnabled ? 'success' : 'default'}>
                        {provider.isEnabled ? provider.connectionStatus : 'Disabled by admin'}
                      </Badge>
                      <Badge variant="default">Admin-managed API key</Badge>
                    </div>
                    <p className="text-xs text-[var(--text-muted)]">
                      This provider and its API keys are managed centrally by the AI Controller administrator.
                      You can use enabled models assigned to your plan, but cannot edit its credentials or provider settings.
                    </p>
                    {provider.lastErrorSummary && (
                      <p className="rounded-lg border border-rose-500/25 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                        {provider.lastErrorSummary}
                      </p>
                    )}
                  </CardBody>
                </Card>
              );
            }

            return (
              <Card key={provider.id}>
                <CardHeader
                  title={provider.displayName}
                  subtitle={`${provider.providerType.toUpperCase()} · ${providerModelsCount} model(s) · ${provider.baseUrl ?? 'Official API'}`}
                  icon={<KeyRound className="h-4 w-4" />}
                  action={
                    <Switch
                      checked={provider.isEnabled}
                      onChange={(checked) => void toggleProvider(provider.id, checked)}
                    />
                  }
                />
                <CardBody className="space-y-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge
                      variant={
                        !provider.isEnabled
                          ? 'default'
                          : provider.connectionStatus === 'connected'
                            ? 'success'
                            : provider.connectionStatus === 'error'
                              ? 'danger'
                              : 'warning'
                      }
                    >
                      {!provider.isEnabled ? 'Disabled' : provider.connectionStatus}
                    </Badge>
                    {(provider.isDefault || aiConfig.defaultProviderId === provider.id) && (
                      <Badge variant="violet">Default</Badge>
                    )}
                    {(provider.isFallback || aiConfig.fallbackProviderId === provider.id) && (
                      <Badge variant="info">Fallback</Badge>
                    )}
                    <Badge variant="default">
                      {provider.supportsModelDiscovery ? 'Auto Model Discovery' : 'Manual Model Entry'}
                    </Badge>
                  </div>

                  {provider.lastErrorSummary && (
                    <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>{provider.lastErrorSummary}</span>
                    </div>
                  )}

                  {/* Manual Key Selector & Quick Connection Test */}
                  <div className="flex flex-wrap items-end gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/35 p-3">
                    <div className="min-w-[180px] flex-1">
                      <Select
                        label="Active Key Selection"
                        value={activeSelectedKeyId}
                        onChange={(e) =>
                          setSelectedKeyByProvider((prev) => ({ ...prev, [provider.id]: e.target.value }))
                        }
                      >
                        {providerCreds.length === 0 ? (
                          <option value="">No API keys yet</option>
                        ) : (
                          providerCreds.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.label} ({c.keyPrefix}••{c.keyLast4}) {!c.isEnabled ? '[Disabled]' : ''}
                            </option>
                          ))
                        )}
                      </Select>
                    </div>
                    <Button
                      size="sm"
                      variant="secondary"
                      loading={busyKeyId === activeSelectedKeyId && Boolean(activeSelectedKeyId)}
                      onClick={() => void testProviderWithSelectedKey(provider.id, activeSelectedKeyId)}
                      icon={<FlaskConical className="h-3.5 w-3.5" />}
                    >
                      Test Connection
                    </Button>
                    <Link
                      to={`/playground?provider=${encodeURIComponent(provider.id)}&key=${encodeURIComponent(activeSelectedKeyId)}`}
                    >
                      <Button size="sm" variant="outline">
                        Playground
                      </Button>
                    </Link>
                  </div>

                  {/* Multi-Key Credential List */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[var(--text-secondary)]">
                        API Keys ({providerCreds.length})
                      </span>
                      <Button
                        size="sm"
                        variant="outline"
                        icon={<Plus className="h-3.5 w-3.5" />}
                        onClick={() => openAddKeyModal(provider.id, providerCreds.length)}
                      >
                        Add API Key
                      </Button>
                    </div>

                    {providerCreds.length === 0 ? (
                      <p className="rounded-xl border border-dashed border-[var(--border-subtle)] p-3 text-center text-xs text-[var(--text-muted)]">
                        No API keys attached yet. Click &ldquo;Add API Key&rdquo; to add one or multiple keys.
                      </p>
                    ) : (
                      providerCreds.map((cred) => (
                        <div
                          key={cred.id}
                          className="space-y-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/55 p-3 text-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-semibold text-[var(--text-primary)]">
                                  {cred.label}
                                </span>
                                <span className="font-mono text-[var(--text-muted)]">
                                  {cred.keyPrefix}••••••••{cred.keyLast4}
                                </span>
                                <Badge
                                  variant={
                                    !cred.isEnabled
                                      ? 'default'
                                      : cred.validationStatus === 'valid'
                                        ? 'success'
                                        : cred.validationStatus === 'invalid'
                                          ? 'danger'
                                          : 'warning'
                                  }
                                >
                                  {!cred.isEnabled ? 'disabled' : cred.validationStatus}
                                </Badge>
                              </div>
                              <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                                Usage: {cred.usageCount ?? 0} call(s) · Tested:{' '}
                                {cred.lastValidatedAt
                                  ? new Date(cred.lastValidatedAt).toLocaleString()
                                  : 'Never'}{' '}
                                · Last used:{' '}
                                {cred.lastUsedAt
                                  ? new Date(cred.lastUsedAt).toLocaleString()
                                  : 'Never'}
                              </p>
                            </div>
                            <Switch
                              checked={cred.isEnabled}
                              onChange={(val) => void toggleCredentialEnabled(cred, val)}
                            />
                          </div>

                          {cred.lastErrorSummary && (
                            <p className="rounded-lg border border-rose-500/25 bg-rose-500/10 px-2.5 py-1.5 text-[11px] text-rose-300">
                              {cred.lastErrorSummary}
                            </p>
                          )}

                          <div className="flex flex-wrap gap-1.5 pt-1">
                            <Button
                              size="sm"
                              variant="secondary"
                              loading={busyKeyId === cred.id}
                              onClick={() => void validateSingleCredential(cred)}
                            >
                              Validate Key
                            </Button>
                            {provider.supportsModelDiscovery && (
                              <Button
                                size="sm"
                                variant="outline"
                                loading={busyKeyId === cred.id}
                                icon={<RefreshCw className="h-3 w-3" />}
                                onClick={() => void fetchModelsForKey(cred)}
                              >
                                Fetch Models
                              </Button>
                            )}
                            <Button
                              size="sm"
                              variant="ghost"
                              icon={<Edit3 className="h-3 w-3" />}
                              onClick={() => openEditKeyModal(cred)}
                            >
                              Edit
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              icon={<Trash2 className="h-3 w-3 text-rose-400" />}
                              onClick={() => setConfirmDeleteCred(cred)}
                            >
                              Delete
                            </Button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2 border-t border-[var(--border-subtle)] pt-3">
                    <Button size="sm" variant="ghost" onClick={() => openEditProvider(provider)}>
                      Edit Provider
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => void setDefaultProvider(provider.id)}>
                      Set Default
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => void setFallbackProvider(provider.id)}>
                      Set Fallback
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={<Trash2 className="h-3.5 w-3.5 text-rose-400" />}
                      onClick={() => setConfirmDeleteProv(provider)}
                    >
                      Remove
                    </Button>
                  </div>
                </CardBody>
              </Card>
            );
          })}
        </div>
      )}

      {/* Add / Edit Provider Modal */}
      <Modal
        open={providerModalOpen}
        onClose={() => setProviderModalOpen(false)}
        title={editingProvider ? `Edit ${editingProvider.displayName}` : 'Add AI Provider'}
        subtitle="Supports all 14 official integrations and future custom OpenAI-compatible endpoints"
      >
        <form onSubmit={handleSaveProvider} className="space-y-4">
          {!editingProvider && (
            <Select
              label="Provider Type"
              value={providerType}
              onChange={(e) => {
                const val = e.target.value;
                setProviderType(val);
                const preset = BUILTIN_PROVIDERS.find((p) => p.type === val);
                if (preset && !displayName) {
                  setDisplayName(preset.label);
                }
              }}
            >
              {BUILTIN_PROVIDERS.map((p) => (
                <option key={p.type} value={p.type}>
                  {p.label}
                </option>
              ))}
            </Select>
          )}
          {!editingProvider && providerType === 'custom' && (
            <Input
              label="Custom Provider Slug (Optional, e.g. deepinfra)"
              value={customSlug}
              onChange={(e) => setCustomSlug(e.target.value)}
              placeholder="custom"
            />
          )}
          <Input
            label="Display Name"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="e.g. Production Gemini"
            required
          />
          {(providerType === 'custom' || editingProvider?.baseUrl || baseUrl) && (
            <Input
              label="Base URL (OpenAI-Compatible)"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder="https://api.example.com/v1"
              required={providerType === 'custom'}
            />
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setProviderModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Save Provider</Button>
          </div>
        </form>
      </Modal>

      {/* Add / Edit API Key Modal */}
      <Modal
        open={Boolean(keyModalProviderId)}
        onClose={() => {
          setKeyModalProviderId(null);
          setEditingCred(null);
          setRawKeyInput('');
        }}
        title={editingCred ? `Edit API Key: ${editingCred.label}` : 'Add Encrypted API Key'}
        subtitle="Encrypted server-side with AES-256-GCM; never saved in browser storage"
      >
        <form onSubmit={handleSaveCredential} className="space-y-4">
          <Input
            label="Custom Key Name"
            value={keyLabel}
            onChange={(e) => setKeyLabel(e.target.value)}
            placeholder="e.g. Gemini Key 01"
            required
          />
          <div className="relative">
            <Input
              label={editingCred ? 'Replace Secret API Key (Leave blank to keep existing)' : 'Secret API Key'}
              type={showRawKey ? 'text' : 'password'}
              value={rawKeyInput}
              onChange={(e) => setRawKeyInput(e.target.value)}
              placeholder={editingCred ? 'Leave empty to only rename key' : 'Paste provider API key'}
              required={!editingCred}
              autoComplete="off"
            />
            <button
              type="button"
              onClick={() => setShowRawKey((s) => !s)}
              className="absolute top-7 right-2.5 rounded p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              aria-label={showRawKey ? 'Hide key' : 'Show key'}
            >
              {showRawKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              variant="ghost"
              onClick={() => {
                setKeyModalProviderId(null);
                setEditingCred(null);
                setRawKeyInput('');
              }}
            >
              Cancel
            </Button>
            <Button type="submit">Encrypt &amp; Save Key</Button>
          </div>
        </form>
      </Modal>

      {/* Delete Key Confirmation */}
      <Modal
        open={Boolean(confirmDeleteCred)}
        onClose={() => setConfirmDeleteCred(null)}
        title={`Delete API Key '${confirmDeleteCred?.label ?? ''}'?`}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setConfirmDeleteCred(null)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={() => void executeDeleteCredential()}>
              Delete Key
            </Button>
          </div>
        }
      >
        <p className="text-xs text-[var(--text-secondary)]">
          Removing this key revokes model discovery access and Playground testing using this credential.
        </p>
      </Modal>

      {/* Delete Provider Confirmation */}
      <Modal
        open={Boolean(confirmDeleteProv)}
        onClose={() => setConfirmDeleteProv(null)}
        title={`Remove Provider '${confirmDeleteProv?.displayName ?? ''}'?`}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setConfirmDeleteProv(null)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={() => void executeDeleteProvider()}>
              Remove Provider
            </Button>
          </div>
        }
      >
        <p className="text-xs text-[var(--text-secondary)]">
          Deleting a provider permanently removes its encrypted API keys and discovered models.
        </p>
      </Modal>
    </div>
  );
}
