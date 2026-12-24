import {
  AlertCircle,
  Bot,
  Check,
  Clock,
  Copy,
  Eraser,
  FlaskConical,
  MessageSquarePlus,
  RefreshCw,
  Send,
  ShieldAlert,
  Square,
  User,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { MarkdownRenderer } from '../components/chat/MarkdownRenderer';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  DataTable,
  EmptyState,
  ErrorBanner,
  Select,
  Textarea,
  type TableColumn,
} from '../components/ui';
import { useAppState } from '../contexts/appStateStore';
import { useToast } from '../contexts/toastStore';
import { API_BASE_URL, apiClient } from '../services/apiClient';
import type { ProviderErrorCategory, ProviderTestLog } from '../types/domain';

interface PlaygroundSession {
  id: string;
  title: string;
  provider_id: string | null;
  credential_id: string | null;
  model_id: string | null;
  created_at: string;
  updated_at: string;
}

interface PlaygroundMessage {
  id: string;
  session_id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  provider_id: string | null;
  credential_id: string | null;
  model_identifier: string | null;
  status: 'completed' | 'error';
  latency_ms: number | null;
  usage_metadata: Record<string, unknown> | null;
  usage_source: string;
  error_category: string | null;
  error_message: string | null;
  created_at: string;
}

const ERROR_TAXONOMY: { category: ProviderErrorCategory; meaning: string }[] = [
  { category: 'invalid_api_key', meaning: 'Upstream rejected API key format or value' },
  { category: 'unauthorized', meaning: 'Credential lacks permission for requested model/org' },
  { category: 'rate_limit', meaning: 'Requests or tokens per minute exceeded' },
  { category: 'insufficient_quota', meaning: 'Billing or free-tier quota exhausted' },
  { category: 'model_not_found', meaning: 'Selected model ID unavailable for this credential' },
  { category: 'provider_unavailable', meaning: 'Upstream service returned 5xx outage' },
  { category: 'network_error', meaning: 'Timeout, DNS failure, or TLS connection error' },
  { category: 'unsupported_operation', meaning: 'Provider does not support requested endpoint' },
];

