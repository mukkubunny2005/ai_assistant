import { createContext, useContext } from 'react';
import type { BackendHealthStatus } from '../services/apiClient';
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

export interface AppStateContextValue {
  isAuthenticated: boolean;
  setAuthenticated: (auth: boolean) => void;
  accessToken: string | null;
  setAccessToken: (token: string | null) => void;
  backendHealth: BackendHealthStatus;
  isLiveMode: boolean;
  isLoadingData: boolean;
  backendError: string | null;
  entitlements: UserEntitlements | null;
  refreshBackendState: () => Promise<void>;
  signOutAll: () => Promise<void>;
  providers: AIProvider[];
  setProviders: React.Dispatch<React.SetStateAction<AIProvider[]>>;
  credentials: ApiCredential[];
  setCredentials: React.Dispatch<React.SetStateAction<ApiCredential[]>>;
  models: AIModel[];
  setModels: React.Dispatch<React.SetStateAction<AIModel[]>>;
  aiConfig: AIConfiguration;
  setAiConfig: React.Dispatch<React.SetStateAction<AIConfiguration>>;
  conversations: Conversation[];
  setConversations: React.Dispatch<React.SetStateAction<Conversation[]>>;
  testLogs: ProviderTestLog[];
  setTestLogs: React.Dispatch<React.SetStateAction<ProviderTestLog[]>>;
  tasks: TaskItem[];
  setTasks: React.Dispatch<React.SetStateAction<TaskItem[]>>;
  automations: AutomationRule[];
  setAutomations: React.Dispatch<React.SetStateAction<AutomationRule[]>>;
  automationLogs: AutomationLog[];
  setAutomationLogs: React.Dispatch<React.SetStateAction<AutomationLog[]>>;
  devices: DeviceRecord[];
  setDevices: React.Dispatch<React.SetStateAction<DeviceRecord[]>>;
  notifications: NotificationItem[];
  setNotifications: React.Dispatch<React.SetStateAction<NotificationItem[]>>;
  auditLogs: AuditLogItem[];
  setAuditLogs: React.Dispatch<React.SetStateAction<AuditLogItem[]>>;
  sessions: SessionRecord[];
  setSessions: React.Dispatch<React.SetStateAction<SessionRecord[]>>;
  consents: ConsentRecord[];
  setConsents: React.Dispatch<React.SetStateAction<ConsentRecord[]>>;
  userSettings: UserSettings;
  setUserSettings: React.Dispatch<React.SetStateAction<UserSettings>>;
}

export const AppStateContext = createContext<AppStateContextValue | null>(null);

export function useAppState() {
  const ctx = useContext(AppStateContext);
  if (!ctx) throw new Error('useAppState must be used inside AppStateProvider');
  return ctx;
}
