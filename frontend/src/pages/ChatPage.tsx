import {
  AlertCircle,
  Bot,
  Check,
  Copy,
  Download,
  Eraser,
  Info,
  MessageSquarePlus,
  Paperclip,
  Pencil,
  RefreshCw,
  Search,
  Send,
  SlidersHorizontal,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent, type KeyboardEvent } from 'react';
import { MarkdownRenderer } from '../components/chat/MarkdownRenderer';
import {
  Badge,
  Button,
  EmptyState,
  Input,
  LoadingState,
  Modal,
  Select,
  Slider,
  Switch,
  Textarea,
} from '../components/ui';
import { useAppState } from '../contexts/appStateStore';
import { useToast } from '../contexts/toastStore';
import { API_BASE_URL, apiClient } from '../services/apiClient';
import type { ChatMessage, Conversation } from '../types/domain';

function groupLabel(isoDate: string): 'Today' | 'Yesterday' | 'Older' {
  const date = new Date(isoDate);
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startMsg = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const diffDays = Math.round((startToday - startMsg) / 86400000);
  if (diffDays <= 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  return 'Older';
}

export function ChatPage() {
  const {
    conversations,
    setConversations,
    providers,
    models,
    aiConfig,
    setAiConfig,
    entitlements,
    isLoadingData,
    accessToken,
  } = useAppState();
  const { addToast } = useToast();

  const [activeId, setActiveId] = useState<string>(conversations[0]?.id ?? '');
  const [search, setSearch] = useState('');
  const [composer, setComposer] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [detailsModalOpen, setDetailsModalOpen] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [attachedFiles, setAttachedFiles] = useState<Array<{ id: string; filename: string }>>([]);
  const [uploadingAttachment, setUploadingAttachment] = useState(false);

  const activeConversation = conversations.find((c) => c.id === activeId) ?? conversations[0] ?? null;
  const activeConversationId = activeConversation?.id ?? null;

  const enabledProviders = useMemo(() => providers.filter((p) => p.isEnabled), [providers]);

  const enabledModels = useMemo(() => {
    const enabledProviderIds = new Set(enabledProviders.map((p) => p.id));
    const planSlug = entitlements?.plan.slug;
    return models.filter(
      (model) =>
        model.isEnabled &&
        enabledProviderIds.has(model.providerId) &&
        (!planSlug || model.allowedPlanSlugs.includes(planSlug)),
    );
  }, [enabledProviders, entitlements?.plan.slug, models]);

  const groupedEnabledModels = useMemo(
    () =>
      enabledProviders
        .map((provider) => ({
          provider,
          models: enabledModels.filter((m) => m.providerId === provider.id),
        }))
        .filter((group) => group.models.length > 0),
    [enabledModels, enabledProviders],
  );

  const savedDefaultModel = useMemo(
    () =>
      enabledModels.find((m) => m.id === aiConfig.defaultModelId) ??
      enabledModels.find((m) => m.providerId === aiConfig.defaultProviderId) ??
      enabledModels[0] ??
      null,
    [aiConfig.defaultModelId, aiConfig.defaultProviderId, enabledModels],
  );

  const defaultEnabledProviderId =
    enabledProviders.find((p) => p.id === aiConfig.defaultProviderId)?.id ??
    enabledProviders[0]?.id ??
    '';

  useEffect(() => {
    if (!accessToken || !activeConversationId) return;
    let active = true;
    apiClient
      .get<
        Array<{
          id: string;
          conversation_id: string;
          role: ChatMessage['role'];
          content: string;
          provider_id: string | null;
          model_identifier: string | null;
          status: 'completed' | 'error';
          latency_ms?: number;
          error_message?: string;
          created_at: string;
        }>
      >(`/conversations/${activeConversationId}/messages`, accessToken)
      .then((rows) => {
        if (!active || !Array.isArray(rows)) return;
        setConversations((prev) =>
          prev.map((c) =>
            c.id === activeConversationId
              ? {
                  ...c,
                  messages: rows.map((m) => ({
                    id: m.id,
                    conversationId: m.conversation_id,
                    role: m.role,
                    content: m.content,
                    providerName:
                      providers.find((p) => p.id === m.provider_id)?.displayName ?? undefined,
                    modelIdentifier: m.model_identifier ?? undefined,
                    timestamp: m.created_at,
                    status: m.status,
                    latencyMs: m.latency_ms,
                    errorMessage: m.error_message,
                  })),
                }
              : c,
          ),
        );
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [accessToken, activeConversationId, providers, setConversations]);

  const filteredConversations = useMemo(() => {
    const q = search.trim().toLowerCase();
    return conversations.filter((c) => {
      if (!q) return true;
      return (
        c.title.toLowerCase().includes(q) ||
        c.messages.some((m) => m.content.toLowerCase().includes(q))
      );
    });
  }, [conversations, search]);

  const groupedConversations = useMemo(() => {
    const groups: Record<'Today' | 'Yesterday' | 'Older', Conversation[]> = {
      Today: [],
      Yesterday: [],
      Older: [],
    };
    filteredConversations.forEach((c) => {
      groups[groupLabel(c.updatedAt)].push(c);
    });
    return groups;
  }, [filteredConversations]);

  if (isLoadingData) {
    return <LoadingState label="Loading conversations..." />;
  }

  const createNewChat = async () => {
    if (!accessToken) {
      addToast({ title: 'Authentication required', type: 'error' });
      return;
    }
    try {
      const created = await apiClient.post<{
        id: string;
        title: string;
        provider_id: string | null;
        model_id: string | null;
        created_at: string;
        updated_at: string;
      }>(
        '/conversations',
        {
          title: 'New Conversation',
          provider_id: savedDefaultModel?.providerId ?? defaultEnabledProviderId ?? null,
          model_id: savedDefaultModel?.id ?? null,
        },
        accessToken,
      );
      const conv: Conversation = {
        id: created.id,
        title: created.title,
        providerId: created.provider_id ?? '',
        modelId: created.model_id ?? '',
        createdAt: created.created_at,
        updatedAt: created.updated_at,
        isDemoSample: false,
        messages: [],
      };
      setConversations((prev) => [conv, ...prev]);
      setActiveId(conv.id);
    } catch (err) {
      addToast({
        title: 'Could not create conversation',
        description: err instanceof Error ? err.message : 'Backend error',
        type: 'error',
      });
    }
  };

  const updateActiveConversation = (updater: (conv: Conversation) => Conversation) => {
    if (!activeConversation) return;
    setConversations((prev) =>
      prev.map((c) => (c.id === activeConversation.id ? updater(c) : c)),
    );
  };

  const dispatchPrompt = async (text: string, targetConv: Conversation) => {
    if (!accessToken) {
      addToast({ title: 'Authentication required', type: 'error' });
      return;
    }
    if (!aiConfig.aiEnabled) {
      addToast({
        title: 'AI Engine is currently paused',
        description: 'Resume AI execution in AI Configuration or Dashboard before sending requests.',
        type: 'warning',
      });
      return;
    }

    const explicitlySelectedModel = targetConv.modelId
      ? models.find((m) => m.id === targetConv.modelId)
      : undefined;
    if (explicitlySelectedModel && !explicitlySelectedModel.isEnabled) {
      addToast({
        title: 'Selected model is disabled',
        description: 'Enable this model in Model Manager or select an enabled model before chatting.',
        type: 'error',
      });
      return;
    }

    // A conversation may remember a premium model from before subscription expiry.
    // If that model is no longer allowed on the current plan, continue with the
    // currently available default model instead of blocking normal chat.
    const conversationModel = enabledModels.find((model) => model.id === targetConv.modelId);
    const effectiveModel = conversationModel ?? savedDefaultModel;
    const effectiveModelId = effectiveModel?.id ?? '';
    const effectiveProviderId = effectiveModel?.providerId ?? '';

    if (!effectiveModelId) {
      addToast({
        title: 'No enabled model available',
        description: 'Discover and enable at least one model in Model Manager or set a default in AI Configuration.',
        type: 'warning',
      });
      return;
    }

    const now = new Date().toISOString();
    const selectedProvider = providers.find((p) => p.id === effectiveProviderId);
    const selectedModel = models.find((m) => m.id === effectiveModelId);

    const userMsg: ChatMessage = {
      id: `msg-${Date.now()}-u`,
      conversationId: targetConv.id,
      role: 'user',
      content: text,
      timestamp: now,
      status: 'completed',
    };

    const nextTitle =
      targetConv.messages.length === 0
        ? text.slice(0, 44) + (text.length > 44 ? '…' : '')
        : targetConv.title;

    setConversations((prev) =>
      prev.map((c) =>
        c.id === targetConv.id
          ? { ...c, title: nextTitle, updatedAt: now, messages: [...c.messages, userMsg] }
          : c,
      ),
    );

    const currentAttachments = attachedFiles.map((f) => f.id);
    if (currentAttachments.length > 0) {
      setAttachedFiles([]);
    }

    setIsProcessing(true);
    try {
      // Free-tier users retain normal chat after expiry; use non-streaming chat
      // when their plan does not include the separate streaming feature.
      if (
        aiConfig.streamResponses &&
        entitlements?.effective_features.streaming !== false &&
        currentAttachments.length === 0
      ) {
        const streamMsgId = `msg-${Date.now()}-stream`;
        setConversations((prev) =>
          prev.map((c) =>
            c.id === targetConv.id
              ? {
                  ...c,
                  messages: [
                    ...c.messages,
                    {
                      id: streamMsgId,
                      conversationId: targetConv.id,
                      role: 'assistant',
                      content: '',
                      providerName: selectedProvider?.displayName,
                      modelIdentifier: selectedModel?.modelIdentifier,
                      timestamp: new Date().toISOString(),
                      status: 'completed',
                    },
                  ],
                }
              : c,
          ),
        );

        await apiClient.streamChat(
          {
            conversation_id: targetConv.id,
            prompt: text,
            provider_id: effectiveProviderId || undefined,
            model_id: effectiveModelId || undefined,
            temperature: aiConfig.temperature,
            max_output_tokens: aiConfig.maxOutputTokens,
            system_instructions: targetConv.systemInstructionsOverride,
          },
          accessToken,
          (delta) => {
            setConversations((prev) =>
              prev.map((c) =>
                c.id === targetConv.id
                  ? {
                      ...c,
                      messages: c.messages.map((m) =>
                        m.id === streamMsgId ? { ...m, content: m.content + delta } : m,
                      ),
                    }
                  : c,
              ),
            );
          },
        );
      } else {
        const res = await apiClient.post<{
          assistant_message: {
            id: string;
            content: string;
            model_identifier?: string;
            status: 'completed' | 'error';
            latency_ms?: number;
            error_message?: string;
            created_at: string;
          };
        }>(
          '/chat/completions',
          {
            conversation_id: targetConv.id,
            prompt: text,
            provider_id: effectiveProviderId || undefined,
            model_id: effectiveModelId || undefined,
            temperature: aiConfig.temperature,
            max_output_tokens: aiConfig.maxOutputTokens,
            system_instructions: targetConv.systemInstructionsOverride,
            attachment_ids: currentAttachments,
          },
          accessToken,
        );
        const a = res.assistant_message;
        setConversations((prev) =>
          prev.map((c) =>
            c.id === targetConv.id
              ? {
                  ...c,
                  messages: [
                    ...c.messages,
                    {
                      id: a.id,
                      conversationId: targetConv.id,
                      role: 'assistant',
                      content: a.content,
                      providerName: selectedProvider?.displayName,
                      modelIdentifier: a.model_identifier ?? selectedModel?.modelIdentifier,
                      timestamp: a.created_at,
                      status: a.status,
                      latencyMs: a.latency_ms,
                      errorMessage: a.error_message,
                    },
                  ],
                }
              : c,
          ),
        );
      }
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'AI request failed.';
      setConversations((prev) =>
        prev.map((c) =>
          c.id === targetConv.id
            ? {
                ...c,
                messages: [
                  ...c.messages,
                  {
                    id: `msg-${Date.now()}-err`,
                    conversationId: targetConv.id,
                    role: 'assistant',
                    content: '',
                    providerName: selectedProvider?.displayName,
                    modelIdentifier: selectedModel?.modelIdentifier,
                    timestamp: new Date().toISOString(),
                    status: 'error',
                    errorMessage: errMsg,
                  },
                ],
              }
            : c,
        ),
      );
    } finally {
      setIsProcessing(false);
    }
  };

  const handleSend = async (e?: FormEvent) => {
    e?.preventDefault();
    const text = composer.trim();
    if (!text || isProcessing) return;
    if (!accessToken) {
      addToast({ title: 'Authentication required', type: 'error' });
      return;
    }

    if (!activeConversation) {
      try {
        const created = await apiClient.post<{
          id: string;
          title: string;
          provider_id: string | null;
          model_id: string | null;
          created_at: string;
          updated_at: string;
        }>(
          '/conversations',
          {
            title: text.slice(0, 44),
            provider_id: savedDefaultModel?.providerId ?? defaultEnabledProviderId ?? null,
            model_id: savedDefaultModel?.id ?? null,
          },
          accessToken,
        );
        const conv: Conversation = {
          id: created.id,
          title: created.title,
          providerId: created.provider_id ?? '',
          modelId: created.model_id ?? '',
          createdAt: created.created_at,
          updatedAt: created.updated_at,
          isDemoSample: false,
          messages: [],
        };
        setConversations((prev) => [conv, ...prev]);
        setActiveId(conv.id);
        setComposer('');
        await dispatchPrompt(text, conv);
      } catch (err) {
        addToast({
          title: 'Failed to start conversation',
          description: err instanceof Error ? err.message : 'Backend error',
          type: 'error',
        });
      }
      return;
    }

    setComposer('');
    await dispatchPrompt(text, activeConversation);
  };

  const handleComposerKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSend();
    }
  };

  const handleAttachFile = async (e: ChangeEvent<HTMLInputElement>) => {
    if (entitlements?.effective_features.file_analysis === false) {
      addToast({
        title: 'File attachments are not included in your plan',
        description: 'Normal AI chat remains available without attachments.',
        type: 'warning',
      });
      e.target.value = '';
      return;
    }
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !accessToken) return;
    setUploadingAttachment(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('retention_days', '30');
      const res = await fetch(`${API_BASE_URL}/files/upload`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}` },
        body: formData,
      });
      const payload = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(payload?.error?.message ?? `Attachment upload failed (HTTP ${res.status})`);
      }
      setAttachedFiles((prev) => [...prev, { id: payload.id, filename: payload.filename }]);
      addToast({ title: `Attached ${payload.filename}`, type: 'success' });
    } catch (err) {
      addToast({
        title: 'File attachment failed',
        description: err instanceof Error ? err.message : 'Unable to upload attachment.',
        type: 'error',
      });
    } finally {
      setUploadingAttachment(false);
    }
  };

  const handleCopyMessage = async (msg: ChatMessage) => {
    const value = msg.content || msg.errorMessage || '';
    try {
      await navigator.clipboard.writeText(value);
      setCopiedMsgId(msg.id);
      window.setTimeout(() => setCopiedMsgId(null), 1500);
    } catch {
      addToast({ title: 'Clipboard unavailable in browser context', type: 'error' });
    }
  };

  const handleRetryOrRegenerate = async () => {
    if (!activeConversation || isProcessing || !accessToken) return;
    setIsProcessing(true);
    try {
      const res = await apiClient.post<{
        assistant_message: {
          id: string;
          content: string;
          model_identifier?: string;
          status: 'completed' | 'error';
          latency_ms?: number;
          error_message?: string;
          created_at: string;
        };
      }>(
        '/chat/regenerate',
        {
          conversation_id: activeConversation.id,
          provider_id: activeConversation.providerId || undefined,
          model_id: activeConversation.modelId || undefined,
        },
        accessToken,
      );
      const a = res.assistant_message;
      updateActiveConversation((c) => ({
        ...c,
        messages: [
          ...c.messages,
          {
            id: a.id,
            conversationId: activeConversation.id,
            role: 'assistant',
            content: a.content,
            modelIdentifier: a.model_identifier,
            timestamp: a.created_at,
            status: a.status,
            latencyMs: a.latency_ms,
            errorMessage: a.error_message,
          },
        ],
      }));
    } catch (err) {
      addToast({
        title: 'Regenerate failed',
        description: err instanceof Error ? err.message : 'Backend error',
        type: 'error',
      });
    } finally {
      setIsProcessing(false);
    }
  };

  const handleExportConversation = () => {
    if (!activeConversation) return;
    const md = activeConversation.messages
      .map((m) => `## ${m.role.toUpperCase()} (${m.timestamp})\n\n${m.content || m.errorMessage || ''}\n`)
      .join('\n---\n\n');
    const blob = new Blob([`# ${activeConversation.title}\n\n${md}`], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeConversation.title.replace(/[^a-z0-9_-]/gi, '_')}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleClearMessages = async () => {
    if (!activeConversation || !accessToken) return;
    await apiClient.del(`/conversations/${activeConversation.id}/messages`, accessToken);
    updateActiveConversation((c) => ({ ...c, messages: [], updatedAt: new Date().toISOString() }));
    addToast({ title: 'Conversation messages cleared', type: 'info' });
  };

  const handleDeleteConversation = async (id: string) => {
    if (!accessToken) return;
    await apiClient.del(`/conversations/${id}`, accessToken);
    setConversations((prev) => {
      const remaining = prev.filter((c) => c.id !== id);
      if (activeId === id) {
        setActiveId(remaining[0]?.id ?? '');
      }
      return remaining;
    });
    addToast({ title: 'Conversation deleted', type: 'warning' });
  };

  const selectedActiveModel = activeConversation
    ? enabledModels.find((m) => m.id === activeConversation.modelId) ??
      (!activeConversation.modelId ? savedDefaultModel : undefined)
    : savedDefaultModel;

  const isSelectedModelDisabled = Boolean(
    activeConversation?.modelId &&
      models.some((m) => m.id === activeConversation.modelId && !m.isEnabled),
  );

  return (
    <div className="space-y-4">
      <div className="surface-card grid min-h-[680px] overflow-hidden rounded-2xl lg:grid-cols-[280px_1fr]">
        <aside className="flex flex-col border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/35 lg:border-r lg:border-b-0">
          <div className="space-y-2.5 border-b border-[var(--border-subtle)] p-3.5">
            <Button className="w-full" icon={<MessageSquarePlus className="h-4 w-4" />} onClick={createNewChat}>
              New Chat
            </Button>
            <div className="relative">
              <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-[var(--text-muted)]" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search conversations..."
                className="py-1.5 pl-8 text-xs"
              />
            </div>
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto p-3">
            {conversations.length === 0 ? (
              <p className="px-2 py-6 text-center text-xs text-[var(--text-muted)]">
                No conversations yet. Click New Chat or send a prompt.
              </p>
            ) : (
              (['Today', 'Yesterday', 'Older'] as const).map((group) => {
                const items = groupedConversations[group];
                if (items.length === 0) return null;
                return (
                  <div key={group} className="space-y-1">
                    <div className="px-2 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      {group}
                    </div>
                    {items.map((conv) => {
                      const isSelected = activeConversation?.id === conv.id;
                      return (
                        <div
                          key={conv.id}
                          className={`group flex items-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs transition ${
                            isSelected
                              ? 'border-[var(--border-strong)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                              : 'border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]/70'
                          }`}
                        >
                          {renamingId === conv.id ? (
                            <form
                              onSubmit={async (e) => {
                                e.preventDefault();
                                if (renameText.trim() && accessToken) {
                                  await apiClient.patch(
                                    `/conversations/${conv.id}`,
                                    { title: renameText.trim() },
                                    accessToken,
                                  );
                                  setConversations((prev) =>
                                    prev.map((c) =>
                                      c.id === conv.id ? { ...c, title: renameText.trim() } : c,
                                    ),
                                  );
                                }
                                setRenamingId(null);
                              }}
                              className="flex flex-1 items-center gap-1"
                            >
                              <input
                                value={renameText}
                                onChange={(e) => setRenameText(e.target.value)}
                                className="w-full rounded bg-black/20 px-1.5 py-0.5 text-xs text-[var(--text-primary)] outline-none"
                                autoFocus
                              />
                              <button type="submit" aria-label="Save title" className="text-emerald-400">
                                <Check className="h-3.5 w-3.5" />
                              </button>
                            </form>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => setActiveId(conv.id)}
                                className="min-w-0 flex-1 truncate text-left font-medium"
                              >
                                {conv.title}
                              </button>
                              <button
                                type="button"
                                aria-label="Rename conversation"
                                onClick={() => {
                                  setRenamingId(conv.id);
                                  setRenameText(conv.title);
                                }}
                                className="opacity-0 transition group-hover:opacity-100 hover:text-[var(--accent-neon)]"
                              >
                                <Pencil className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                aria-label="Delete conversation"
                                onClick={() => handleDeleteConversation(conv.id)}
                                className="opacity-0 transition group-hover:opacity-100 hover:text-rose-400"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })
            )}
          </div>
        </aside>

        <div className="relative flex min-w-0 flex-col">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-4 py-3">
            <div className="flex flex-wrap items-center gap-2">
              {activeConversation ? (
                <>
                  <Select
                    aria-label="Conversation Provider"
                    value={
                      activeConversation.providerId ||
                      selectedActiveModel?.providerId ||
                      defaultEnabledProviderId
                    }
                    onChange={(e) => {
                      const nextProv = e.target.value;
                      const firstMod = enabledModels.find((m) => m.providerId === nextProv);
                      updateActiveConversation((c) => ({
                        ...c,
                        providerId: nextProv,
                        modelId: firstMod?.id ?? '',
                      }));
                    }}
                    className="w-auto py-1.5 text-xs"
                  >
                    <option value="">Select Provider</option>
                    {enabledProviders.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.displayName}
                      </option>
                    ))}
                  </Select>

                  <Select
                    aria-label="Conversation Model"
                    value={
                      selectedActiveModel?.id ??
                      (isSelectedModelDisabled ? activeConversation.modelId : '')
                    }
                    onChange={(e) => {
                      const nextModelId = e.target.value;
                      const chosen = enabledModels.find((m) => m.id === nextModelId);
                      updateActiveConversation((c) => ({
                        ...c,
                        providerId: chosen?.providerId ?? c.providerId,
                        modelId: nextModelId,
                      }));
                    }}
                    className="w-auto py-1.5 text-xs"
                  >
                    {groupedEnabledModels.length > 0 ? (
                      groupedEnabledModels.map((group) => (
                        <optgroup key={group.provider.id} label={group.provider.displayName}>
                          {group.models.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.displayName}
                            </option>
                          ))}
                        </optgroup>
                      ))
                    ) : (
                      <option value="">No enabled models</option>
                    )}
                  </Select>

                  {selectedActiveModel ? (
                    <Badge variant="violet">
                      {selectedActiveModel.displayName}
                      {selectedActiveModel.id === aiConfig.defaultModelId ? ' (Default)' : ''}
                    </Badge>
                  ) : isSelectedModelDisabled ? (
                    <Badge variant="danger">Selected model is disabled</Badge>
                  ) : (
                    <Badge variant="warning">No enabled model</Badge>
                  )}
                </>
              ) : savedDefaultModel ? (
                <Badge variant="violet">Default: {savedDefaultModel.displayName}</Badge>
              ) : (
                <Badge variant="warning">Enable a model in Model Manager</Badge>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setDetailsModalOpen(true)}
                disabled={!activeConversation}
                icon={<Info className="h-3.5 w-3.5" />}
              >
                Details
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={handleExportConversation}
                disabled={!activeConversation}
                icon={<Download className="h-3.5 w-3.5" />}
              >
                Export
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={handleClearMessages}
                disabled={!activeConversation || activeConversation.messages.length === 0}
                icon={<Eraser className="h-3.5 w-3.5" />}
              >
                Clear
              </Button>
              <Button
                size="sm"
                variant={settingsOpen ? 'primary' : 'secondary'}
                onClick={() => setSettingsOpen((o) => !o)}
                icon={<SlidersHorizontal className="h-3.5 w-3.5" />}
              >
                Chat Settings
              </Button>
            </div>
          </div>

          <div className="flex min-h-0 flex-1">
            <div className="flex min-w-0 flex-1 flex-col">
              <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-6">
                {!activeConversation || activeConversation.messages.length === 0 ? (
                  <EmptyState
                    title="Start a Conversation"
                    description="Choose an enabled provider and model above and send a message to receive a real AI response."
                    icon={<Bot className="h-5 w-5" />}
                  />
                ) : (
                  activeConversation.messages.map((msg) => (
                    <div
                      key={msg.id}
                      className={`flex gap-3 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                    >
                      {msg.role !== 'user' && (
                        <div className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-neon)]">
                          <Bot className="h-4 w-4" />
                        </div>
                      )}

                      <div
                        className={`max-w-3xl rounded-2xl border px-4 py-3 ${
                          msg.role === 'user'
                            ? 'border-violet-400/30 bg-gradient-to-br from-violet-600/25 to-purple-700/20'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]/55'
                        }`}
                      >
                        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-3 text-[11px] text-[var(--text-muted)]">
                          <span className="font-medium text-[var(--text-secondary)]">
                            {msg.role === 'user'
                              ? 'You'
                              : `${msg.providerName ?? 'AI'} · ${msg.modelIdentifier ?? ''}`}
                          </span>
                          <span className="tabular-nums">
                            {new Date(msg.timestamp).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>

                        {msg.status === 'error' ? (
                          <div className="flex items-start gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-200">
                            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                            <div>
                              <p className="font-semibold">AI Request Error</p>
                              <p className="mt-0.5 text-[var(--text-secondary)]">{msg.errorMessage}</p>
                            </div>
                          </div>
                        ) : (
                          <MarkdownRenderer content={msg.content} />
                        )}

                        {msg.role === 'assistant' && (
                          <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] pt-2">
                            <button
                              type="button"
                              onClick={() => handleCopyMessage(msg)}
                              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-[var(--text-muted)] hover:bg-[var(--accent-soft)] hover:text-[var(--text-primary)]"
                            >
                              {copiedMsgId === msg.id ? (
                                <Check className="h-3 w-3 text-emerald-400" />
                              ) : (
                                <Copy className="h-3 w-3" />
                              )}
                              <span>{copiedMsgId === msg.id ? 'Copied' : 'Copy'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={handleRetryOrRegenerate}
                              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-[var(--text-muted)] hover:bg-[var(--accent-soft)] hover:text-[var(--text-primary)]"
                            >
                              <RefreshCw className="h-3 w-3" />
                              <span>{msg.status === 'error' ? 'Retry' : 'Regenerate'}</span>
                            </button>
                          </div>
                        )}
                      </div>

                      {msg.role === 'user' && (
                        <div className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--text-primary)]">
                          <User className="h-4 w-4" />
                        </div>
                      )}
                    </div>
                  ))
                )}

                {isProcessing && (
                  <div className="flex items-center gap-2.5 text-xs text-[var(--text-muted)]">
                    <div className="flex h-7 w-7 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-neon)]">
                      <Bot className="h-4 w-4 animate-pulse" />
                    </div>
                    <span>Generating AI response...</span>
                  </div>
                )}
              </div>

              <form
                onSubmit={handleSend}
                className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 sm:p-4"
              >
                {attachedFiles.length > 0 && (
                  <div className="mb-2 flex flex-wrap gap-1.5">
                    {attachedFiles.map((f) => (
                      <span
                        key={f.id}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-violet-400/35 bg-violet-500/15 px-2.5 py-1 text-[11px] text-[var(--text-primary)]"
                      >
                        <Paperclip className="h-3 w-3 text-[var(--accent-neon)]" />
                        <span>{f.filename}</span>
                        <button
                          type="button"
                          aria-label={`Remove ${f.filename}`}
                          onClick={() =>
                            setAttachedFiles((prev) => prev.filter((item) => item.id !== f.id))
                          }
                          className="text-[var(--text-muted)] hover:text-rose-400"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
                <div className="flex items-end gap-2">
                  <label
                    title={
                      entitlements?.effective_features.file_analysis === false
                        ? 'File attachments are not included in your current plan'
                        : 'Attach file (PDF, DOCX, PPTX, XLSX, CSV, TXT, PNG/JPG)'
                    }
                    className={`flex h-[54px] shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 px-3 text-[var(--text-secondary)] transition ${entitlements?.effective_features.file_analysis === false ? 'cursor-not-allowed opacity-50' : 'cursor-pointer hover:border-[var(--border-strong)] hover:text-[var(--accent-neon)]'}`}
                  >
                    <Paperclip className={`h-4 w-4 ${uploadingAttachment ? 'animate-pulse' : ''}`} />
                    <input
                      type="file"
                      className="hidden"
                      aria-label="Attach file"
                      accept=".pdf,.docx,.pptx,.xlsx,.csv,.txt,.md,.json,.png,.jpg,.jpeg,.webp"
                      onChange={handleAttachFile}
                      disabled={uploadingAttachment || isProcessing || entitlements?.effective_features.file_analysis === false}
                    />
                  </label>
                  <div className="flex-1">
                    <Textarea
                      aria-label="Message input"
                      value={composer}
                      onChange={(e) => setComposer(e.target.value)}
                      onKeyDown={handleComposerKeyDown}
                      placeholder="Type a message (Enter to send, Shift+Enter for new line)..."
                      className="min-h-[54px] max-h-[160px]"
                    />
                  </div>
                  <Button
                    type="submit"
                    disabled={!composer.trim() || isProcessing}
                    loading={isProcessing}
                    icon={<Send className="h-4 w-4" />}
                    className="h-[54px]"
                  >
                    Send
                  </Button>
                </div>
              </form>
            </div>

            {settingsOpen && (
              <aside className="w-72 shrink-0 space-y-4 border-l border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 p-4 text-xs">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">Chat Settings</h3>
                  <button
                    type="button"
                    onClick={() => setSettingsOpen(false)}
                    aria-label="Close chat settings"
                    className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--accent-soft)]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <Slider
                  label="Temperature"
                  value={aiConfig.temperature}
                  min={0}
                  max={2}
                  step={0.1}
                  onChange={(temperature) => setAiConfig((prev) => ({ ...prev, temperature }))}
                />

                <Input
                  type="number"
                  label="Max Output Tokens"
                  value={aiConfig.maxOutputTokens}
                  onChange={(e) =>
                    setAiConfig((prev) => ({ ...prev, maxOutputTokens: Number(e.target.value) }))
                  }
                />

                <Textarea
                  label="Conversation System Instructions"
                  value={activeConversation?.systemInstructionsOverride ?? aiConfig.systemInstructions}
                  onChange={(e) =>
                    updateActiveConversation((c) => ({
                      ...c,
                      systemInstructionsOverride: e.target.value,
                    }))
                  }
                  rows={4}
                />

                <Switch
                  checked={aiConfig.streamResponses}
                  onChange={(streamResponses) =>
                    setAiConfig((prev) => ({ ...prev, streamResponses }))
                  }
                  label="Stream Responses"
                  description="SSE when supported"
                />
              </aside>
            )}
          </div>
        </div>
      </div>

      <Modal
        open={detailsModalOpen}
        onClose={() => setDetailsModalOpen(false)}
        title="Conversation Details"
        subtitle={activeConversation?.title}
      >
        {activeConversation && (
          <div className="space-y-2 text-xs">
            <div>
              <span className="text-[var(--text-muted)]">Conversation ID:</span>{' '}
              <code className="font-mono">{activeConversation.id}</code>
            </div>
            <div>
              <span className="text-[var(--text-muted)]">Created:</span>{' '}
              <span>{new Date(activeConversation.createdAt).toLocaleString()}</span>
            </div>
            <div>
              <span className="text-[var(--text-muted)]">Updated:</span>{' '}
              <span>{new Date(activeConversation.updatedAt).toLocaleString()}</span>
            </div>
            <div>
              <span className="text-[var(--text-muted)]">Messages:</span>{' '}
              <span>{activeConversation.messages.length}</span>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
