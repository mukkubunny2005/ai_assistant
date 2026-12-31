import { useCallback, useEffect, useState, type ReactNode } from 'react';
import {
  DEFAULT_AI_CONFIG,
  DEFAULT_CONSENT_DEFINITIONS,
  DEFAULT_USER_SETTINGS,
} from '../data/defaults';
import { apiClient, ApiClientError, checkBackendHealth, clearApiCache, type BackendHealthStatus } from '../services/apiClient';
import {
  clearAuthSession,
  isSupabaseAuthConfigured,
  loadAuthSession,
  refreshAuthSession,
  signOutSession,
} from '../services/supabaseAuth';
import type {
  AIConfiguration,
  AIModel,
  AIProvider,
  ApiCredential,
  AuditLogItem,
  AutomationLog,
  AutomationRule,
  ConsentRecord,
  Conversation,
  DeviceRecord,
  NotificationItem,
  ProviderTestLog,
  SessionRecord,
  TaskItem,
  UserEntitlements,
  UserSettings,
} from '../types/domain';
import { AppStateContext } from './appStateStore';

interface AppStateProviderProps {
  children: ReactNode;
  initialSession?: {
    isAuthenticated: boolean;
    accessToken: string | null;
  };
}

export function AppStateProvider({ children, initialSession }: AppStateProviderProps) {
  const restoredSession = !initialSession ? loadAuthSession() : null;
  const nowSec = Math.floor(Date.now() / 1000);
  const restoredValid = Boolean(
    restoredSession &&
      (restoredSession.expiresAt === 0 || restoredSession.expiresAt > nowSec + 30),
  );
  const [isAuthenticated, setAuthenticated] = useState(
    initialSession?.isAuthenticated ?? Boolean(restoredSession && (restoredValid || restoredSession.refreshToken)),
  );
  const [accessToken, setAccessToken] = useState<string | null>(
    initialSession?.accessToken ?? (restoredValid ? restoredSession!.accessToken : null),
  );
  const [backendHealth, setBackendHealth] = useState<BackendHealthStatus>({ online: false });
  const [isLoadingData, setIsLoadingData] = useState(false);
  const [backendError, setBackendError] = useState<string | null>(null);
  const [entitlements, setEntitlements] = useState<UserEntitlements | null>(null);

  const [providers, setProviders] = useState<AIProvider[]>([]);
  const [credentials, setCredentials] = useState<ApiCredential[]>([]);
  const [models, setModels] = useState<AIModel[]>([]);
  const [aiConfig, setAiConfig] = useState<AIConfiguration>(DEFAULT_AI_CONFIG);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [testLogs, setTestLogs] = useState<ProviderTestLog[]>([]);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [automations, setAutomations] = useState<AutomationRule[]>([]);
  const [automationLogs, setAutomationLogs] = useState<AutomationLog[]>([]);
  const [devices, setDevices] = useState<DeviceRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [sessions, setSessions] = useState<SessionRecord[]>([]);
  const [consents, setConsents] = useState<ConsentRecord[]>(DEFAULT_CONSENT_DEFINITIONS);
  const [userSettings, setUserSettings] = useState<UserSettings>(DEFAULT_USER_SETTINGS);

  const isLiveMode = Boolean(accessToken && backendHealth.online);

  // Restore / silently refresh expired persisted Supabase session on reload
  useEffect(() => {
    if (initialSession || accessToken) return;
    const saved = loadAuthSession();
    if (!saved) return;
    const now = Math.floor(Date.now() / 1000);
    if (saved.expiresAt === 0 || saved.expiresAt > now + 30) {
      setAccessToken(saved.accessToken);
      setAuthenticated(true);
      setUserSettings((prev) => ({
        ...prev,
        email: saved.user.email || prev.email,
        fullName: saved.user.fullName || prev.fullName || 'Super Admin',
      }));
      return;
    }
    if (saved.refreshToken && isSupabaseAuthConfigured) {
      refreshAuthSession(saved.refreshToken)
        .then((refreshed) => {
          setAccessToken(refreshed.accessToken);
          setAuthenticated(true);
          setUserSettings((prev) => ({
            ...prev,
            email: refreshed.user.email || prev.email,
            fullName: refreshed.user.fullName || prev.fullName || 'Super Admin',
          }));
        })
        .catch(() => {
          clearAuthSession();
          setAccessToken(null);
          setAuthenticated(false);
        });
    } else {
      clearAuthSession();
      setAuthenticated(false);
    }
  }, [accessToken, initialSession]);

  useEffect(() => {
    if (isAuthenticated && accessToken) return;
    let active = true;
    const probe = () => {
      checkBackendHealth().then((health) => {
        if (active) setBackendHealth(health);
      });
    };
    probe();
    const timer = window.setInterval(() => {
      if (!backendHealth.online) {
        probe();
      }
    }, 8000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [accessToken, backendHealth.online, isAuthenticated]);

  const refreshBackendState = useCallback(async () => {
    if (!accessToken) {
      const health = await checkBackendHealth();
      setBackendHealth(health);
      if (!health.online) {
        setBackendError(
          'FastAPI backend is unreachable at http://127.0.0.1:8000. Start uvicorn and check CORS settings.',
        );
      } else {
        setBackendError(null);
      }
      return;
    }

    setIsLoadingData(true);
    setBackendError(null);
    try {
      type BootstrapPayload = {
        health?: { ready: boolean; database_mode: string; supabase_configured: boolean };
        entitlements?: UserEntitlements;
        providers?: Array<{
          id: string;
          provider_type: AIProvider['providerType'];
          display_name: string;
          base_url?: string;
          is_enabled: boolean;
          is_default: boolean;
          is_fallback: boolean;
          connection_status: AIProvider['connectionStatus'];
          last_tested_at: string | null;
          last_error_summary: string | null;
          supports_model_discovery: boolean;
        }>;
        credentials?: Array<{
          id: string;
          provider_id: string;
          label: string;
          key_prefix: string;
          key_last4: string;
          is_enabled: boolean;
          validation_status: ApiCredential['validationStatus'];
          last_validated_at: string | null;
          last_used_at?: string | null;
          last_error_summary?: string | null;
          usage_count?: number;
          created_at?: string | null;
        }>;
        models?: Array<{
          id: string;
          provider_id: string;
          model_identifier: string;
          display_name: string;
          source: 'discovered' | 'manual';
          capabilities: AIModel['capabilities'];
          context_window: number;
          max_output_limit: number;
          is_enabled: boolean;
          is_default: boolean;
          is_fallback: boolean;
          discovered_by_credential_id?: string | null;
          last_discovered_at?: string | null;
          last_tested_at: string | null;
          last_error_summary?: string | null;
          accessible_credential_ids?: string[];
          notes?: string;
        }>;
        conversations?: Array<{
          id: string;
          title: string;
          provider_id: string | null;
          model_id: string | null;
          system_instructions_override?: string;
          created_at: string;
          updated_at: string;
        }>;
        tasks?: Array<{
          id: string;
          title: string;
          description: string;
          status: TaskItem['status'];
          priority: TaskItem['priority'];
          due_at: string | null;
          scheduled_for: string | null;
          completed_at: string | null;
          created_at: string;
        }>;
        notifications?: Array<{
          id: string;
          category: NotificationItem['category'];
          severity: NotificationItem['severity'];
          title: string;
          message: string;
          is_read: boolean;
          created_at: string;
        }>;
        test_logs?: Array<{
          id: string;
          provider_id: string | null;
          model_identifier: string | null;
          test_type: ProviderTestLog['testType'];
          status: ProviderTestLog['status'];
          latency_ms: number | null;
          error_category?: ProviderTestLog['errorCategory'];
          error_summary: string | null;
          created_at: string;
        }>;
        automations?: Array<{
          id: string;
          name: string;
          description: string;
          trigger_type: AutomationRule['triggerType'];
          action_type: AutomationRule['actionType'];
          requires_authorization: boolean;
          is_authorized: boolean;
          is_enabled: boolean;
          last_run_at: string | null;
        }>;
        devices?: {
          devices: Array<{
            id: string;
            device_name: string;
            device_type: string;
            platform: string;
            status: DeviceRecord['status'];
            last_sync_at: string | null;
            device_settings: Record<string, boolean>;
          }>;
        };
        settings?: {
          profile: { email: string; full_name: string; timezone: string; language: string };
          settings: {
            ai_enabled: boolean;
            language: string;
            default_provider_id: string | null;
            default_credential_id?: string | null;
            default_model_id: string | null;
            fallback_provider_id: string | null;
            fallback_credential_id?: string | null;
            fallback_model_id: string | null;
            system_instructions: string;
            temperature: number;
            max_output_tokens: number;
            context_turns: number;
            stream_responses: boolean;
            markdown_formatting: boolean;
            concise_mode: boolean;
            chat_retention_days: number;
            finished_task_retention_days: number;
            notification_prefs: Record<string, boolean>;
            sync_prefs: Record<string, boolean>;
          };
        };
        security_overview?: {
          audit_logs: Array<{
            id: string;
            action: string;
            resource_type: string;
            status: 'success' | 'blocked';
            ip_address: string | null;
            created_at: string;
          }>;
        };
        consents?: Array<{
          permission_key: string;
          granted: boolean;
          granted_at: string | null;
          revoked_at: string | null;
        }>;
      };

      let entRes: BootstrapPayload['entitlements'];
      let provRows: NonNullable<BootstrapPayload['providers']>;
      let credRows: NonNullable<BootstrapPayload['credentials']>;
      let modelRows: NonNullable<BootstrapPayload['models']>;
      let convRows: NonNullable<BootstrapPayload['conversations']>;
      let taskRows: NonNullable<BootstrapPayload['tasks']>;
      let notifRows: NonNullable<BootstrapPayload['notifications']>;
      let testRows: NonNullable<BootstrapPayload['test_logs']>;
      let autoRows: NonNullable<BootstrapPayload['automations']>;
      let devicesRes: NonNullable<BootstrapPayload['devices']>;
      let settingsRes: NonNullable<BootstrapPayload['settings']>;
      let securityRes: NonNullable<BootstrapPayload['security_overview']>;
      let consentRows: NonNullable<BootstrapPayload['consents']>;

      // Fast 2-call Admin Console hydration (avoids loading unused private user chat/task/device tables)
      const [health, fastEnt] = await Promise.all([
        checkBackendHealth(),
        apiClient.get<UserEntitlements>('/me/entitlements', accessToken),
      ]);
      setBackendHealth(health);
      if (!health.online) {
        setBackendError(
          'FastAPI backend is unreachable at http://127.0.0.1:8000. Start uvicorn and check CORS settings.',
        );
        return;
      }
      if (fastEnt) {
        setEntitlements(fastEnt);
        setUserSettings((prev) => ({
          ...prev,
          email: fastEnt.user.email || prev.email,
          fullName: prev.fullName || (fastEnt.user.role === 'admin' ? 'Super Admin' : fastEnt.user.email.split('@')[0]),
        }));
        return;
      }
      const bootstrapRes = await apiClient.get<BootstrapPayload>('/bootstrap', accessToken);
      if (bootstrapRes && bootstrapRes.health && Array.isArray(bootstrapRes.providers)) {
        setBackendHealth({
          online: bootstrapRes.health.ready,
          databaseMode: bootstrapRes.health.database_mode,
          supabaseConfigured: bootstrapRes.health.supabase_configured,
        });
        if (!bootstrapRes.health.ready) {
          setBackendError(
            'FastAPI backend is online, but the database connection is not ready.',
          );
          return;
        }
        entRes = bootstrapRes.entitlements;
        provRows = bootstrapRes.providers;
        credRows = bootstrapRes.credentials ?? [];
        modelRows = bootstrapRes.models ?? [];
        convRows = bootstrapRes.conversations ?? [];
        taskRows = bootstrapRes.tasks ?? [];
        notifRows = bootstrapRes.notifications ?? [];
        testRows = bootstrapRes.test_logs ?? [];
        autoRows = bootstrapRes.automations ?? [];
        devicesRes = bootstrapRes.devices ?? { devices: [] };
        settingsRes = bootstrapRes.settings!;
        securityRes = bootstrapRes.security_overview ?? { audit_logs: [] };
        consentRows = bootstrapRes.consents ?? [];
      } else {
        const health = await checkBackendHealth();
        setBackendHealth(health);
        if (!health.online) {
          setBackendError(
            'FastAPI backend is unreachable at http://127.0.0.1:8000. Start uvicorn and check CORS settings.',
          );
          return;
        }
        [
          entRes,
          provRows,
          credRows,
          modelRows,
          convRows,
          taskRows,
          notifRows,
          testRows,
          autoRows,
          devicesRes,
          settingsRes,
          securityRes,
          consentRows,
        ] = await Promise.all([
          apiClient.get<UserEntitlements>('/me/entitlements', accessToken),
          apiClient.get<NonNullable<BootstrapPayload['providers']>>('/providers', accessToken),
          apiClient.get<NonNullable<BootstrapPayload['credentials']>>('/credentials', accessToken),
          apiClient.get<NonNullable<BootstrapPayload['models']>>('/models', accessToken),
          apiClient.get<NonNullable<BootstrapPayload['conversations']>>('/conversations', accessToken),
          apiClient.get<NonNullable<BootstrapPayload['tasks']>>('/tasks', accessToken),
          apiClient.get<NonNullable<BootstrapPayload['notifications']>>('/notifications', accessToken),
          apiClient.get<NonNullable<BootstrapPayload['test_logs']>>('/playground/logs', accessToken),
          apiClient.get<NonNullable<BootstrapPayload['automations']>>('/automations', accessToken),
          apiClient.get<NonNullable<BootstrapPayload['devices']>>('/devices', accessToken),
          apiClient.get<NonNullable<BootstrapPayload['settings']>>('/settings', accessToken),
          apiClient.get<NonNullable<BootstrapPayload['security_overview']>>('/security/overview', accessToken),
          apiClient.get<NonNullable<BootstrapPayload['consents']>>('/privacy/consents', accessToken),
        ]);
      }

      setEntitlements(entRes?.user ? entRes : null);
      setProviders(
        provRows.map((p) => ({
          id: p.id,
          providerType: p.provider_type,
          displayName: p.display_name,
          baseUrl: p.base_url,
          isEnabled: p.is_enabled,
          isDefault: p.is_default,
          isFallback: p.is_fallback,
          connectionStatus: p.connection_status,
          lastTestedAt: p.last_tested_at,
          lastErrorSummary: p.last_error_summary,
          supportsModelDiscovery: p.supports_model_discovery,
        })),
      );
      setCredentials(
        credRows.map((c) => ({
          id: c.id,
          providerId: c.provider_id,
          label: c.label,
          keyPrefix: c.key_prefix,
          keyLast4: c.key_last4,
          isEnabled: c.is_enabled,
          validationStatus: c.validation_status,
          lastValidatedAt: c.last_validated_at,
          lastUsedAt: c.last_used_at ?? null,
          lastErrorSummary: c.last_error_summary ?? null,
          usageCount: c.usage_count ?? 0,
          createdAt: c.created_at ?? null,
          encryptionNote: 'Encrypted server-side with AES-256-GCM',
        })),
      );
      setModels(
        modelRows.map((m) => ({
          id: m.id,
          providerId: m.provider_id,
          modelIdentifier: m.model_identifier,
          displayName: m.display_name,
          source: m.source,
          capabilities: m.capabilities,
          contextWindow: m.context_window,
          maxOutputLimit: m.max_output_limit,
          isEnabled: m.is_enabled,
          isDefault: m.is_default,
          isFallback: m.is_fallback,
          discoveredByCredentialId: m.discovered_by_credential_id ?? null,
          lastDiscoveredAt: m.last_discovered_at ?? null,
          lastTestedAt: m.last_tested_at,
          lastErrorSummary: m.last_error_summary ?? null,
          accessibleCredentialIds: m.accessible_credential_ids ?? [],
          notes: m.notes,
        })),
      );
      setConversations(
        convRows.map((c) => ({
          id: c.id,
          title: c.title,
          providerId: c.provider_id ?? '',
          modelId: c.model_id ?? '',
          systemInstructionsOverride: c.system_instructions_override,
          createdAt: c.created_at,
          updatedAt: c.updated_at,
          isDemoSample: false,
          messages: [],
        })),
      );
      setTasks(
        taskRows.map((t) => ({
          id: t.id,
          title: t.title,
          description: t.description,
          status: t.status,
          priority: t.priority,
          dueAt: t.due_at,
          scheduledFor: t.scheduled_for,
          completedAt: t.completed_at,
          createdAt: t.created_at,
        })),
      );
      setNotifications(
        notifRows.map((n) => ({
          id: n.id,
          category: n.category,
          severity: n.severity,
          title: n.title,
          message: n.message,
          isRead: n.is_read,
          createdAt: n.created_at,
        })),
      );
      setTestLogs(
        testRows.map((t) => ({
          id: t.id,
          providerId: t.provider_id ?? '',
          providerName:
            provRows.find((p) => p.id === t.provider_id)?.display_name ?? 'Provider',
          modelIdentifier: t.model_identifier ?? '—',
          testType: t.test_type,
          status: t.status,
          latencyMs: t.latency_ms,
          errorCategory: t.error_category,
          summary: t.error_summary ?? '',
          testedAt: t.created_at,
        })),
      );
      setAutomations(
        autoRows.map((a) => ({
          id: a.id,
          name: a.name,
          description: a.description,
          triggerType: a.trigger_type,
          triggerSummary: a.trigger_type,
          actionType: a.action_type,
          actionSummary: a.action_type,
          requiresAuthorization: a.requires_authorization,
          isAuthorized: a.is_authorized,
          isEnabled: a.is_enabled,
          lastRunAt: a.last_run_at,
        })),
      );
      setDevices(
        devicesRes.devices.map((d) => ({
          id: d.id,
          deviceName: d.device_name,
          deviceType: d.device_type,
          platform: d.platform,
          status: d.status,
          lastSyncAt: d.last_sync_at,
          syncNotifications: Boolean(d.device_settings?.syncNotifications),
          allowRemoteTasks: Boolean(d.device_settings?.allowRemoteTasks),
        })),
      );
      setAiConfig({
        aiEnabled: settingsRes.settings.ai_enabled,
        systemInstructions: settingsRes.settings.system_instructions,
        temperature: settingsRes.settings.temperature,
        maxOutputTokens: settingsRes.settings.max_output_tokens,
        contextTurns: settingsRes.settings.context_turns,
        streamResponses: settingsRes.settings.stream_responses,
        markdownFormatting: settingsRes.settings.markdown_formatting,
        conciseMode: settingsRes.settings.concise_mode,
        defaultProviderId: settingsRes.settings.default_provider_id ?? '',
        defaultCredentialId: settingsRes.settings.default_credential_id ?? null,
        defaultModelId: settingsRes.settings.default_model_id ?? '',
        fallbackProviderId: settingsRes.settings.fallback_provider_id,
        fallbackCredentialId: settingsRes.settings.fallback_credential_id ?? null,
        fallbackModelId: settingsRes.settings.fallback_model_id,
      });
      setUserSettings((prev) => ({
        ...prev,
        fullName: settingsRes.profile.full_name,
        email: settingsRes.profile.email,
        timezone: settingsRes.profile.timezone,
        language: settingsRes.settings.language,
        chatRetentionDays: settingsRes.settings.chat_retention_days,
        finishedTaskRetentionDays: settingsRes.settings.finished_task_retention_days,
        syncPreferences: Boolean(settingsRes.settings.sync_prefs?.enabled),
        notifyProviderAlerts:
          settingsRes.settings.notification_prefs?.provider ?? prev.notifyProviderAlerts,
        notifyKeyErrors:
          settingsRes.settings.notification_prefs?.api_key ?? prev.notifyKeyErrors,
        notifyTasks: settingsRes.settings.notification_prefs?.task ?? prev.notifyTasks,
        notifySecurity: settingsRes.settings.notification_prefs?.security ?? prev.notifySecurity,
      }));
      setAuditLogs(
        securityRes.audit_logs.map((a) => ({
          id: a.id,
          action: a.action,
          resourceType: a.resource_type,
          status: a.status,
          ipAddress: a.ip_address ?? '127.0.0.1',
          timestamp: a.created_at,
          details: `${a.resource_type} (${a.status})`,
        })),
      );
      setSessions([
        {
          id: 'current-jwt-session',
          deviceLabel: window.navigator.userAgent.slice(0, 64) || 'Current Browser Session',
          location: window.location.host || 'localhost',
          lastActiveAt: 'Active now',
          isCurrent: true,
        },
      ]);
      setConsents(
        DEFAULT_CONSENT_DEFINITIONS.map((c) => {
          const match = consentRows.find((r) => r.permission_key === c.key);
          if (!match) return c;
          return {
            ...c,
            granted: match.granted,
            updatedAt: match.granted_at || match.revoked_at || '',
          };
        }),
      );
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.status === 401) {
          setBackendError('Session expired or unauthorized. Please sign in again to sync with Supabase.');
        } else {
          setBackendError(`${err.message} (${err.code})`);
        }
      } else {
        const recheck = await checkBackendHealth();
        setBackendHealth(recheck);
        setBackendError(
          recheck.online
            ? err instanceof Error
              ? `Failed to synchronize dashboard resources: ${err.message}`
              : 'Failed to synchronize dashboard resources.'
            : 'FastAPI backend is unreachable at http://127.0.0.1:8000. Ensure the backend server is running.',
        );
      }
    } finally {
      setIsLoadingData(false);
    }
  }, [accessToken]);

  useEffect(() => {
    if (!isAuthenticated || !accessToken) return;
    let active = true;
    Promise.resolve().then(() => {
      if (active) {
        void refreshBackendState();
      }
    });
    return () => {
      active = false;
    };
  }, [isAuthenticated, accessToken, refreshBackendState]);

  const signOutAll = useCallback(async () => {
    if (accessToken) {
      await signOutSession(accessToken);
    }
    clearAuthSession();
    clearApiCache();
    setAccessToken(null);
    setAuthenticated(false);
    setBackendError(null);
    setEntitlements(null);
    setProviders([]);
    setCredentials([]);
    setModels([]);
    setConversations([]);
    setTestLogs([]);
    setTasks([]);
    setAutomations([]);
    setAutomationLogs([]);
    setDevices([]);
    setNotifications([]);
    setAuditLogs([]);
    setSessions([]);
    setAiConfig(DEFAULT_AI_CONFIG);
    setUserSettings(DEFAULT_USER_SETTINGS);
  }, [accessToken]);

  return (
    <AppStateContext.Provider
      value={{
        isAuthenticated,
        setAuthenticated,
        accessToken,
        setAccessToken,
        backendHealth,
        isLiveMode,
        isLoadingData,
        backendError,
        entitlements,
        refreshBackendState,
        signOutAll,
        providers,
        setProviders,
        credentials,
        setCredentials,
        models,
        setModels,
        aiConfig,
        setAiConfig,
        conversations,
        setConversations,
        testLogs,
        setTestLogs,
        tasks,
        setTasks,
        automations,
        setAutomations,
        automationLogs,
        setAutomationLogs,
        devices,
        setDevices,
        notifications,
        setNotifications,
        auditLogs,
        setAuditLogs,
        sessions,
        setSessions,
        consents,
        setConsents,
        userSettings,
        setUserSettings,
      }}
    >
      {children}
    </AppStateContext.Provider>
  );
}
