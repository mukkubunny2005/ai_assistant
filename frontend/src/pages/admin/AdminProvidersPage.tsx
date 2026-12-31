import { Cpu, FlaskConical, KeyRound, Plus, RefreshCw, Server, Sparkles, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  DataTable,
  ErrorBanner,
  Input,
  LoadingState,
  Select,
  Switch,
  type TableColumn,
} from '../../components/ui';
import { useAppState } from '../../contexts/appStateStore';
import { useToast } from '../../contexts/toastStore';
import { apiClient, ApiClientError } from '../../services/apiClient';

interface AdminProviderRow {
  id: string;
  provider_type: string;
  display_name: string;
  is_enabled: boolean;
  is_default: boolean;
  is_global_admin_managed: boolean;
  allowed_plan_slugs: string[];
  connection_status: string;
  last_error_summary: string | null;
}

interface AdminModelRow {
  id: string;
  provider_id: string;
  model_identifier: string;
  display_name: string;
  source?: string;
  is_enabled: boolean;
  is_default: boolean;
  last_tested_at?: string | null;
  last_error_summary?: string | null;
  allowed_plan_slugs: string[];
}

interface AdminProvidersResponse {
  providers: AdminProviderRow[];
  models: AdminModelRow[];
  failed_provider_tests: number;
}

interface CatalogProvider {
  provider_type: string;
  label: string;
  default_base_url: string | null;
  supports_discovery: boolean;
  requires_base_url: boolean;
  auth_header: string;
}

const FALLBACK_CATALOG: CatalogProvider[] = [
  { provider_type: 'gemini', label: 'Google Gemini', default_base_url: 'https://generativelanguage.googleapis.com/v1beta', supports_discovery: true, requires_base_url: false, auth_header: 'x-goog-api-key' },
  { provider_type: 'openai', label: 'OpenAI', default_base_url: 'https://api.openai.com/v1', supports_discovery: true, requires_base_url: false, auth_header: 'Bearer' },
  { provider_type: 'anthropic', label: 'Anthropic Claude', default_base_url: 'https://api.anthropic.com/v1', supports_discovery: true, requires_base_url: false, auth_header: 'x-api-key' },
  { provider_type: 'groq', label: 'Groq', default_base_url: 'https://api.groq.com/openai/v1', supports_discovery: true, requires_base_url: false, auth_header: 'Bearer' },
  { provider_type: 'deepseek', label: 'DeepSeek', default_base_url: 'https://api.deepseek.com/v1', supports_discovery: true, requires_base_url: false, auth_header: 'Bearer' },
  { provider_type: 'xai', label: 'xAI', default_base_url: 'https://api.x.ai/v1', supports_discovery: true, requires_base_url: false, auth_header: 'Bearer' },
  { provider_type: 'mistral', label: 'Mistral', default_base_url: 'https://api.mistral.ai/v1', supports_discovery: true, requires_base_url: false, auth_header: 'Bearer' },
  { provider_type: 'cohere', label: 'Cohere', default_base_url: 'https://api.cohere.com/v2', supports_discovery: true, requires_base_url: false, auth_header: 'Bearer' },
  { provider_type: 'perplexity', label: 'Perplexity', default_base_url: 'https://api.perplexity.ai', supports_discovery: false, requires_base_url: false, auth_header: 'Bearer' },
  { provider_type: 'together', label: 'Together AI', default_base_url: 'https://api.together.xyz/v1', supports_discovery: true, requires_base_url: false, auth_header: 'Bearer' },
  { provider_type: 'fireworks', label: 'Fireworks AI', default_base_url: 'https://api.fireworks.ai/inference/v1', supports_discovery: true, requires_base_url: false, auth_header: 'Bearer' },
  { provider_type: 'cerebras', label: 'Cerebras', default_base_url: 'https://api.cerebras.ai/v1', supports_discovery: true, requires_base_url: false, auth_header: 'Bearer' },
  { provider_type: 'openrouter', label: 'OpenRouter', default_base_url: 'https://openrouter.ai/api/v1', supports_discovery: true, requires_base_url: false, auth_header: 'Bearer' },
  { provider_type: 'custom', label: 'Custom OpenAI-Compatible Provider', default_base_url: null, supports_discovery: true, requires_base_url: true, auth_header: 'Bearer' },
];

