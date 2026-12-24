import type { AIConfiguration, ConsentRecord, UserSettings } from '../types/domain';

export const DEFAULT_AI_CONFIG: AIConfiguration = {
  aiEnabled: true,
  systemInstructions:
    'You are AI Controller Assistant. Provide accurate, structured, helpful responses.',
  temperature: 0.4,
  maxOutputTokens: 2048,
  contextTurns: 12,
  streamResponses: true,
  markdownFormatting: true,
  conciseMode: false,
  defaultProviderId: '',
  defaultCredentialId: null,
  defaultModelId: '',
  fallbackProviderId: null,
  fallbackCredentialId: null,
  fallbackModelId: null,
};

export const DEFAULT_USER_SETTINGS: UserSettings = {
  fullName: '',
  email: '',
  language: 'en-US',
  timezone: 'UTC',
  chatRetentionDays: 90,
  finishedTaskRetentionDays: 30,
  syncPreferences: false,
  notifyProviderAlerts: true,
  notifyKeyErrors: true,
  notifyTasks: true,
  notifySecurity: true,
  mfaEnabled: false,
};

export const DEFAULT_CONSENT_DEFINITIONS: ConsentRecord[] = [
  {
    key: 'conversation_history',
    label: 'Conversation History Persistence',
    description: 'Store your AI chat conversations in Supabase PostgreSQL according to your retention window.',
    granted: false,
    updatedAt: '',
  },
  {
    key: 'provider_test_diagnostics',
    label: 'Provider Latency & Error Diagnostics',
    description: 'Record sanitized provider test outcomes and response latency (never raw API keys).',
    granted: false,
    updatedAt: '',
  },
  {
    key: 'future_device_sync',
    label: 'Future Device Synchronization Preparation',
    description: 'Allow storing device registration metadata for future Flutter pairing (disabled until connected).',
    granted: false,
    updatedAt: '',
  },
];
