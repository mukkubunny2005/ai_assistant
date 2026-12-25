import { Cpu, FlaskConical, Plus, RefreshCw, Search, Trash2 } from 'lucide-react';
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
import type { AIModel, ModelCapability } from '../types/domain';

const ALL_CAPS: ModelCapability[] = ['chat', 'streaming', 'vision', 'tools', 'json'];

export function ModelsPage() {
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

  const [providerFilter, setProviderFilter] = useState('all');
  const [keyFilter, setKeyFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [discoverProviderId, setDiscoverProviderId] = useState('');
  const [discoverCredId, setDiscoverCredId] = useState('');
  const [manualModalOpen, setManualModalOpen] = useState(false);
  const [detailModel, setDetailModel] = useState<AIModel | null>(null);
  const [confirmRemoveModel, setConfirmRemoveModel] = useState<AIModel | null>(null);
  const [discovering, setDiscovering] = useState(false);
  const [testingModelId, setTestingModelId] = useState<string | null>(null);

  const [newProviderId, setNewProviderId] = useState('');
  const [newCredId, setNewCredId] = useState('');
  const [newIdentifier, setNewIdentifier] = useState('');
  const [newDisplayName, setNewDisplayName] = useState('');
  const [newContext, setNewContext] = useState('128000');
  const [newMaxOutput, setNewMaxOutput] = useState('8192');
  const [newCaps, setNewCaps] = useState<ModelCapability[]>(['chat', 'streaming']);

  if (isLoadingData) {
    return <LoadingState label="Loading AI models..." />;
  }

  const userProviders = providers.filter((provider) => !provider.isGlobalAdminManaged);
  const filteredProviderIsUserOwned = userProviders.some((provider) => provider.id === providerFilter);
  const effectiveDiscoverProvId =
    discoverProviderId || (filteredProviderIsUserOwned ? providerFilter : userProviders[0]?.id ?? '');
  const discoverKeys = credentials.filter(
    (c) => c.providerId === effectiveDiscoverProvId && c.isEnabled,
  );
  const effectiveDiscoverCredId =
    (discoverKeys.some((k) => k.id === discoverCredId) ? discoverCredId : discoverKeys[0]?.id) ?? '';

  const filterKeys =
    providerFilter === 'all'
      ? credentials
      : credentials.filter((c) => c.providerId === providerFilter);

  const filteredModels = models.filter((m) => {
    const matchesProvider = providerFilter === 'all' || m.providerId === providerFilter;
    const matchesKey =
      keyFilter === 'all' ||
      m.discoveredByCredentialId === keyFilter ||
      (m.accessibleCredentialIds ?? []).includes(keyFilter);
    const q = search.trim().toLowerCase();
    const matchesQuery =
      !q ||
      m.displayName.toLowerCase().includes(q) ||
      m.modelIdentifier.toLowerCase().includes(q);
    return matchesProvider && matchesKey && matchesQuery;
  });

  const handleDiscover = async () => {
    if (!accessToken) {
      addToast({ title: 'Authentication required', type: 'error' });
      return;
    }
    if (!effectiveDiscoverProvId) {
      addToast({ title: 'Add an AI provider first', type: 'warning' });
      return;
    }
    if (!effectiveDiscoverCredId) {
      addToast({ title: 'Select an enabled API key for this provider first', type: 'warning' });
      return;
    }
    setDiscovering(true);
    try {
      const res = await apiClient.post<{
        models: unknown[];
        test_log: { status: string; error_summary: string };
      }>(
        `/models/discover/${effectiveDiscoverProvId}`,
        { credential_id: effectiveDiscoverCredId, enable_discovered: false },
        accessToken,
      );
      await refreshBackendState();
      addToast({
        title:
          res.test_log.status === 'success'
            ? `Fetched ${res.models.length} model(s)`
            : 'Model discovery failed',
        description:
          res.test_log.status === 'success'
            ? 'Enable models below before making them available in AI Chat & AI Configuration.'
            : res.test_log.error_summary,
        type: res.test_log.status === 'success' ? 'success' : 'error',
      });
    } catch (err) {
      addToast({
        title: 'Model discovery failed',
        description: err instanceof Error ? err.message : 'Backend error',
        type: 'error',
      });
    } finally {
      setDiscovering(false);
    }
  };

  const toggleCapability = (cap: ModelCapability) => {
    setNewCaps((prev) =>
      prev.includes(cap) ? prev.filter((c) => c !== cap) : [...prev, cap],
    );
  };

  const handleAddManualModel = async (e: FormEvent) => {
    e.preventDefault();
    if (!accessToken) return;
    const resolvedProviderId = newProviderId || userProviders[0]?.id;
    if (!resolvedProviderId || !newIdentifier.trim() || !newDisplayName.trim()) {
      addToast({ title: 'Provider, model identifier, and display name are required', type: 'error' });
      return;
    }

    try {
      await apiClient.post(
        '/models/manual',
        {
          provider_id: resolvedProviderId,
          credential_id: newCredId || null,
          model_identifier: newIdentifier.trim(),
          display_name: newDisplayName.trim(),
          capabilities: newCaps.length > 0 ? newCaps : ['chat'],
          context_window: Number(newContext) || 32768,
          max_output_limit: Number(newMaxOutput) || 4096,
          is_enabled: false,
          notes: 'Manually registered model entry.',
        },
        accessToken,
      );
      await refreshBackendState();
      setManualModalOpen(false);
      setNewIdentifier('');
      setNewDisplayName('');
      addToast({ title: 'Manual model added (enable when ready)', type: 'success' });
    } catch (err) {
      addToast({
        title: 'Failed to register model',
        description: err instanceof Error ? err.message : 'Backend error',
        type: 'error',
      });
    }
  };

  const toggleModelEnabled = async (model: AIModel, isEnabled: boolean) => {
    if (!accessToken) return;
    await apiClient.patch(`/models/${model.id}`, { is_enabled: isEnabled }, accessToken);
    await refreshBackendState();
    addToast({
      title: `${model.displayName} ${isEnabled ? 'enabled' : 'disabled'}`,
      type: isEnabled ? 'success' : 'info',
    });
  };

  const testModelNow = async (model: AIModel) => {
    if (!accessToken) return;
    setTestingModelId(model.id);
    try {
      const credParam =
        keyFilter !== 'all' && (model.accessibleCredentialIds ?? []).includes(keyFilter)
          ? `?credential_id=${encodeURIComponent(keyFilter)}`
          : '';
      const res = await apiClient.post<{
        status: string;
        latency_ms: number | null;
        error_summary: string | null;
      }>(`/models/${model.id}/test${credParam}`, {}, accessToken);
      await refreshBackendState();
      addToast({
        title: res.status === 'success' ? 'Model verified live' : 'Model test failed',
        description: `${res.error_summary ?? ''}${res.latency_ms !== null ? ` (${res.latency_ms} ms)` : ''}`,
        type: res.status === 'success' ? 'success' : 'error',
      });
    } finally {
      setTestingModelId(null);
    }
  };

  const removeModel = async () => {
    if (!accessToken || !confirmRemoveModel) return;
    await apiClient.del(`/models/${confirmRemoveModel.id}`, accessToken);
    setConfirmRemoveModel(null);
    await refreshBackendState();
    addToast({ title: 'Model removed from catalog', type: 'warning' });
  };

  const manualProviderCreds = credentials.filter(
    (c) => c.providerId === (newProviderId || userProviders[0]?.id) && c.isEnabled,
  );

  return (
    <div className="space-y-6">
      {/* Discovery Bar: Provider -> API Key -> Fetch Models */}
      <Card>
        <CardHeader
          title="Discover Provider Models"
          subtitle="Select a provider and specific API key to fetch real available models (new models start disabled until approved)"
          icon={<RefreshCw className="h-4 w-4" />}
        />
        <CardBody>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Select
              label="Provider"
              value={effectiveDiscoverProvId}
              onChange={(e) => {
                setDiscoverProviderId(e.target.value);
                setDiscoverCredId('');
              }}
            >
              {providers.length === 0 ? (
                <option value="">No providers added</option>
              ) : (
                userProviders.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.displayName}
                  </option>
                ))
              )}
            </Select>
            <Select
              label="API Key"
              value={effectiveDiscoverCredId}
              onChange={(e) => setDiscoverCredId(e.target.value)}
            >
              {discoverKeys.length === 0 ? (
                <option value="">No enabled keys</option>
              ) : (
                discoverKeys.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.label} ({k.keyPrefix}••{k.keyLast4})
                  </option>
                ))
              )}
            </Select>
            <div className="flex items-end gap-2 lg:col-span-2">
              <Button
                variant="primary"
                loading={discovering}
                icon={<RefreshCw className="h-4 w-4" />}
                onClick={handleDiscover}
              >
                Fetch / Refresh Models
              </Button>
              <Button
                variant="outline"
                icon={<Plus className="h-4 w-4" />}
                onClick={() => setManualModalOpen(true)}
              >
                Add Manual Model
              </Button>
            </div>
          </div>
        </CardBody>
      </Card>

      {/* Search & Filters */}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="relative">
          <Search className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-[var(--text-muted)]" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search model name or ID..."
            className="pl-9"
          />
        </div>
        <Select
          aria-label="Filter by Provider"
          value={providerFilter}
          onChange={(e) => {
            setProviderFilter(e.target.value);
            setKeyFilter('all');
          }}
        >
          <option value="all">All Providers</option>
          {providers.map((p) => (
            <option key={p.id} value={p.id}>
              {p.displayName}
            </option>
          ))}
        </Select>
        <Select
          aria-label="Filter by API Key"
          value={keyFilter}
          onChange={(e) => setKeyFilter(e.target.value)}
        >
          <option value="all">All API Keys</option>
          {filterKeys.map((k) => (
            <option key={k.id} value={k.id}>
              {k.label} ({k.keyPrefix}••{k.keyLast4})
            </option>
          ))}
        </Select>
      </div>

      {filteredModels.length === 0 ? (
        <EmptyState
          title="No AI Models Found"
          description="Fetch models using an API key above or register a manual model identifier for providers without listing APIs."
          action={
            <div className="flex gap-2">
              <Button variant="secondary" onClick={handleDiscover}>
                Fetch Models
              </Button>
              <Button onClick={() => setManualModalOpen(true)}>Add Manual Model</Button>
            </div>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredModels.map((model) => {
            const prov = providers.find((p) => p.id === model.providerId);
            const accessCreds = credentials.filter((c) =>
              (model.accessibleCredentialIds ?? []).includes(c.id),
            );
            const isAvailable = model.isGlobalAdminManaged || accessCreds.length > 0 || model.source === 'manual';

            return (
              <Card key={model.id}>
                <CardHeader
                  title={model.displayName}
                  subtitle={`${prov?.displayName ?? 'Provider'} · ${model.modelIdentifier}`}
                  icon={<Cpu className="h-4 w-4" />}
                  action={
                    model.isGlobalAdminManaged ? (
                      <Badge variant="violet">Platform managed</Badge>
                    ) : (
                      <Switch
                        checked={model.isEnabled}
                        onChange={(checked) => void toggleModelEnabled(model, checked)}
                      />
                    )
                  }
                />
                <CardBody className="space-y-3 text-xs">
                  <div className="flex flex-wrap gap-1.5">
                    <Badge variant={model.isEnabled ? 'success' : 'warning'}>
                      {model.isEnabled ? 'Enabled for Chat' : 'Disabled (Discovered)'}
                    </Badge>
                    <Badge variant={isAvailable ? 'info' : 'danger'}>
                      {isAvailable ? 'Accessible' : 'Key Restricted'}
                    </Badge>
                    {(model.isDefault || aiConfig.defaultModelId === model.id) && (
                      <Badge variant="violet">Default</Badge>
                    )}
                    <Badge variant="default">{model.source}</Badge>
                  </div>

                  <div>
                    <p className="mb-1 text-[11px] font-medium text-[var(--text-muted)]">
                      Associated API Keys:
                    </p>
                    {model.isGlobalAdminManaged ? (
                      <span className="text-[11px] text-[var(--text-muted)]">Managed securely by the platform administrator</span>
                    ) : accessCreds.length === 0 ? (
                      <span className="text-[11px] text-[var(--text-muted)]">No mapped key</span>
                    ) : (
                      <div className="flex flex-wrap gap-1">
                        {accessCreds.map((c) => (
                          <Badge key={c.id} variant="default">
                            {c.label}
                          </Badge>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {model.capabilities.map((cap) => (
                      <Badge key={cap} variant="default">
                        {cap}
                      </Badge>
                    ))}
                  </div>

                  <div className="space-y-0.5 text-[11px] text-[var(--text-muted)]">
                    <p>
                      Last discovered:{' '}
                      {model.lastDiscoveredAt
                        ? new Date(model.lastDiscoveredAt).toLocaleString()
                        : '—'}
                    </p>
                    <p>
                      Last tested:{' '}
                      {model.lastTestedAt ? new Date(model.lastTestedAt).toLocaleString() : 'Never'}
                    </p>
                  </div>

                  {model.lastErrorSummary && (
                    <p className="rounded-lg border border-rose-500/25 bg-rose-500/10 px-2.5 py-1.5 text-[11px] text-rose-300">
                      {model.lastErrorSummary}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--border-subtle)] pt-3">
                    {!model.isGlobalAdminManaged && (
                      <>
                        <Button
                          size="sm"
                          variant="secondary"
                          loading={testingModelId === model.id}
                          icon={<FlaskConical className="h-3.5 w-3.5" />}
                          onClick={() => void testModelNow(model)}
                        >
                          Test
                        </Button>
                      </>
                    )}
                    <Button size="sm" variant="ghost" onClick={() => setDetailModel(model)}>
                      Details
                    </Button>
                    {!model.isGlobalAdminManaged && (
                      <Button
                        size="sm"
                        variant="ghost"
                        icon={<Trash2 className="h-3.5 w-3.5 text-rose-400" />}
                        onClick={() => setConfirmRemoveModel(model)}
                      >
                        Remove
                      </Button>
                    )}
                  </div>
                </CardBody>
              </Card>
            );
          })}
        </div>
      )}

      {/* Add Manual Model Modal */}
      <Modal
        open={manualModalOpen}
        onClose={() => setManualModalOpen(false)}
        title="Add Manual Model"
        subtitle="Fallback option for custom endpoints or providers without listing APIs (e.g. Perplexity)"
      >
        <form onSubmit={handleAddManualModel} className="space-y-4">
          <Select
            label="Provider"
            value={newProviderId || userProviders[0]?.id || ''}
            onChange={(e) => {
              setNewProviderId(e.target.value);
              setNewCredId('');
            }}
          >
            {userProviders.map((p) => (
              <option key={p.id} value={p.id}>
                {p.displayName}
              </option>
            ))}
          </Select>
          <Select
            label="Associated API Key (Optional)"
            value={newCredId}
            onChange={(e) => setNewCredId(e.target.value)}
          >
            <option value="">Any provider key</option>
            {manualProviderCreds.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label} ({c.keyPrefix}••{c.keyLast4})
              </option>
            ))}
          </Select>
          <Input
            label="Exact Model ID"
            value={newIdentifier}
            onChange={(e) => setNewIdentifier(e.target.value)}
            placeholder="e.g. sonar-pro"
            required
          />
          <Input
            label="Display Name"
            value={newDisplayName}
            onChange={(e) => setNewDisplayName(e.target.value)}
            placeholder="e.g. Sonar Pro"
            required
          />
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Context Window"
              type="number"
              value={newContext}
              onChange={(e) => setNewContext(e.target.value)}
            />
            <Input
              label="Max Output Tokens"
              type="number"
              value={newMaxOutput}
              onChange={(e) => setNewMaxOutput(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-[var(--text-secondary)]">Capabilities</span>
            <div className="flex flex-wrap gap-2">
              {ALL_CAPS.map((cap) => (
                <button
                  key={cap}
                  type="button"
                  onClick={() => toggleCapability(cap)}
                  className={`rounded-lg border px-2.5 py-1 text-xs ${
                    newCaps.includes(cap)
                      ? 'border-[var(--border-strong)] bg-[var(--accent-soft)] text-[var(--accent-neon)]'
                      : 'border-[var(--border-subtle)] text-[var(--text-muted)]'
                  }`}
                >
                  {cap}
                </button>
              ))}
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setManualModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Register Model</Button>
          </div>
        </form>
      </Modal>

      {/* Details Modal */}
      <Modal
        open={Boolean(detailModel)}
        onClose={() => setDetailModel(null)}
        title={detailModel?.displayName ?? 'Model Details'}
        subtitle={detailModel?.modelIdentifier}
      >
        {detailModel && (
          <div className="space-y-3 text-xs text-[var(--text-secondary)]">
            <div className="grid grid-cols-2 gap-2">
              <div>Source: {detailModel.source}</div>
              <div>Status: {detailModel.isEnabled ? 'Enabled' : 'Disabled'}</div>
              <div>Context window: {detailModel.contextWindow.toLocaleString()}</div>
              <div>Max output: {detailModel.maxOutputLimit.toLocaleString()}</div>
            </div>
            {detailModel.lastErrorSummary && (
              <p className="rounded-lg border border-rose-500/25 bg-rose-500/10 p-2.5 text-rose-300">
                Last error: {detailModel.lastErrorSummary}
              </p>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <Link to="/ai-config">
                <Button variant="secondary" size="sm">
                  Configure as Default
                </Button>
              </Link>
              {!detailModel.isGlobalAdminManaged && (
                <Link to="/playground">
                  <Button size="sm">Open in Playground</Button>
                </Link>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Remove Model Confirmation */}
      <Modal
        open={Boolean(confirmRemoveModel)}
        onClose={() => setConfirmRemoveModel(null)}
        title={`Remove Model '${confirmRemoveModel?.displayName ?? ''}'?`}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setConfirmRemoveModel(null)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={() => void removeModel()}>
              Remove Model
            </Button>
          </div>
        }
      >
        <p className="text-xs text-[var(--text-secondary)]">
          This removes the model configuration and key access mapping from Supabase. You can re-discover or add it again anytime.
        </p>
      </Modal>
    </div>
  );
}
