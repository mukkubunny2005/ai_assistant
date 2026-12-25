export type ThemeMode = 'dark' | 'light';

export type ProviderType =
  | 'gemini'
  | 'openai'
  | 'anthropic'
  | 'groq'
  | 'deepseek'
  | 'xai'
  | 'mistral'
  | 'cohere'
  | 'perplexity'
  | 'together'
  | 'fireworks'
  | 'cerebras'
  | 'openrouter'
  | 'custom'
  | (string & {});

export type ConnectionStatus = 'untested' | 'connected' | 'error' | 'disabled';

export interface AIProvider {
  id: string;
  providerType: ProviderType;
  displayName: string;
  baseUrl?: string;
  isEnabled: boolean;
  isDefault: boolean;
  isFallback: boolean;
  isGlobalAdminManaged: boolean;
  connectionStatus: ConnectionStatus;
  lastTestedAt: string | null;
  lastErrorSummary: string | null;
  supportsModelDiscovery: boolean;
}

export type ValidationStatus = 'unvalidated' | 'valid' | 'invalid' | 'disabled';

export interface ApiCredential {
  id: string;
  providerId: string;
  label: string;
  keyPrefix: string;
  keyLast4: string;
  isEnabled: boolean;
  validationStatus: ValidationStatus;
  lastValidatedAt: string | null;
  lastUsedAt?: string | null;
  lastErrorSummary?: string | null;
  usageCount?: number;
  createdAt?: string | null;
  /** Stored only as encrypted ciphertext in backend (Phase 4/5); never stored in browser storage. */
  encryptionNote: string;
}

export type ModelCapability = 'chat' | 'streaming' | 'vision' | 'tools' | 'json';

export interface AIModel {
  id: string;
  providerId: string;
  isGlobalAdminManaged: boolean;
  modelIdentifier: string;
  displayName: string;
  allowedPlanSlugs: string[];
  source: 'discovered' | 'manual';
  capabilities: ModelCapability[];
  contextWindow: number;
  maxOutputLimit: number;
  isEnabled: boolean;
  isDefault: boolean;
  isFallback: boolean;
  discoveredByCredentialId?: string | null;
  lastDiscoveredAt?: string | null;
  lastTestedAt: string | null;
  lastErrorSummary?: string | null;
  accessibleCredentialIds?: string[];
  notes?: string;
}

export interface AIConfiguration {
  aiEnabled: boolean;
  systemInstructions: string;
  temperature: number;
  maxOutputTokens: number;
  contextTurns: number;
  streamResponses: boolean;
  markdownFormatting: boolean;
  conciseMode: boolean;
  defaultProviderId: string;
  defaultCredentialId: string | null;
  defaultModelId: string;
  fallbackProviderId: string | null;
  fallbackCredentialId: string | null;
  fallbackModelId: string | null;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  providerName?: string;
  modelIdentifier?: string;
  timestamp: string;
  status: 'completed' | 'error';
  latencyMs?: number;
  errorMessage?: string;
  isDemoSample?: boolean;
}

export interface Conversation {
  id: string;
  title: string;
  providerId: string;
  modelId: string;
  systemInstructionsOverride?: string;
  createdAt: string;
  updatedAt: string;
  isDemoSample: boolean;
  messages: ChatMessage[];
}

export type ProviderErrorCategory =
  | 'invalid_api_key'
  | 'unauthorized'
  | 'rate_limit'
  | 'insufficient_quota'
  | 'model_not_found'
  | 'provider_unavailable'
  | 'network_error'
  | 'unsupported_operation';

export interface ProviderTestLog {
  id: string;
  providerId: string;
  providerName: string;
  modelIdentifier: string;
  testType: 'connection' | 'model_discovery' | 'prompt';
  status: 'success' | 'failed';
  latencyMs: number | null;
  errorCategory?: ProviderErrorCategory;
  summary: string;
  testedAt: string;
}

export type TaskStatus = 'pending' | 'in_progress' | 'scheduled' | 'completed' | 'cancelled';
export type TaskPriority = 'low' | 'medium' | 'high';

export interface TaskItem {
  id: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  dueAt: string | null;
  scheduledFor: string | null;
  completedAt: string | null;
  createdAt: string;
}

export interface AutomationRule {
  id: string;
  name: string;
  description: string;
  triggerType: 'schedule' | 'provider_error' | 'task_due' | 'manual';
  triggerSummary: string;
  actionType: 'notify' | 'summarize_tasks' | 'health_check' | 'export_report';
  actionSummary: string;
  requiresAuthorization: boolean;
  isAuthorized: boolean;
  isEnabled: boolean;
  lastRunAt: string | null;
}

export interface AutomationLog {
  id: string;
  automationId: string;
  automationName: string;
  status: 'success' | 'failed' | 'skipped';
  startedAt: string;
  summary: string;
  errorDetails?: string;
}

export interface DeviceRecord {
  id: string;
  deviceName: string;
  deviceType: string;
  platform: string;
  status: 'pending' | 'authorized' | 'revoked';
  lastSyncAt: string | null;
  syncNotifications: boolean;
  allowRemoteTasks: boolean;
}

export interface NotificationItem {
  id: string;
  category: 'provider' | 'api_key' | 'task' | 'automation' | 'security' | 'system';
  severity: 'info' | 'warning' | 'error' | 'success';
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

export interface AuditLogItem {
  id: string;
  action: string;
  resourceType: string;
  status: 'success' | 'blocked';
  ipAddress: string;
  timestamp: string;
  details: string;
}

export interface SessionRecord {
  id: string;
  deviceLabel: string;
  location: string;
  lastActiveAt: string;
  isCurrent: boolean;
}

export interface ConsentRecord {
  key: string;
  label: string;
  description: string;
  granted: boolean;
  updatedAt: string;
}

export interface UserSettings {
  fullName: string;
  email: string;
  language: string;
  timezone: string;
  chatRetentionDays: number;
  finishedTaskRetentionDays: number;
  syncPreferences: boolean;
  notifyProviderAlerts: boolean;
  notifyKeyErrors: boolean;
  notifyTasks: boolean;
  notifySecurity: boolean;
  mfaEnabled: boolean;
}

export interface UserEntitlements {
  user: {
    id: string;
    email: string;
    role: 'user' | 'admin';
    account_status: 'active' | 'suspended';
  };
  plan: {
    id: string;
    slug: string;
    name: string;
    price_cents: number;
    billing_period: string;
  };
  subscription_status: string;
  is_trial: boolean;
  is_downgraded_to_free: boolean;
  expires_at: string | null;
  trial_seconds_remaining: number;
  limits: {
    daily_ai_requests_limit: number;
    monthly_ai_requests_limit: number;
    max_memories: number;
  };
  usage: {
    daily_ai_used: number;
    monthly_ai_used: number;
  };
  effective_features: Record<string, boolean>;
  app_controls: {
    maintenance_mode: boolean;
    maintenance_message: string;
    emergency_ai_stop: boolean;
    min_supported_app_version: string;
    announcement_active: boolean;
    announcement_title: string | null;
    announcement_body: string | null;
  };
}
