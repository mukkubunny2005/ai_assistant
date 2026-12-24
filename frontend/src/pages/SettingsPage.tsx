import { Save, Settings } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  Button,
  Card,
  CardBody,
  CardHeader,
  Input,
  LoadingState,
  Select,
  Switch,
} from '../components/ui';
import { useAppState } from '../contexts/appStateStore';
import { useTheme } from '../contexts/themeStore';
import { useToast } from '../contexts/toastStore';
import { apiClient } from '../services/apiClient';
import type { AIConfiguration, AIModel, AIProvider, UserSettings } from '../types/domain';

function SettingsForm({
  initialSettings,
  aiConfig,
  setAiConfig,
  providers,
  models,
  accessToken,
  refreshBackendState,
}: {
  initialSettings: UserSettings;
  aiConfig: AIConfiguration;
  setAiConfig: React.Dispatch<React.SetStateAction<AIConfiguration>>;
  providers: AIProvider[];
  models: AIModel[];
  accessToken: string | null;
  refreshBackendState: () => Promise<void>;
}) {
  const { theme, setTheme } = useTheme();
  const { addToast } = useToast();
  const [draft, setDraft] = useState(initialSettings);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!accessToken) {
      addToast({ title: 'Authentication required', type: 'error' });
      return;
    }
    try {
      await apiClient.patch(
        '/settings',
        {
          full_name: draft.fullName,
          language: draft.language,
          theme,
          default_provider_id: aiConfig.defaultProviderId || null,
          default_model_id: aiConfig.defaultModelId || null,
          chat_retention_days: draft.chatRetentionDays,
          finished_task_retention_days: draft.finishedTaskRetentionDays,
          sync_prefs: { enabled: draft.syncPreferences },
        },
        accessToken,
      );
      await refreshBackendState();
      addToast({ title: 'Settings saved', type: 'success' });
    } catch (err) {
      addToast({
        title: 'Failed to save settings',
        description: err instanceof Error ? err.message : 'Backend error',
        type: 'error',
      });
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-6">
      <Card>
        <CardHeader
          title="Profile & Account"
          subtitle="Identity and regional preferences"
          icon={<Settings className="h-4 w-4" />}
          action={
            <Link to="/security">
              <Button variant="secondary" size="sm">
                Password & Security
              </Button>
            </Link>
          }
        />
        <CardBody className="grid gap-4 sm:grid-cols-2">
          <Input
            id="set-name"
            label="Full Name"
            value={draft.fullName}
            onChange={(e) => setDraft((prev) => ({ ...prev, fullName: e.target.value }))}
          />
          <Input
            id="set-email"
            type="email"
            label="Account Email"
            value={draft.email}
            disabled
          />
          <Select
            id="set-lang"
            label="Language Preference"
            value={draft.language}
            onChange={(e) => setDraft((prev) => ({ ...prev, language: e.target.value }))}
          >
            <option value="en-US">English (US)</option>
            <option value="en-GB">English (UK)</option>
          </Select>
          <Select
            id="set-theme"
            label="Interface Theme"
            value={theme}
            onChange={(e) => setTheme(e.target.value as 'dark' | 'light')}
          >
            <option value="dark">Deep Dark Purple / Neon Violet</option>
            <option value="light">Light Lavender / High Contrast</option>
          </Select>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Default AI Provider & Behavior"
          subtitle="Quick defaults synchronized with AI Configuration"
          action={
            <Link to="/ai-config">
              <Button variant="ghost" size="sm">
                Advanced AI Config
              </Button>
            </Link>
          }
        />
        <CardBody className="grid gap-4 sm:grid-cols-2">
          <Select
            id="set-def-prov"
            label="Default AI Provider"
            value={aiConfig.defaultProviderId}
            onChange={(e) => {
              const provId = e.target.value;
              const firstMod = models.find((m) => m.providerId === provId);
              setAiConfig((prev) => ({
                ...prev,
                defaultProviderId: provId,
                defaultModelId: firstMod?.id ?? '',
              }));
            }}
          >
            <option value="">Select Provider</option>
            {providers.map((p) => (
              <option key={p.id} value={p.id}>
                {p.displayName}
              </option>
            ))}
          </Select>

          <Select
            id="set-def-mod"
            label="Default Model"
            value={aiConfig.defaultModelId}
            onChange={(e) =>
              setAiConfig((prev) => ({ ...prev, defaultModelId: e.target.value }))
            }
          >
            <option value="">Select Model</option>
            {models
              .filter((m) => m.providerId === aiConfig.defaultProviderId)
              .map((m) => (
                <option key={m.id} value={m.id}>
                  {m.displayName}
                </option>
              ))}
          </Select>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Data Retention & Synchronization" />
        <CardBody className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              type="number"
              label="Chat Retention (Days)"
              value={draft.chatRetentionDays}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, chatRetentionDays: Number(e.target.value) }))
              }
            />
            <Input
              type="number"
              label="Finished Tasks Retention (Days)"
              value={draft.finishedTaskRetentionDays}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  finishedTaskRetentionDays: Number(e.target.value),
                }))
              }
            />
          </div>

          <Switch
            checked={draft.syncPreferences}
            onChange={(syncPreferences) =>
              setDraft((prev) => ({ ...prev, syncPreferences }))
            }
            label="Cloud Settings Sync (Supabase)"
            description="Synchronize non-secret UI and AI configuration across authenticated browser sessions."
          />
        </CardBody>
      </Card>

      <div className="flex justify-end">
        <Button type="submit" icon={<Save className="h-4 w-4" />}>
          Save Settings
        </Button>
      </div>
    </form>
  );
}

export function SettingsPage() {
  const {
    userSettings,
    aiConfig,
    setAiConfig,
    providers,
    models,
    isLoadingData,
    accessToken,
    refreshBackendState,
  } = useAppState();

  if (isLoadingData) {
    return <LoadingState label="Loading settings..." />;
  }

  return (
    <SettingsForm
      key={JSON.stringify(userSettings)}
      initialSettings={userSettings}
      aiConfig={aiConfig}
      setAiConfig={setAiConfig}
      providers={providers}
      models={models}
      accessToken={accessToken}
      refreshBackendState={refreshBackendState}
    />
  );
}
