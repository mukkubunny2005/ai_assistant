import {
  Bot,
  Check,
  Copy,
  Lock,
  MessageSquarePlus,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
  User,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import { MarkdownRenderer } from '../../components/chat/MarkdownRenderer';
import { Badge, Button, EmptyState, LoadingState } from '../../components/ui';
import { useAppState } from '../../contexts/appStateStore';
import { useToast } from '../../contexts/toastStore';
import { apiClient, clearApiCache } from '../../services/apiClient';

interface ProviderRow {
  id: string;
  provider_type: string;
  display_name: string;
  is_enabled: boolean;
  connection_status: string;
}

interface ModelRow {
  id: string;
  provider_id: string;
  model_identifier: string;
  display_name: string;
  source?: string;
  is_enabled: boolean;
  is_default: boolean;
}

interface ConvRow {
  id: string;
  title: string;
  provider_id: string | null;
  model_id: string | null;
  last_message_at: string;
}

interface MsgRow {
  id: string;
  conversation_id: string;
  role: string;
  content: string;
  model_identifier: string | null;
  status: string;
  latency_ms: number | null;
  error_message: string | null;
  created_at: string;
}

export function AdminChatbotPage() {
  const { accessToken } = useAppState();
  const { addToast } = useToast();

  const [providers, setProviders] = useState<ProviderRow[]>([]);
  const [models, setModels] = useState<ModelRow[]>([]);
  const [conversations, setConversations] = useState<ConvRow[]>([]);
  const [activeConvId, setActiveConvId] = useState<string>('');
  const [messages, setMessages] = useState<MsgRow[]>([]);
  const [selectedModelId, setSelectedModelId] = useState<string>('');
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [sending, setSending] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const loadWorkspace = useCallback(async (forceFresh = false) => {
    if (!accessToken) return;
    if (forceFresh) clearApiCache();
    setLoading(true);
    try {
      const [provResp, convResp] = await Promise.all([
        apiClient.get<{ providers: ProviderRow[]; models: ModelRow[] }>('/admin/providers', accessToken),
        apiClient.get<ConvRow[]>('/conversations', accessToken),
      ]);
      const provs = provResp.providers ?? [];
      // Strictly show ONLY models manually added by Admin in AI Engine (never auto-discovered lists).
      const mods = (provResp.models ?? []).filter((m) => !m.source || m.source === 'manual');
      setProviders(provs);
      setModels(mods);
      setConversations(convResp ?? []);

      setSelectedModelId((prev) => {
        if (prev && mods.some((m) => m.id === prev)) return prev;
        const isTextFriendly = (m: ModelRow) => {
          const id = m.model_identifier.toLowerCase();
          return !id.includes('-tts') && !id.includes('-image') && !id.includes('embedding');
        };
        const defaultEnabled = mods.find((m) => m.is_enabled && m.is_default);
        const preferredChatModel = mods.find(
          (m) => m.is_enabled && isTextFriendly(m) && m.model_identifier.toLowerCase().includes('flash-lite'),
        );
        const firstTextEnabled = mods.find((m) => m.is_enabled && isTextFriendly(m));
        const firstEnabled = mods.find((m) => m.is_enabled);
        return (
          defaultEnabled?.id ??
          preferredChatModel?.id ??
          firstTextEnabled?.id ??
          firstEnabled?.id ??
          mods[0]?.id ??
          ''
        );
      });
      setActiveConvId((prev) => {
        if (prev && convResp.some((c) => c.id === prev)) return prev;
        return convResp[0]?.id ?? '';
      });
    } catch (err) {
      addToast({
        title: 'Failed to load chatbot workspace',
        description: err instanceof Error ? err.message : 'Check backend status.',
        type: 'error',
      });
    } finally {
      setLoading(false);
    }
  }, [accessToken, addToast]);

  useEffect(() => {
    void loadWorkspace(false);
  }, [loadWorkspace]);

  useEffect(() => {
    if (!accessToken || !activeConvId) {
      setMessages([]);
      return;
    }
    let active = true;
    setLoadingMsgs(true);
    apiClient
      .get<MsgRow[]>(`/conversations/${activeConvId}/messages`, accessToken)
      .then((rows) => {
        if (active) setMessages(rows ?? []);
      })
      .catch(() => {
        if (active) setMessages([]);
      })
      .finally(() => {
        if (active) setLoadingMsgs(false);
      });
    return () => {
      active = false;
    };
  }, [accessToken, activeConvId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, sending]);

  const groupedModels = useMemo(() => {
    const provMap = new Map(providers.map((p) => [p.id, p]));
    const groups = new Map<string, { label: string; models: ModelRow[] }>();
    for (const m of models) {
      const p = provMap.get(m.provider_id);
      const key = m.provider_id;
      if (!groups.has(key)) {
        groups.set(key, {
          label: p ? `${p.display_name} (${p.provider_type})` : 'Provider',
          models: [],
        });
      }
      groups.get(key)!.models.push(m);
    }
    return Array.from(groups.values());
  }, [providers, models]);

  const selectedModel = models.find((m) => m.id === selectedModelId) ?? null;

  const handleNewChat = async () => {
    if (!accessToken) return;
    try {
      const created = await apiClient.post<ConvRow>(
        '/conversations',
        {
          title: 'New Chat',
          provider_id: selectedModel?.provider_id ?? null,
          model_id: selectedModel?.id ?? null,
        },
        accessToken,
      );
      setConversations((prev) => [created, ...prev]);
      setActiveConvId(created.id);
      setMessages([]);
    } catch (err) {
      addToast({ title: err instanceof Error ? err.message : 'Could not create chat', type: 'error' });
    }
  };

  const handleDeleteChat = async (id: string) => {
    if (!accessToken) return;
    try {
      await apiClient.del(`/conversations/${id}`, accessToken);
      setConversations((prev) => {
        const next = prev.filter((c) => c.id !== id);
        if (activeConvId === id) setActiveConvId(next[0]?.id ?? '');
        return next;
      });
      addToast({ title: 'Conversation deleted', type: 'info' });
    } catch (err) {
      addToast({ title: err instanceof Error ? err.message : 'Delete failed', type: 'error' });
    }
  };

  const handleSend = async (e?: FormEvent) => {
    e?.preventDefault();
    const text = prompt.trim();
    if (!text || !accessToken || sending) return;

    if (!selectedModel) {
      addToast({
        title: 'No AI model selected',
        description: 'Add a provider and model in AI Engine first.',
        type: 'warning',
      });
      return;
    }

    if (!selectedModel.is_enabled) {
      addToast({
        title: 'Selected model is in Draft / Disabled state',
        description: 'Enable this model in AI Engine → Model Plan Permissions before chatting.',
        type: 'warning',
      });
      return;
    }

    setSending(true);
    setPrompt('');
    try {
      let targetConvId = activeConvId;
      if (!targetConvId) {
        const created = await apiClient.post<ConvRow>(
          '/conversations',
          {
            title: text.slice(0, 48),
            provider_id: selectedModel.provider_id,
            model_id: selectedModel.id,
          },
          accessToken,
        );
        setConversations((prev) => [created, ...prev]);
        setActiveConvId(created.id);
        targetConvId = created.id;
      }

      const optimisticUser: MsgRow = {
        id: `tmp-${Date.now()}`,
        conversation_id: targetConvId,
        role: 'user',
        content: text,
        model_identifier: selectedModel.model_identifier,
        status: 'completed',
        latency_ms: null,
        error_message: null,
        created_at: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, optimisticUser]);

      await apiClient.post(
        '/chat/completions',
        {
          conversation_id: targetConvId,
          prompt: text,
          provider_id: selectedModel.provider_id,
          model_id: selectedModel.id,
        },
        accessToken,
      );

      const refreshed = await apiClient.get<MsgRow[]>(
        `/conversations/${targetConvId}/messages`,
        accessToken,
      );
      setMessages(refreshed ?? []);
    } catch (err) {
      addToast({
        title: 'Chat request failed',
        description: err instanceof Error ? err.message : 'Check provider API key & model status.',
        type: 'error',
      });
      setPrompt(text);
    } finally {
      setSending(false);
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSend();
    }
  };

  const copyMessage = (id: string, text: string) => {
    void navigator.clipboard.writeText(text);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
  };

  if (loading && models.length === 0 && conversations.length === 0) {
    return <LoadingState label="Loading Chatbot & added AI models..." />;
  }

  return (
    <div className="animate-fade-in grid h-[calc(100vh-140px)] min-h-[560px] grid-cols-1 gap-4 lg:grid-cols-12">
      {/* Left Conversation Sidebar */}
      <aside className="surface-card flex flex-col overflow-hidden rounded-2xl lg:col-span-3">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] p-3.5">
          <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
            <Bot className="h-4 w-4 text-[var(--accent-neon)]" />
            <span>Your Chats</span>
          </div>
          <Button size="sm" icon={<MessageSquarePlus className="h-3.5 w-3.5" />} onClick={() => void handleNewChat()}>
            New
          </Button>
        </div>
        <div className="flex-1 space-y-1.5 overflow-y-auto p-2.5">
          {conversations.length === 0 ? (
            <p className="px-2 py-8 text-center text-xs text-[var(--text-muted)]">
              No chats yet. Start typing below to test your added models.
            </p>
          ) : (
            conversations.map((c) => (
              <div
                key={c.id}
                className={`group flex items-center gap-2 rounded-xl border px-3 py-2.5 text-xs transition ${
                  c.id === activeConvId
                    ? 'border-[var(--border-strong)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                    : 'border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setActiveConvId(c.id)}
                  className="min-w-0 flex-1 truncate text-left font-medium"
                >
                  {c.title}
                </button>
                <button
                  type="button"
                  onClick={() => void handleDeleteChat(c.id)}
                  aria-label="Delete conversation"
                  className="opacity-60 transition hover:text-rose-400 hover:opacity-100"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
        <div className="border-t border-[var(--border-subtle)] p-3 text-[11px] text-[var(--text-muted)]">
          <div className="flex items-center gap-1.5">
            <Lock className="h-3 w-3 shrink-0 text-emerald-400" />
            <span>Private to your account only</span>
          </div>
        </div>
      </aside>

      {/* Main Chat Workspace + Composer with Model Selector */}
      <section className="surface-card flex flex-col overflow-hidden rounded-2xl lg:col-span-9">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-3">
          <div className="flex min-w-0 items-center gap-2">
            <Sparkles className="h-4 w-4 text-[var(--accent-neon)]" />
            <h2 className="truncate text-sm font-semibold text-[var(--text-primary)]">
              AI Controller Chatbot
            </h2>
            <Badge variant={models.length > 0 ? 'violet' : 'warning'}>
              {models.length} Model{models.length === 1 ? '' : 's'}
            </Badge>
          </div>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              icon={<RefreshCw className="h-3.5 w-3.5" />}
              onClick={() => void loadWorkspace(true)}
            >
              Refresh Models
            </Button>
          </div>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
          {loadingMsgs ? (
            <LoadingState label="Loading messages..." />
          ) : messages.length === 0 ? (
            <EmptyState
              title="Ready to Chat With Your Added Models"
              description={
                models.length > 0
                  ? 'Select any added model from the selector right next to the message box below and send a prompt.'
                  : 'No models added yet. Add a model in AI Engine → Add Model Workflow so it appears here.'
              }
            />
          ) : (
            messages.map((m) => (
              <div
                key={m.id}
                className={`flex gap-3 ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                {m.role !== 'user' && (
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-purple-700 text-white">
                    <Bot className="h-4 w-4" />
                  </div>
                )}
                <div
                  className={`max-w-[82%] rounded-2xl border px-4 py-3 text-sm ${
                    m.role === 'user'
                      ? 'border-[var(--border-strong)] bg-gradient-to-r from-violet-600/25 to-purple-600/18 text-[var(--text-primary)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                  }`}
                >
                  {m.role === 'user' ? (
                    <p className="whitespace-pre-wrap">{m.content}</p>
                  ) : m.error_message ? (
                    <p className="text-xs text-rose-400">{m.error_message}</p>
                  ) : (
                    <MarkdownRenderer content={m.content} />
                  )}
                  <div className="mt-2 flex items-center justify-between gap-3 text-[10px] text-[var(--text-muted)]">
                    <div className="flex flex-wrap items-center gap-2">
                      {m.model_identifier && <span className="font-mono">{m.model_identifier}</span>}
                      {m.latency_ms != null && <span>{m.latency_ms} ms</span>}
                    </div>
                    <button
                      type="button"
                      onClick={() => copyMessage(m.id, m.content)}
                      className="inline-flex items-center gap-1 hover:text-[var(--accent-neon)]"
                    >
                      {copiedId === m.id ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                      {copiedId === m.id ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                </div>
                {m.role === 'user' && (
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-elevated)] text-[var(--accent-neon)]">
                    <User className="h-4 w-4" />
                  </div>
                )}
              </div>
            ))
          )}
          <div ref={bottomRef} />
        </div>

        {/* Composer with Inline Model Selector right beside the Textbox */}
        <form
          onSubmit={(e) => void handleSend(e)}
          className="border-t border-[var(--border-subtle)] bg-[var(--bg-sidebar)]/80 p-3.5"
        >
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end">
            {/* Inline Model Selector directly beside the textbox */}
            <div className="sm:w-60 sm:shrink-0">
              <label
                htmlFor="chatbot-model-selector"
                className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]"
              >
                AI Model
              </label>
              <select
                id="chatbot-model-selector"
                value={selectedModelId}
                onChange={(e) => setSelectedModelId(e.target.value)}
                className="neon-focus h-11 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-primary)] focus:outline-none"
              >
                {models.length === 0 ? (
                  <option value="">No models added yet</option>
                ) : (
                  groupedModels.map((group) => (
                    <optgroup key={group.label} label={group.label}>
                      {group.models.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.display_name} ({m.model_identifier}){m.is_enabled ? '' : ' [Disabled]'}
                        </option>
                      ))}
                    </optgroup>
                  ))
                )}
              </select>
            </div>

            {/* Message Textbox */}
            <div className="min-w-0 flex-1">
              <label
                htmlFor="chatbot-message-input"
                className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]"
              >
                Message
              </label>
              <textarea
                id="chatbot-message-input"
                rows={1}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Ask your selected AI model anything... (Enter to send, Shift+Enter for new line)"
                className="neon-focus min-h-[44px] max-h-36 w-full resize-none rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
              />
            </div>

            {/* Send Button */}
            <Button
              type="submit"
              loading={sending}
              disabled={!prompt.trim() || models.length === 0}
              className="h-11 shrink-0 px-5"
              icon={<Send className="h-4 w-4" />}
            >
              Send
            </Button>
          </div>
          {selectedModel && !selectedModel.is_enabled && (
            <p className="mt-2 text-[11px] text-amber-400">
              This model is currently disabled/draft. Enable it in{' '}
              <Link to="/admin/providers" className="underline">AI Engine</Link> to send messages.
            </p>
          )}
        </form>
      </section>
    </div>
  );
}