export function AdminProvidersPage() {
  const { accessToken } = useAppState();
  const { addToast } = useToast();

  const [data, setData] = useState<AdminProvidersResponse | null>(null);
  const [catalog, setCatalog] = useState<CatalogProvider[]>(FALLBACK_CATALOG);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [providerType, setProviderType] = useState('gemini');
  const [displayName, setDisplayName] = useState('');
  const [initialModelId, setInitialModelId] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [planAccessPreset, setPlanAccessPreset] = useState('all');
  const [creating, setCreating] = useState(false);

  // PDF Add Model Workflow state (draft -> bounded test -> enable)
  const [modelProviderId, setModelProviderId] = useState('');
  const [modelIdentifier, setModelIdentifier] = useState('');
  const [modelDisplayName, setModelDisplayName] = useState('');
  const [modelKey, setModelKey] = useState('');
  const [enableImmediately, setEnableImmediately] = useState(false);
  const [modelAdding, setModelAdding] = useState(false);
  const [testingModelId, setTestingModelId] = useState<string | null>(null);
  const [testingProviderId, setTestingProviderId] = useState<string | null>(null);

  const handleAddDraftModel = async (e: FormEvent) => {
    e.preventDefault();
    const targetPid = modelProviderId || data?.providers?.[0]?.id;
    if (!accessToken || !targetPid || !modelIdentifier.trim() || !modelDisplayName.trim()) return;
    setModelAdding(true);
    try {
      const createdModel = await apiClient.post<{ id: string; model_identifier: string }>(
        `/admin/providers/${targetPid}/models`,
        {
          model_identifier: modelIdentifier.trim(),
          display_name: modelDisplayName.trim(),
          api_key: modelKey.trim() || null,
          capabilities: ['chat'],
          allowed_plan_slugs: ['free', 'pro', 'premium'],
          is_enabled: enableImmediately,
        },
        accessToken,
      );
      setModelIdentifier('');
      setModelDisplayName('');
      setModelKey('');
      setEnableImmediately(false);

      // Automatically verify the added model by sending "hello" to the real API.
      const testRes = await apiClient.post<{
        status: string;
        connection_label?: string;
        reply_preview?: string;
        latency_ms: number;
        error_summary?: string | null;
      }>(`/admin/models/${createdModel.id}/test`, {}, accessToken);

      if (testRes.status === 'passed') {
        addToast({
          title: `Connected — ${createdModel.model_identifier} (${testRes.latency_ms} ms)`,
          description: testRes.reply_preview
            ? `Replied to "hello": "${testRes.reply_preview}"`
            : 'Live "hello" verification succeeded.',
          type: 'success',
        });
      } else {
        addToast({
          title: `Error — ${createdModel.model_identifier}`,
          description: testRes.error_summary || 'Model rejected the live "hello" test request.',
          type: 'error',
        });
      }
      await loadProviders();
    } catch (err) {
      addToast({ title: err instanceof Error ? err.message : 'Failed to add model', type: 'error' });
    } finally {
      setModelAdding(false);
    }
  };

  const handleBoundedTestModel = async (modelId: string) => {
    if (!accessToken) return;
    setTestingModelId(modelId);
    try {
      const res = await apiClient.post<{
        status: string;
        connection_label?: string;
        reply_preview?: string;
        model_identifier?: string;
        latency_ms: number;
        error_summary?: string | null;
      }>(`/admin/models/${modelId}/test`, {}, accessToken);
      if (res.status === 'passed') {
        addToast({
          title: `Connected (${res.latency_ms} ms)`,
          description: res.reply_preview
            ? `Sent "hello" → Replied: "${res.reply_preview}"`
            : `Live "hello" test passed for ${res.model_identifier ?? 'model'}.`,
          type: 'success',
        });
      } else {
        addToast({
          title: `Error — ${res.model_identifier ?? 'Model test failed'}`,
          description: res.error_summary || 'No reply received from provider.',
          type: 'error',
        });
      }
      await loadProviders();
    } catch (err) {
      addToast({ title: err instanceof Error ? err.message : 'Model test failed', type: 'error' });
    } finally {
      setTestingModelId(null);
    }
  };

  const loadProviders = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.get<AdminProvidersResponse>('/admin/providers', accessToken);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load AI providers.');
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    if (!accessToken) return;
    let active = true;
    apiClient
      .get<CatalogProvider[]>('/providers/catalog', accessToken)
      .then((list) => {
        if (active && Array.isArray(list) && list.length > 0) setCatalog(list);
      })
      .catch(() => {});
    apiClient
      .get<AdminProvidersResponse>('/admin/providers', accessToken)
      .then((res) => {
        if (!active) return;
        setData(res);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load AI providers.');
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [accessToken]);

  const handleCreateGlobalProvider = async (e: FormEvent) => {
    e.preventDefault();
    if (!accessToken || !displayName.trim()) return;
    setCreating(true);
    const allowedPlanSlugs =
      planAccessPreset === 'paid'
        ? ['pro', 'premium']
        : planAccessPreset === 'premium'
          ? ['premium']
          : ['free', 'pro', 'premium'];

    try {
      const createdProv = await apiClient.post<{ id: string }>(
        '/admin/providers',
        {
          provider_type: providerType,
          display_name: displayName.trim(),
          base_url: baseUrl.trim() || null,
          api_key: apiKey.trim() || null,
          allowed_plan_slugs: allowedPlanSlugs,
        },
        accessToken,
      );
      const modelIdToAdd = initialModelId.trim();
      const hadKey = Boolean(apiKey.trim());
      setDisplayName('');
      setInitialModelId('');
      setBaseUrl('');
      setApiKey('');
      if (modelIdToAdd && createdProv?.id) {
        const createdModel = await apiClient.post<{ id: string; model_identifier: string }>(
          `/admin/providers/${createdProv.id}/models`,
          {
            model_identifier: modelIdToAdd,
            display_name: modelIdToAdd,
            capabilities: ['chat'],
            allowed_plan_slugs: allowedPlanSlugs,
            is_enabled: true,
          },
          accessToken,
        );
        if (hadKey && createdModel?.id) {
          const testRes = await apiClient.post<{
            status: string;
            reply_preview?: string;
            latency_ms: number;
            error_summary?: string | null;
          }>(`/admin/models/${createdModel.id}/test`, {}, accessToken);
          if (testRes.status === 'passed') {
            addToast({
              title: `Connected — ${createdModel.model_identifier} (${testRes.latency_ms} ms)`,
              description: testRes.reply_preview
                ? `Sent "hello" → Replied: "${testRes.reply_preview}"`
                : 'Model verified and ready in Chatbot.',
              type: 'success',
            });
          } else {
            addToast({
              title: `Error — ${createdModel.model_identifier}`,
              description: testRes.error_summary || 'API key or model check failed.',
              type: 'error',
            });
          }
        } else {
          addToast({
            title: `Provider & model "${createdModel.model_identifier}" saved`,
            description: 'Add a valid API key to run live "hello" verification.',
            type: 'warning',
          });
        }
      } else if (hadKey && createdProv?.id) {
        const provTest = await apiClient.post<{ status: string; error_summary?: string; latency_ms?: number }>(
          `/providers/${createdProv.id}/test`,
          {},
          accessToken,
        );
        addToast({
          title: provTest.status === 'success' ? `Connected (${provTest.latency_ms ?? 0} ms)` : 'Error — API key check failed',
          description: provTest.error_summary || 'Global AI provider saved.',
          type: provTest.status === 'success' ? 'success' : 'error',
        });
      } else {
        addToast({
          title: 'Global AI provider saved',
          description: 'Add a model via "Model ID for Chatbot" or "Add Model Workflow" below so it appears in Chatbot.',
          type: 'success',
        });
      }
      await loadProviders();
    } catch (err) {
      addToast({
        title: 'Provider creation failed',
        description: err instanceof ApiClientError ? err.message : 'Request failed.',
        type: 'error',
      });
    } finally {
      setCreating(false);
    }
  };

  const handleTestProvider = async (providerId: string) => {
    if (!accessToken) return;
    setTestingProviderId(providerId);
    try {
      const res = await apiClient.post<{
        status: string;
        model_identifier?: string | null;
        latency_ms?: number | null;
        error_summary?: string | null;
        response_preview?: string | null;
      }>(`/providers/${providerId}/test`, {}, accessToken);
      const isOk = res.status === 'success';
      addToast({
        title: isOk
          ? `Connected${res.model_identifier ? ` — ${res.model_identifier}` : ''} (${res.latency_ms ?? 0} ms)`
          : `Error${res.model_identifier ? ` — ${res.model_identifier}` : ''}`,
        description: isOk
          ? res.response_preview
            ? `Sent "hello" → Replied: "${res.response_preview}"`
            : res.error_summary || 'Live connection check passed.'
          : res.error_summary || 'API key or model verification failed.',
        type: isOk ? 'success' : 'error',
      });
      await loadProviders();
    } catch (err) {
      addToast({
        title: 'Error — Test failed',
        description: err instanceof ApiClientError ? err.message : 'Provider connection check failed.',
        type: 'error',
      });
    } finally {
      setTestingProviderId(null);
    }
  };

  const handleDiscoverModels = async (providerId: string) => {
    if (!accessToken) return;
    try {
      const res = await apiClient.post<{
        test_log?: { status?: string; error_summary?: string | null };
        models?: AdminModelRow[];
      }>(`/models/discover/${providerId}`, { enable_discovered: false }, accessToken);
      if (res.test_log?.status === 'failed') {
        addToast({
          title: 'Model discovery failed',
          description: res.test_log.error_summary || 'Provider rejected discovery request.',
          type: 'error',
        });
        return;
      }
      const count = res.models?.length ?? 0;
      addToast({
        title: `Discovered ${count} reference model(s)`,
        description: 'Discovered lists stay disabled and hidden from Chatbot. Add exact models via Add Model Workflow.',
        type: 'info',
      });
      await loadProviders();
    } catch (err) {
      addToast({
        title: 'Model discovery failed',
        description: err instanceof ApiClientError ? err.message : 'Failed to fetch models.',
        type: 'error',
      });
    }
  };

  const handleDeleteProvider = async (provider: AdminProviderRow) => {
    if (!accessToken) return;
    try {
      await apiClient.del(`/admin/providers/${provider.id}`, accessToken);
      addToast({ title: `Removed provider ${provider.display_name}`, type: 'info' });
      await loadProviders();
    } catch (err) {
      addToast({
        title: 'Provider delete failed',
        description: err instanceof Error ? err.message : 'Could not remove provider.',
        type: 'error',
      });
    }
  };

  const handleDeleteModel = async (model: AdminModelRow) => {
    if (!accessToken) return;
    try {
      const res = await apiClient.del<{ deleted: boolean; provider_deleted?: boolean }>(
        `/admin/models/${model.id}`,
        accessToken,
      );
      addToast({
        title: res.provider_deleted
          ? `Removed ${model.display_name} & its provider entry`
          : `Removed ${model.display_name}`,
        type: 'info',
      });
      await loadProviders();
    } catch (err) {
      addToast({
        title: 'Delete failed',
        description: err instanceof Error ? err.message : 'Could not remove model.',
        type: 'error',
      });
    }
  };

  const updateModelAccess = async (model: AdminModelRow, patch: Partial<AdminModelRow>) => {
    if (!accessToken) return;
    try {
      await apiClient.patch(`/admin/models/${model.id}`, patch, accessToken);
      addToast({ title: `Updated ${model.display_name}`, type: 'success' });
      await loadProviders();
    } catch (err) {
      addToast({
        title: 'Model update failed',
        description: err instanceof Error ? err.message : 'Could not update model.',
        type: 'error',
      });
    }
  };

  if (loading && !data) {
    return <LoadingState label="Loading global providers & plan models..." />;
  }

  const providerCols: TableColumn<AdminProviderRow>[] = [
    {
      key: 'name',
      header: 'Provider',
      render: (row) => (
        <div>
          <p className="font-medium text-[var(--text-primary)]">{row.display_name}</p>
          <p className="text-xs text-[var(--text-muted)]">
            {row.provider_type} • Plans: {(row.allowed_plan_slugs ?? []).join(', ')}
          </p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Connection',
      render: (row) => (
        <div className="space-y-1">
          <Badge
            variant={
              row.connection_status === 'connected'
                ? 'success'
                : row.connection_status === 'error'
                  ? 'danger'
                  : 'warning'
            }
          >
            {row.connection_status}
          </Badge>
          {row.last_error_summary && <p className="max-w-xs truncate text-[11px] text-rose-400">{row.last_error_summary}</p>}
        </div>
      ),
    },
    {
      key: 'scope',
      header: 'Scope',
      render: (row) => (
        <Badge variant={row.is_global_admin_managed ? 'violet' : 'default'}>
          {row.is_global_admin_managed ? 'Global Platform' : 'User Scoped'}
        </Badge>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (row) => (
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            loading={testingProviderId === row.id}
            icon={<FlaskConical className="h-3.5 w-3.5" />}
            onClick={() => void handleTestProvider(row.id)}
          >
            Test Key
          </Button>
          <Button
            variant="secondary"
            size="sm"
            icon={<Sparkles className="h-3.5 w-3.5" />}
            onClick={() => void handleDiscoverModels(row.id)}
          >
            Discover Models
          </Button>
          <Button
            variant="outline"
            size="sm"
            icon={<Trash2 className="h-3.5 w-3.5" />}
            onClick={() => void handleDeleteProvider(row)}
          >
            Remove
          </Button>
        </div>
      ),
    },
  ];

  const modelCols: TableColumn<AdminModelRow>[] = [
    {
      key: 'model',
      header: 'Model',
      render: (row) => (
        <div>
          <p className="font-medium text-[var(--text-primary)]">{row.display_name}</p>
          <p className="font-mono text-xs text-[var(--text-muted)]">{row.model_identifier}</p>
        </div>
      ),
    },
    {
      key: 'source',
      header: 'Source',
      render: (row) => (
        <Badge variant={!row.source || row.source === 'manual' ? 'violet' : 'default'}>
          {!row.source || row.source === 'manual' ? 'Added (Chatbot)' : 'Discovered'}
        </Badge>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => {
        if (!row.last_tested_at) {
          return <Badge variant="warning">Untested</Badge>;
        }
        if (row.last_error_summary) {
          return (
            <div className="space-y-1">
              <Badge variant="danger">Error</Badge>
              <p className="max-w-xs truncate text-[11px] text-rose-400" title={row.last_error_summary}>
                {row.last_error_summary}
              </p>
            </div>
          );
        }
        return <Badge variant="success">Connected</Badge>;
      },
    },
    {
      key: 'enabled',
      header: 'Enabled',
      render: (row) => (
        <Switch
          checked={row.is_enabled}
          onChange={(checked) => void updateModelAccess(row, { is_enabled: checked })}
        />
      ),
    },
    {
      key: 'plans',
      header: 'Allowed Plans',
      render: (row) => {
        const key = row.allowed_plan_slugs.includes('free')
          ? 'all'
          : row.allowed_plan_slugs.includes('pro')
            ? 'paid'
            : 'premium';
        return (
          <Select
            value={key}
            onChange={(e) => {
              const v = e.target.value;
              const next =
                v === 'all' ? ['free', 'pro', 'premium'] : v === 'paid' ? ['pro', 'premium'] : ['premium'];
              void updateModelAccess(row, { allowed_plan_slugs: next });
            }}
          >
            <option value="all">Free, Pro, Premium</option>
            <option value="paid">Pro & Premium Only</option>
            <option value="premium">Premium Only</option>
          </Select>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[var(--text-primary)]">Global AI Providers & Model Access</h2>
          <p className="text-xs text-[var(--text-muted)]">
            Configure backend-managed provider keys and restrict models by subscription tier.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant={data && data.failed_provider_tests > 0 ? 'warning' : 'success'}>
            Failed Provider Tests: {data?.failed_provider_tests ?? 0}
          </Badge>
          <Button
            variant="outline"
            size="sm"
            icon={<RefreshCw className="h-3.5 w-3.5" />}
            onClick={() => void loadProviders()}
            loading={loading}
          >
            Refresh
          </Button>
        </div>
      </div>

      {error && <ErrorBanner title="Failed to load global providers" message={error} />}

      <Card>
        <CardHeader
          title={`Predefined AI Provider Catalog (${catalog.length} Engines)`}
          subtitle="Click any built-in provider to pre-fill the secure configuration form below — zero API keys are hardcoded"
          icon={<Sparkles className="h-4 w-4" />}
        />
        <CardBody>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-5 xl:grid-cols-7">
            {catalog.map((cat) => {
              const selected = providerType === cat.provider_type;
              return (
                <button
                  key={cat.provider_type}
                  type="button"
                  onClick={() => {
                    setProviderType(cat.provider_type);
                    setDisplayName(`${cat.label} Primary`);
                    setBaseUrl(cat.default_base_url ?? '');
                  }}
                  className={`rounded-xl border p-2.5 text-left transition ${
                    selected
                      ? 'border-[var(--border-strong)] bg-[var(--accent-soft)] shadow-[0_0_14px_-6px_rgba(168,85,247,0.7)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]/55 hover:border-[var(--border-strong)]'
                  }`}
                >
                  <p className="truncate text-xs font-semibold text-[var(--text-primary)]">{cat.label}</p>
                  <p className="mt-0.5 text-[10px] text-[var(--text-muted)]">
                    {cat.supports_discovery ? 'Auto-discover' : 'Manual ID'}
                  </p>
                </button>
              );
            })}
          </div>
        </CardBody>
      </Card>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Card>
          <CardHeader
            title="Add Global Provider"
            subtitle="Encrypted server-side with AES-256-GCM"
            icon={<Plus className="h-4 w-4" />}
          />
          <CardBody>
            <form onSubmit={(e) => void handleCreateGlobalProvider(e)} className="space-y-3.5">
              <Select
                label="Provider Type (14 Built-In)"
                value={providerType}
                onChange={(e) => {
                  const next = e.target.value;
                  setProviderType(next);
                  const found = catalog.find((c) => c.provider_type === next);
                  if (found) setBaseUrl(found.default_base_url ?? '');
                }}
              >
                {catalog.map((cat) => (
                  <option key={cat.provider_type} value={cat.provider_type}>
                    {cat.label} ({cat.provider_type})
                  </option>
                ))}
              </Select>
              <Input
                label="Provider Display Name"
                placeholder="e.g. Google Gemini Primary"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                required
              />
              <Input
                label="Model ID for Chatbot (Optional)"
                placeholder="e.g. gemini-3.5-flash-lite"
                value={initialModelId}
                onChange={(e) => setInitialModelId(e.target.value)}
              />
              {providerType === 'custom' && (
                <Input
                  label="Base URL (Required for Custom)"
                  placeholder="https://api.example.com/v1"
                  value={baseUrl}
                  onChange={(e) => setBaseUrl(e.target.value)}
                  required
                />
              )}
              <Input
                label="API Key (Optional at creation)"
                type="password"
                placeholder="Never returned to frontend after save"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
              />
              <Select
                label="Default Plan Access"
                value={planAccessPreset}
                onChange={(e) => setPlanAccessPreset(e.target.value)}
              >
                <option value="all">Free, Pro, Premium</option>
                <option value="paid">Pro & Premium Only</option>
                <option value="premium">Premium Only</option>
              </Select>
              <Button type="submit" className="w-full" icon={<KeyRound className="h-4 w-4" />} loading={creating}>
                Save Global Provider
              </Button>
            </form>
          </CardBody>
        </Card>

        <Card className="xl:col-span-2">
          <CardHeader title="Configured Providers" icon={<Server className="h-4 w-4" />} />
          <CardBody className="p-0">
            <DataTable
              columns={providerCols}
              data={data?.providers ?? []}
              rowKey={(row) => row.id}
              emptyTitle="No global providers registered"
              emptyDescription="Add a provider on the left to manage platform AI routing."
            />
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Add Model Workflow (Draft → Test → Enable)"
          subtitle="Enter exact provider model ID, optional encrypted key, test connectivity, then enable for plans"
          icon={<Sparkles className="h-4 w-4" />}
        />
        <CardBody>
          <form onSubmit={(e) => void handleAddDraftModel(e)} className="grid grid-cols-1 gap-3 md:grid-cols-4">
            <Select
              label="Provider"
              value={modelProviderId || data?.providers?.[0]?.id || ''}
              onChange={(e) => setModelProviderId(e.target.value)}
            >
              {(data?.providers ?? []).map((p) => (
                <option key={p.id} value={p.id}>{p.display_name}</option>
              ))}
            </Select>
            <Input
              label="Exact Model ID"
              placeholder="gemini-3.5-flash-lite / gpt-4o-mini"
              value={modelIdentifier}
              onChange={(e) => setModelIdentifier(e.target.value)}
              required
            />
            <Input
              label="Display Name"
              placeholder="Gemini 3.5 Flash Lite"
              value={modelDisplayName}
              onChange={(e) => setModelDisplayName(e.target.value)}
              required
            />
            <Input
              label="Per-Model API Key (Optional)"
              type="password"
              placeholder="Encrypted & masked after save"
              value={modelKey}
              onChange={(e) => setModelKey(e.target.value)}
            />
            <div className="md:col-span-4 flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[var(--text-secondary)]">
                <input
                  type="checkbox"
                  checked={enableImmediately}
                  onChange={(e) => setEnableImmediately(e.target.checked)}
                  className="h-4 w-4 rounded border-[var(--border-strong)] accent-violet-500"
                />
                <span>Enable immediately for Chatbot (only models added here appear in Chatbot)</span>
              </label>
              <Button type="submit" loading={modelAdding} disabled={!data?.providers?.length} icon={<Plus className="h-4 w-4" />}>
                {enableImmediately ? 'Add & Enable Model' : 'Save Draft Model'}
              </Button>
            </div>
          </form>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Model Plan Permissions"
          subtitle="Control which subscription tiers can invoke each model"
          icon={<Cpu className="h-4 w-4" />}
        />
        <CardBody className="p-0">
          <DataTable
            columns={[
              ...modelCols,
              {
                key: 'bounded_test',
                header: 'Actions',
                render: (row) => (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      loading={testingModelId === row.id}
                      icon={<FlaskConical className="h-3.5 w-3.5" />}
                      onClick={() => void handleBoundedTestModel(row.id)}
                    >
                      Test Model
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      icon={<Trash2 className="h-3.5 w-3.5" />}
                      onClick={() => void handleDeleteModel(row)}
                    >
                      Remove
                    </Button>
                  </div>
                ),
              },
            ]}
            data={(data?.models ?? []).filter((m) => !m.source || m.source === 'manual')}
            rowKey={(row) => row.id}
            emptyTitle="No models added yet"
            emptyDescription="Add a model above using Model ID for Chatbot or Add Model Workflow."
          />
        </CardBody>
      </Card>
    </div>
  );
}