export function PlaygroundPage() {
  const { providers, models, credentials, testLogs, accessToken, refreshBackendState } =
    useAppState();
  const { addToast } = useToast();
  const [searchParams] = useSearchParams();

  const initialProv = searchParams.get('provider') ?? providers[0]?.id ?? '';
  const initialKey = searchParams.get('key') ?? '';

  const [selectedProviderId, setSelectedProviderId] = useState(initialProv);
  const resolvedProviderId =
    providers.some((p) => p.id === selectedProviderId) ? selectedProviderId : providers[0]?.id ?? '';

  const providerKeys = credentials.filter((c) => c.providerId === resolvedProviderId);
  const [selectedCredId, setSelectedCredId] = useState(initialKey);
  const resolvedCredId = providerKeys.some((k) => k.id === selectedCredId)
    ? selectedCredId
    : (providerKeys.find((k) => k.isEnabled)?.id ?? providerKeys[0]?.id ?? '');

  // Filter models accessible through the exact selected API key
  const keyModels = models.filter((m) => {
    if (m.providerId !== resolvedProviderId) return false;
    if (!resolvedCredId) return true;
    const acc = m.accessibleCredentialIds ?? [];
    if (acc.length > 0) return acc.includes(resolvedCredId);
    if (m.discoveredByCredentialId) return m.discoveredByCredentialId === resolvedCredId;
    return m.source === 'manual';
  });

  const [selectedModelRowId, setSelectedModelRowId] = useState('');
  const resolvedModelRowId = keyModels.some((m) => m.id === selectedModelRowId)
    ? selectedModelRowId
    : (keyModels[0]?.id ?? '');

  const selectedProvider = providers.find((p) => p.id === resolvedProviderId);
  const selectedCredential = providerKeys.find((c) => c.id === resolvedCredId);
  const selectedModel = keyModels.find((m) => m.id === resolvedModelRowId);

  const [sessions, setSessions] = useState<PlaygroundSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string>('');
  const [messages, setMessages] = useState<PlaygroundMessage[]>([]);
  const [promptInput, setPromptInput] = useState('');
  const [sending, setSending] = useState(false);
  const [testingConn, setTestingConn] = useState(false);
  const [discovering, setDiscovering] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [lastOutcome, setLastOutcome] = useState<{
    success: boolean;
    status: string;
    message: string;
    latencyMs: number | null;
  } | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  const loadSessions = useCallback(async () => {
    if (!accessToken) return;
    const rows = await apiClient.get<PlaygroundSession[]>('/playground/sessions', accessToken);
    setSessions(rows);
  }, [accessToken]);

  useEffect(() => {
    if (!accessToken) return;
    let active = true;
    apiClient
      .get<PlaygroundSession[]>('/playground/sessions', accessToken)
      .then((rows) => {
        if (!active) return;
        setSessions(rows);
        if (rows[0]) {
          setActiveSessionId((prev) => prev || rows[0].id);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [accessToken]);

  useEffect(() => {
    if (!accessToken || !activeSessionId) return;
    let active = true;
    apiClient
      .get<PlaygroundMessage[]>(`/playground/sessions/${activeSessionId}/messages`, accessToken)
      .then((rows) => {
        if (active) setMessages(rows);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [accessToken, activeSessionId]);

  const createNewPlaygroundChat = async () => {
    if (!accessToken || !selectedProvider || !selectedCredential || !selectedModel) {
      addToast({
        title: 'Select Provider, API Key, and Model first',
        type: 'warning',
      });
      return null;
    }
    const created = await apiClient.post<PlaygroundSession>(
      '/playground/sessions',
      {
        title: `${selectedProvider.displayName} · ${selectedModel.modelIdentifier}`,
        provider_id: selectedProvider.id,
        credential_id: selectedCredential.id,
        model_id: selectedModel.id,
      },
      accessToken,
    );
    setSessions((prev) => [created, ...prev]);
    setActiveSessionId(created.id);
    setMessages([]);
    return created;
  };

  const handleTestConnection = async () => {
    if (!accessToken || !selectedProvider || !selectedCredential) {
      addToast({ title: 'Select a provider and API key first', type: 'warning' });
      return;
    }
    setTestingConn(true);
    try {
      const res = await apiClient.post<{
        status: string;
        latency_ms: number | null;
        error_summary: string | null;
      }>(
        '/playground/test-connection',
        {
          provider_id: selectedProvider.id,
          credential_id: selectedCredential.id,
          model_identifier: selectedModel?.modelIdentifier || null,
        },
        accessToken,
      );
      await refreshBackendState();
      const ok = res.status === 'success';
      setLastOutcome({
        success: ok,
        status: ok ? 'Connected' : 'Connection Failed',
        message: res.error_summary ?? 'Verification completed.',
        latencyMs: res.latency_ms,
      });
      addToast({
        title: ok ? 'Key connection verified' : 'Key connection failed',
        type: ok ? 'success' : 'error',
      });
    } catch (err) {
      setLastOutcome({
        success: false,
        status: 'Request Error',
        message: err instanceof Error ? err.message : 'Test connection failed.',
        latencyMs: null,
      });
    } finally {
      setTestingConn(false);
    }
  };

  const handleDiscoverModels = async () => {
    if (!accessToken || !selectedProvider || !selectedCredential) {
      addToast({ title: 'Select a provider and API key first', type: 'warning' });
      return;
    }
    setDiscovering(true);
    try {
      const res = await apiClient.post<{
        test_log: { status: string; latency_ms: number | null; error_summary: string | null };
        models: unknown[];
      }>(
        `/models/discover/${selectedProvider.id}`,
        { credential_id: selectedCredential.id, enable_discovered: false },
        accessToken,
      );
      await refreshBackendState();
      const ok = res.test_log.status === 'success';
      setLastOutcome({
        success: ok,
        status: ok ? `Fetched ${res.models.length} model(s)` : 'Discovery Failed',
        message: res.test_log.error_summary ?? '',
        latencyMs: res.test_log.latency_ms,
      });
      addToast({
        title: ok ? `Fetched ${res.models.length} models for '${selectedCredential.label}'` : 'Discovery failed',
        type: ok ? 'success' : 'error',
      });
    } finally {
      setDiscovering(false);
    }
  };

  const handleSendMessage = async (e: FormEvent) => {
    e.preventDefault();
    const text = promptInput.trim();
    if (!text || sending) return;
    if (!accessToken || !selectedProvider || !selectedCredential || !selectedModel) {
      addToast({
        title: 'Select Provider, API Key, and Model before sending a message',
        type: 'warning',
      });
      return;
    }

    let targetSessionId = activeSessionId;
    if (!targetSessionId) {
      const created = await createNewPlaygroundChat();
      if (!created) return;
      targetSessionId = created.id;
    }

    setPromptInput('');
    setSending(true);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const resp = await fetch(
        `${API_BASE_URL}/playground/sessions/${targetSessionId}/messages`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({
            prompt: text,
            provider_id: selectedProvider.id,
            credential_id: selectedCredential.id,
            model_id: selectedModel.id,
          }),
          signal: controller.signal,
        },
      );
      const data = await resp.json().catch(() => null);
      if (!resp.ok) {
        const msg = data?.error?.message ?? `Request failed (HTTP ${resp.status})`;
        throw new Error(msg);
      }
      const uMsg = data.user_message as PlaygroundMessage;
      const aMsg = data.assistant_message as PlaygroundMessage;
      setMessages((prev) => [...prev, uMsg, aMsg]);
      setLastOutcome({
        success: aMsg.status === 'completed',
        status: aMsg.status === 'completed' ? 'Response Received' : aMsg.error_category ?? 'Upstream Error',
        message:
          aMsg.status === 'completed'
            ? `Model ${aMsg.model_identifier} responded via ${selectedCredential.label}.`
            : aMsg.error_message ?? 'Provider returned an error.',
        latencyMs: aMsg.latency_ms,
      });
      await Promise.all([refreshBackendState(), loadSessions()]);
    } catch (err) {
      const aborted = err instanceof DOMException && err.name === 'AbortError';
      addToast({
        title: aborted ? 'Generation request stopped' : 'Playground request failed',
        description: aborted ? 'Request cancelled cleanly in browser.' : err instanceof Error ? err.message : undefined,
        type: aborted ? 'warning' : 'error',
      });
    } finally {
      abortRef.current = null;
      setSending(false);
    }
  };

  const handleClearChat = async () => {
    if (!accessToken || !activeSessionId) return;
    await apiClient.del(`/playground/sessions/${activeSessionId}/messages`, accessToken);
    setMessages([]);
    addToast({ title: 'Playground chat cleared', type: 'info' });
  };

  const copyText = async (id: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId(null), 1500);
  };

  const columns: TableColumn<ProviderTestLog>[] = [
    {
      key: 'provider',
      header: 'Provider & Model',
      render: (row) => (
        <div>
          <div className="font-medium text-[var(--text-primary)]">{row.providerName}</div>
          <div className="font-mono text-xs text-[var(--text-muted)]">{row.modelIdentifier}</div>
        </div>
      ),
    },
    {
      key: 'type',
      header: 'Test Type',
      render: (row) => <Badge variant="violet">{row.testType}</Badge>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => (
        <Badge variant={row.status === 'success' ? 'success' : 'danger'}>{row.status}</Badge>
      ),
    },
    {
      key: 'latency',
      header: 'Latency',
      render: (row) => (
        <span className="tabular-nums font-mono text-xs text-[var(--text-muted)]">
          {row.latencyMs !== null ? `${row.latencyMs} ms` : '—'}
        </span>
      ),
    },
    {
      key: 'summary',
      header: 'Result Summary',
      render: (row) => <span className="text-xs text-[var(--text-secondary)]">{row.summary}</span>,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Exact Selection Bar: Provider -> API Key -> Available Model */}
      <Card>
        <CardHeader
          title="API Playground — Live Provider, Key & Model Testing"
          subtitle="Manually choose Provider, exact API Key, and an accessible Model. No silent fallback or key switching."
          icon={<FlaskConical className="h-4 w-4" />}
          action={
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="secondary"
                loading={testingConn}
                onClick={() => void handleTestConnection()}
              >
                Test Connection
              </Button>
              <Button
                size="sm"
                variant="outline"
                loading={discovering}
                icon={<RefreshCw className="h-3.5 w-3.5" />}
                onClick={() => void handleDiscoverModels()}
              >
                Fetch Models
              </Button>
            </div>
          }
        />
        <CardBody className="space-y-4">
          {providers.length === 0 ? (
            <EmptyState
              title="No Providers Configured"
              description="Add a provider and API key on the Providers & Keys page before running live tests."
            />
          ) : (
            <div className="grid gap-4 md:grid-cols-3">
              <Select
                id="pg-provider"
                label="1. Provider"
                value={resolvedProviderId}
                onChange={(e) => {
                  setSelectedProviderId(e.target.value);
                  setSelectedCredId('');
                  setSelectedModelRowId('');
                }}
              >
                {providers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.displayName} ({p.providerType})
                  </option>
                ))}
              </Select>

              <Select
                id="pg-cred"
                label="2. API Key"
                value={resolvedCredId}
                onChange={(e) => {
                  setSelectedCredId(e.target.value);
                  setSelectedModelRowId('');
                }}
              >
                {providerKeys.length === 0 ? (
                  <option value="">No API keys for this provider</option>
                ) : (
                  providerKeys.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label} ({c.keyPrefix}••{c.keyLast4}) {!c.isEnabled ? '[Disabled]' : ''}
                    </option>
                  ))
                )}
              </Select>

              <Select
                id="pg-model"
                label="3. Available Model"
                value={resolvedModelRowId}
                onChange={(e) => setSelectedModelRowId(e.target.value)}
              >
                {keyModels.length === 0 ? (
                  <option value="">No models discovered for this key yet</option>
                ) : (
                  keyModels.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.displayName} ({m.modelIdentifier})
                    </option>
                  ))
                )}
              </Select>
            </div>
          )}

          {selectedProvider && selectedCredential && (
            <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)]">
              <Badge variant="violet">Provider: {selectedProvider.displayName}</Badge>
              <Badge variant={selectedCredential.isEnabled ? 'info' : 'danger'}>
                Key: {selectedCredential.label} ({selectedCredential.keyPrefix}••{selectedCredential.keyLast4})
              </Badge>
              <Badge variant={selectedModel ? 'success' : 'warning'}>
                Model: {selectedModel?.modelIdentifier ?? 'None selected'}
              </Badge>
            </div>
          )}

          {lastOutcome && (
            <div
              className={`rounded-xl border p-3 text-xs ${
                lastOutcome.success
                  ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                  : 'border-rose-500/35 bg-rose-500/10 text-rose-300'
              }`}
            >
              <div className="flex items-center justify-between font-semibold">
                <span>{lastOutcome.status}</span>
                {lastOutcome.latencyMs !== null && (
                  <span className="font-mono">{lastOutcome.latencyMs} ms</span>
                )}
              </div>
              <p className="mt-1 text-[var(--text-secondary)]">{lastOutcome.message}</p>
            </div>
          )}
        </CardBody>
      </Card>

      {/* Real Chat Testing Workspace + Error Taxonomy */}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="flex flex-col lg:col-span-2">
          <CardHeader
            title="Live Chat Test Console"
            subtitle="Direct backend-to-provider requests with real latency, token usage, and upstream errors"
            action={
              <div className="flex flex-wrap items-center gap-2">
                <Select
                  aria-label="Playground Session"
                  value={activeSessionId}
                  onChange={(e) => setActiveSessionId(e.target.value)}
                >
                  <option value="">New / Unsaved Session</option>
                  {sessions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title}
                    </option>
                  ))}
                </Select>
                <Button
                  size="sm"
                  variant="secondary"
                  icon={<MessageSquarePlus className="h-3.5 w-3.5" />}
                  onClick={() => void createNewPlaygroundChat()}
                >
                  New Chat
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  icon={<Eraser className="h-3.5 w-3.5" />}
                  onClick={() => void handleClearChat()}
                  disabled={!activeSessionId || messages.length === 0}
                >
                  Clear Chat
                </Button>
              </div>
            }
          />
          <CardBody className="flex flex-1 flex-col gap-4">
            <div className="min-h-[280px] max-h-[460px] flex-1 space-y-3 overflow-y-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/60 p-4">
              {messages.length === 0 ? (
                <EmptyState
                  title="Ready to Test Live AI Responses"
                  description="Select a Provider, API Key, and Model above, then send a message below."
                />
              ) : (
                messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex gap-2.5 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    {msg.role !== 'user' && (
                      <div className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent-neon)]">
                        <Bot className="h-4 w-4" />
                      </div>
                    )}
                    <div
                      className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs ${
                        msg.role === 'user'
                          ? 'bg-gradient-to-br from-violet-600 to-purple-700 text-white'
                          : msg.status === 'error'
                            ? 'border border-rose-500/40 bg-rose-500/10 text-rose-200'
                            : 'surface-elevated text-[var(--text-primary)]'
                      }`}
                    >
                      {msg.status === 'error' ? (
                        <div className="space-y-1">
                          <div className="flex items-center gap-1.5 font-semibold text-rose-300">
                            <AlertCircle className="h-3.5 w-3.5" />
                            <span>{msg.error_category || 'Upstream Error'}</span>
                          </div>
                          <p>{msg.error_message || 'Provider request failed.'}</p>
                        </div>
                      ) : msg.role === 'assistant' ? (
                        <MarkdownRenderer content={msg.content} />
                      ) : (
                        <p className="whitespace-pre-wrap">{msg.content}</p>
                      )}
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-1.5 text-[10px] opacity-80">
                        <span>
                          {new Date(msg.created_at).toLocaleTimeString()}
                          {msg.model_identifier ? ` · ${msg.model_identifier}` : ''}
                          {msg.latency_ms !== null ? ` · ${msg.latency_ms} ms` : ''}
                          {msg.usage_source === 'provider_reported' && msg.usage_metadata
                            ? ` · Tokens: ${JSON.stringify(msg.usage_metadata)}`
                            : msg.role === 'assistant'
                              ? ' · Tokens: Not reported'
                              : ''}
                        </span>
                        {msg.role === 'assistant' && msg.content && (
                          <button
                            type="button"
                            onClick={() => void copyText(msg.id, msg.content)}
                            className="inline-flex items-center gap-1 hover:text-[var(--accent-neon)]"
                          >
                            {copiedId === msg.id ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                            {copiedId === msg.id ? 'Copied' : 'Copy'}
                          </button>
                        )}
                      </div>
                    </div>
                    {msg.role === 'user' && (
                      <div className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--bg-elevated)] text-[var(--text-secondary)]">
                        <User className="h-4 w-4" />
                      </div>
                    )}
                  </div>
                ))
              )}
              {sending && (
                <div className="text-xs text-[var(--accent-neon)]">
                  Waiting for real response from {selectedProvider?.displayName} ({selectedModel?.modelIdentifier})...
                </div>
              )}
            </div>

            <form onSubmit={handleSendMessage} className="space-y-2">
              <Textarea
                id="pg-prompt"
                rows={3}
                value={promptInput}
                onChange={(e) => setPromptInput(e.target.value)}
                placeholder="Type a prompt to test the selected Provider, API Key, and Model..."
              />
              <div className="flex flex-wrap justify-end gap-2">
                {sending && (
                  <Button
                    type="button"
                    variant="danger"
                    size="sm"
                    icon={<Square className="h-3.5 w-3.5" />}
                    onClick={() => abortRef.current?.abort()}
                  >
                    Stop Waiting
                  </Button>
                )}
                <Button
                  type="submit"
                  loading={sending}
                  disabled={!selectedProvider || !selectedCredential || !selectedModel || !promptInput.trim()}
                  icon={<Send className="h-3.5 w-3.5" />}
                >
                  Send Message
                </Button>
              </div>
            </form>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Provider Error Taxonomy"
            subtitle="Standardized diagnostics without secret exposure"
            icon={<ShieldAlert className="h-4 w-4" />}
          />
          <CardBody className="space-y-2.5 text-xs">
            {ERROR_TAXONOMY.map((item) => (
              <div
                key={item.category}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 p-2.5"
              >
                <div className="font-mono font-semibold text-[var(--accent-neon)]">{item.category}</div>
                <p className="mt-0.5 text-[var(--text-muted)]">{item.meaning}</p>
              </div>
            ))}
            {!selectedCredential?.isEnabled && selectedCredential && (
              <ErrorBanner
                title="Selected Key Disabled"
                message={`Key '${selectedCredential.label}' is disabled on Providers & Keys.`}
              />
            )}
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Recent Verification & Discovery History"
          subtitle="Persisted test logs recorded without plaintext secrets"
          icon={<Clock className="h-4 w-4" />}
        />
        <CardBody className="p-0">
          <DataTable
            columns={columns}
            data={testLogs}
            rowKey={(row) => row.id}
            emptyTitle="No test logs recorded yet"
            emptyDescription="Run a connection test, model fetch, or playground chat message above."
          />
        </CardBody>
      </Card>
    </div>
  );
}
