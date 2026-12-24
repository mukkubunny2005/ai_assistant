import { Cpu, FlaskConical, KeyRound, Plus, RefreshCw, Server, Sparkles } from 'lucide-react';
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
  Modal,
  Select,
  Switch,
  type TableColumn,
} from '../../components/ui';
import { useAppState } from '../../contexts/appStateStore';
import { useToast } from '../../contexts/toastStore';
import { apiClient, ApiClientError } from '../../services/apiClient';

interface AdminCredentialRow {
  id: string;
  label: string;
  key_prefix: string;
  key_last4: string;
  is_enabled: boolean;
  validation_status: string;
}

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
  credentials: AdminCredentialRow[];
}

interface AdminModelRow {
  id: string;
  provider_id: string;
  model_identifier: string;
  display_name: string;
  capabilities: string[];
  context_window: number;
  max_output_limit: number;
  is_enabled: boolean;
  is_default: boolean;
  last_tested_at: string | null;
  last_error_summary: string | null;
  allowed_plan_slugs: string[];
  api_keys: Array<{ id: string; label: string; key_last4: string; validation_status: string }>;
}

interface AdminProvidersResponse {
  providers: AdminProviderRow[];
  models: AdminModelRow[];
  failed_provider_tests: number;
}

export function AdminProvidersPage() {
  const { accessToken } = useAppState();
  const { addToast } = useToast();

  const [data, setData] = useState<AdminProvidersResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [providerType, setProviderType] = useState('openai');
  const [displayName, setDisplayName] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [planAccessPreset, setPlanAccessPreset] = useState('all');
  const [creating, setCreating] = useState(false);
  const [credentialProvider, setCredentialProvider] = useState<AdminProviderRow | null>(null);
  const [credentialToRotate, setCredentialToRotate] = useState<AdminCredentialRow | null>(null);
  const [credentialToDelete, setCredentialToDelete] = useState<{ providerId: string; credential: AdminCredentialRow } | null>(null);
  const [credentialLabel, setCredentialLabel] = useState('Platform API Key');
  const [credentialValue, setCredentialValue] = useState('');
  const [savingCredential, setSavingCredential] = useState(false);
  const [selectedCredentialByProvider, setSelectedCredentialByProvider] = useState<Record<string, string>>({});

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
      await apiClient.post(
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
      setDisplayName('');
      setBaseUrl('');
      setApiKey('');
      addToast({
        title: 'Global AI provider saved',
        description: 'Credentials are AES-256-GCM encrypted on the backend.',
        type: 'success',
      });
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

  const handleAddCredential = async (e: FormEvent) => {
    e.preventDefault();
    if (!accessToken || !credentialProvider || !credentialValue.trim()) return;
    setSavingCredential(true);
    try {
      const payload = { label: credentialLabel.trim() || 'Platform API Key', api_key: credentialValue.trim() };
      if (credentialToRotate) {
        await apiClient.patch(
          `/admin/providers/${credentialProvider.id}/credentials/${credentialToRotate.id}`,
          payload,
          accessToken,
        );
      } else {
        await apiClient.post(
          `/admin/providers/${credentialProvider.id}/credentials`,
          payload,
          accessToken,
        );
      }
      addToast({
        title: credentialToRotate ? 'API key rotated' : 'API key added securely',
        description: 'The secret is encrypted and its previous model access must be re-tested.',
        type: 'success',
      });
      setCredentialProvider(null);
      setCredentialToRotate(null);
      setCredentialValue('');
      await loadProviders();
    } catch (err) {
      addToast({
        title: 'Could not add API key',
        description: err instanceof ApiClientError ? err.message : 'Request failed.',
        type: 'error',
      });
    } finally {
      setSavingCredential(false);
    }
  };

  const handleToggleCredential = async (
    providerId: string,
    credential: AdminCredentialRow,
    isEnabled: boolean,
  ) => {
    if (!accessToken) return;
    try {
      await apiClient.patch(
        `/admin/providers/${providerId}/credentials/${credential.id}`,
        { is_enabled: isEnabled },
        accessToken,
      );
      addToast({ title: isEnabled ? 'API key enabled' : 'API key disabled', type: 'success' });
      await loadProviders();
    } catch (err) {
      addToast({
        title: 'API key update failed',
        description: err instanceof ApiClientError ? err.message : 'Request failed.',
        type: 'error',
      });
    }
  };

  const handleDeleteCredential = async () => {
    if (!accessToken || !credentialToDelete) return;
    try {
      await apiClient.del(
        `/admin/providers/${credentialToDelete.providerId}/credentials/${credentialToDelete.credential.id}`,
        accessToken,
      );
      addToast({ title: 'API key deleted', type: 'warning' });
      setCredentialToDelete(null);
      await loadProviders();
    } catch (err) {
      addToast({
        title: 'API key deletion failed',
        description: err instanceof ApiClientError ? err.message : 'Request failed.',
        type: 'error',
      });
    }
  };

  const handleTestProvider = async (providerId: string, credentialId?: string) => {
    if (!accessToken) return;
    try {
      const res = await apiClient.post<{ status: string; summary: string }>(
        `/admin/providers/${providerId}/test${credentialId ? `?credential_id=${encodeURIComponent(credentialId)}` : ''}`,
        {},
        accessToken,
      );
      addToast({
        title: `Provider test: ${res.status}`,
        description: res.summary,
        type: res.status === 'success' ? 'success' : 'error',
      });
      await loadProviders();
    } catch (err) {
      addToast({
        title: 'Test failed',
        description: err instanceof ApiClientError ? err.message : 'Provider connection check failed.',
        type: 'error',
      });
    }
  };

  const handleDiscoverModels = async (providerId: string, credentialId?: string) => {
    if (!accessToken) return;
    try {
      const res = await apiClient.post<{ discovered: number }>(`/admin/providers/${providerId}/models/discover${credentialId ? `?credential_id=${encodeURIComponent(credentialId)}` : ''}`, {}, accessToken);
      addToast({ title: `Synced ${res.discovered} model(s)`, type: 'success' });
      await loadProviders();
    } catch (err) {
      addToast({
        title: 'Model discovery failed',
        description: err instanceof ApiClientError ? err.message : 'Failed to fetch models.',
        type: 'error',
      });
    }
  };

  const handleTestModel = async (model: AdminModelRow) => {
    if (!accessToken) return;
    try {
      const res = await apiClient.post<{ status: string; summary: string; latency_ms?: number }>(
        `/admin/models/${model.id}/test`,
        {},
        accessToken,
      );
      addToast({
        title: `Model test: ${res.status}`,
        description: res.latency_ms ? `${res.summary} (${res.latency_ms} ms)` : res.summary,
        type: res.status === 'success' ? 'success' : 'error',
      });
      await loadProviders();
    } catch (err) {
      addToast({
        title: 'Model test failed',
        description: err instanceof ApiClientError ? err.message : 'Could not test this model.',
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
      key: 'credentials',
      header: 'API Keys',
      render: (row) => (
        <div className="space-y-1">
          {(row.credentials ?? []).length === 0 ? (
            <span className="text-xs text-[var(--text-muted)]">No key configured</span>
          ) : (
            row.credentials.map((credential) => (
              <div key={credential.id} className="flex flex-wrap items-center gap-1.5 text-xs">
                <span>{credential.label}</span>
                <span className="font-mono text-[var(--text-muted)]">••{credential.key_last4}</span>
                <Badge variant={credential.is_enabled && credential.validation_status === 'valid' ? 'success' : 'warning'}>
                  {credential.is_enabled ? credential.validation_status : 'disabled'}
                </Badge>
                <Switch
                  checked={credential.is_enabled}
                  onChange={(enabled) => void handleToggleCredential(row.id, credential, enabled)}
                />
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setCredentialProvider(row);
                    setCredentialToRotate(credential);
                    setCredentialLabel(credential.label);
                    setCredentialValue('');
                  }}
                >
                  Rotate
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setCredentialToDelete({ providerId: row.id, credential })}
                >
                  Delete
                </Button>
              </div>
            ))
          )}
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
      render: (row) => {
        const enabledCredentials = row.credentials.filter((credential) => credential.is_enabled);
        const configuredCredentialId = selectedCredentialByProvider[row.id];
        const selectedCredentialId = enabledCredentials.some(
          (credential) => credential.id === configuredCredentialId,
        )
          ? configuredCredentialId
          : enabledCredentials[0]?.id ?? '';
        return (
          <div className="flex min-w-[240px] flex-col gap-2">
            <Select
              value={selectedCredentialId}
              onChange={(e) => setSelectedCredentialByProvider((prev) => ({ ...prev, [row.id]: e.target.value }))}
            >
              {enabledCredentials.length === 0 ? (
                <option value="">No enabled API key</option>
              ) : (
                enabledCredentials.map((credential) => (
                  <option key={credential.id} value={credential.id}>
                    {credential.label} (••{credential.key_last4})
                  </option>
                ))
              )}
            </Select>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="ghost"
                size="sm"
                icon={<Plus className="h-3.5 w-3.5" />}
                onClick={() => {
                  setCredentialProvider(row);
                  setCredentialToRotate(null);
                  setCredentialLabel('Platform API Key');
                  setCredentialValue('');
                }}
              >
                Add Key
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={!selectedCredentialId}
                icon={<FlaskConical className="h-3.5 w-3.5" />}
                onClick={() => void handleTestProvider(row.id, selectedCredentialId)}
              >
                Test Key
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={!selectedCredentialId}
                icon={<Sparkles className="h-3.5 w-3.5" />}
                onClick={() => void handleDiscoverModels(row.id, selectedCredentialId)}
              >
                Discover Models
              </Button>
            </div>
          </div>
        );
      },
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
          <p className="text-[11px] text-[var(--text-muted)]">
            Context: {row.context_window.toLocaleString()} · Max output: {row.max_output_limit.toLocaleString()}
          </p>
          <div className="mt-1 flex flex-wrap gap-1">
            {row.capabilities.map((capability) => (
              <Badge key={capability} variant="default">{capability}</Badge>
            ))}
          </div>
          {row.last_error_summary && (
            <p className="mt-1 text-[11px] text-rose-400">{row.last_error_summary}</p>
          )}
        </div>
      ),
    },
    {
      key: 'api_keys',
      header: 'Mapped API Key(s)',
      render: (row) => (
        <div className="space-y-1">
          {(row.api_keys ?? []).length === 0 ? (
            <span className="text-xs text-[var(--text-muted)]">No mapped key</span>
          ) : (
            row.api_keys.map((key) => (
              <div key={key.id} className="text-xs">
                {key.label} <span className="font-mono text-[var(--text-muted)]">••{key.key_last4}</span>
              </div>
            ))
          )}
        </div>
      ),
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
      key: 'test',
      header: 'Live Test',
      render: (row) => (
        <Button size="sm" variant="secondary" onClick={() => void handleTestModel(row)}>
          Test Model
        </Button>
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

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Card>
          <CardHeader
            title="Add Global Provider"
            subtitle="Encrypted server-side with AES-256-GCM"
            icon={<Plus className="h-4 w-4" />}
          />
          <CardBody>
            <form onSubmit={(e) => void handleCreateGlobalProvider(e)} className="space-y-3.5">
              <Select label="Provider Type" value={providerType} onChange={(e) => setProviderType(e.target.value)}>
                <option value="openai">OpenAI</option>
                <option value="gemini">Google Gemini</option>
                <option value="anthropic">Anthropic Claude</option>
                <option value="groq">Groq</option>
                <option value="custom_openai">Custom OpenAI-Compatible</option>
              </Select>
              <Input
                label="Display Name"
                placeholder="Platform Gemini Primary"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                required
              />
              {providerType === 'custom_openai' && (
                <Input
                  label="Base URL"
                  placeholder="https://api.example.com/v1"
                  value={baseUrl}
                  onChange={(e) => setBaseUrl(e.target.value)}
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
          title="Model Plan Permissions"
          subtitle="Control which subscription tiers can invoke each model"
          icon={<Cpu className="h-4 w-4" />}
        />
        <CardBody className="p-0">
          <DataTable
            columns={modelCols}
            data={data?.models ?? []}
            rowKey={(row) => row.id}
            emptyTitle="No models synced yet"
            emptyDescription="Discover models from any configured provider above."
          />
        </CardBody>
      </Card>
      <Modal
        open={Boolean(credentialProvider)}
        onClose={() => setCredentialProvider(null)}
        title={credentialProvider ? `${credentialToRotate ? 'Rotate' : 'Add'} API Key · ${credentialProvider.display_name}` : 'Add API Key'}
        subtitle="The key is encrypted on the backend. Its plaintext is never returned."
      >
        <form onSubmit={(e) => void handleAddCredential(e)} className="space-y-3">
          <Input
            label="Key Label"
            value={credentialLabel}
            onChange={(e) => setCredentialLabel(e.target.value)}
            required
          />
          <Input
            label="API Key"
            type="password"
            value={credentialValue}
            onChange={(e) => setCredentialValue(e.target.value)}
            placeholder="Paste provider API key"
            required
          />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" type="button" onClick={() => setCredentialProvider(null)}>
              Cancel
            </Button>
            <Button type="submit" loading={savingCredential}>
              {credentialToRotate ? 'Rotate Encrypted Key' : 'Save Encrypted Key'}
            </Button>
          </div>
        </form>
      </Modal>
      <Modal
        open={Boolean(credentialToDelete)}
        onClose={() => setCredentialToDelete(null)}
        title="Delete API Key?"
        subtitle="This removes the encrypted key and its model access mappings. This action cannot be undone."
      >
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setCredentialToDelete(null)}>
            Cancel
          </Button>
          <Button variant="danger" onClick={() => void handleDeleteCredential()}>
            Delete API Key
          </Button>
        </div>
      </Modal>
    </div>
  );
}
