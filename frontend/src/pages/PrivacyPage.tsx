import { Download, ShieldCheck, Trash2 } from 'lucide-react';
import { useState } from 'react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Input,
  LoadingState,
  Modal,
  Select,
  Switch,
} from '../components/ui';
import { useAppState } from '../contexts/appStateStore';
import { useToast } from '../contexts/toastStore';
import { apiClient } from '../services/apiClient';

export function PrivacyPage() {
  const {
    consents,
    userSettings,
    setUserSettings,
    conversations,
    isLoadingData,
    accessToken,
    refreshBackendState,
  } = useAppState();
  const { addToast } = useToast();

  const [deleteDataModal, setDeleteDataModal] = useState(false);
  const [deleteAccountModal, setDeleteAccountModal] = useState(false);
  const [confirmPhrase, setConfirmPhrase] = useState('');

  if (isLoadingData) {
    return <LoadingState label="Loading privacy settings..." />;
  }

  const handleExportMyData = async () => {
    if (!accessToken) {
      addToast({ title: 'Authentication required', type: 'error' });
      return;
    }
    try {
      const safeBundle = await apiClient.get('/privacy/export', accessToken);
      const blob = new Blob([JSON.stringify(safeBundle, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'ai_controller_privacy_export.json';
      a.click();
      URL.revokeObjectURL(url);
      addToast({ title: 'Personal data export downloaded (secrets excluded)', type: 'success' });
    } catch (err) {
      addToast({
        title: 'Export failed',
        description: err instanceof Error ? err.message : 'Backend error',
        type: 'error',
      });
    }
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader
          title="Data Transparency & Privacy Policy"
          subtitle="What information AI Controller stores in Supabase PostgreSQL and why"
          icon={<ShieldCheck className="h-4 w-4" />}
        />
        <CardBody className="grid gap-3 text-xs sm:grid-cols-2">
          <div className="rounded-xl border border-[var(--border-subtle)] p-3.5">
            <div className="font-semibold text-[var(--text-primary)]">1. Identity & Sessions</div>
            <p className="mt-1 text-[var(--text-muted)]">
              Account email, profile preferences, and Supabase session tokens to isolate your workspace via Row Level Security.
            </p>
          </div>
          <div className="rounded-xl border border-[var(--border-subtle)] p-3.5">
            <div className="font-semibold text-[var(--text-primary)]">2. Encrypted Provider Credentials</div>
            <p className="mt-1 text-[var(--text-muted)]">
              Encrypted server-side with AES-256-GCM solely to forward your requested AI prompts to your chosen providers.
            </p>
          </div>
          <div className="rounded-xl border border-[var(--border-subtle)] p-3.5">
            <div className="font-semibold text-[var(--text-primary)]">3. Conversations & Tasks</div>
            <p className="mt-1 text-[var(--text-muted)]">
              Saved only to provide searchable history and workflows according to your retention window below.
            </p>
          </div>
          <div className="rounded-xl border border-[var(--border-subtle)] p-3.5">
            <div className="font-semibold text-[var(--text-primary)]">4. Audit & Diagnostic Logs</div>
            <p className="mt-1 text-[var(--text-muted)]">
              Sanitized test latency and security events without API keys or secrets.
            </p>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Consent Records" subtitle="Granular data processing preferences" />
        <CardBody className="space-y-4">
          {consents.map((consent) => (
            <div
              key={consent.key}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 p-3.5"
            >
              <Switch
                checked={consent.granted}
                onChange={async (granted) => {
                  if (!accessToken) return;
                  await apiClient.post(
                    '/privacy/consents',
                    { permission_key: consent.key, granted },
                    accessToken,
                  );
                  await refreshBackendState();
                }}
                label={consent.label}
                description={
                  consent.updatedAt
                    ? `${consent.description} (Updated: ${new Date(consent.updatedAt).toLocaleString()})`
                    : consent.description
                }
              />
            </div>
          ))}
        </CardBody>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Retention & Data Export" subtitle="Control how long records are kept" />
          <CardBody className="space-y-4 text-xs">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="font-medium text-[var(--text-primary)]">Chat History Retention</div>
                <div className="text-[var(--text-muted)]">Days before automatic cleanup</div>
              </div>
              <Select
                aria-label="Chat retention days"
                value={String(userSettings.chatRetentionDays)}
                onChange={async (e) => {
                  const days = Number(e.target.value);
                  setUserSettings((prev) => ({ ...prev, chatRetentionDays: days }));
                  if (accessToken) {
                    await apiClient.patch('/settings', { chat_retention_days: days }, accessToken);
                  }
                }}
                className="w-auto py-1.5 text-xs"
              >
                <option value="30">30 days</option>
                <option value="90">90 days</option>
                <option value="180">180 days</option>
                <option value="365">365 days</option>
              </Select>
            </div>

            <div className="flex items-center justify-between border-t border-[var(--border-subtle)] pt-4">
              <div>
                <div className="font-medium text-[var(--text-primary)]">Personal Data Access</div>
                <div className="text-[var(--text-muted)]">
                  Download non-secret account, consent, and metadata snapshot
                </div>
              </div>
              <Button variant="secondary" icon={<Download className="h-4 w-4" />} onClick={handleExportMyData}>
                Export JSON
              </Button>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Selective & Account Deletion"
            subtitle="Permanent removal actions require confirmation"
            action={<Badge variant="danger">Danger Zone</Badge>}
          />
          <CardBody className="space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] p-3">
              <div>
                <div className="font-medium text-[var(--text-primary)]">Delete Selected Data</div>
                <div className="text-[var(--text-muted)]">
                  Clear conversations or finished tasks
                </div>
              </div>
              <Button
                variant="secondary"
                size="sm"
                icon={<Trash2 className="h-3.5 w-3.5 text-rose-400" />}
                onClick={() => setDeleteDataModal(true)}
              >
                Delete Data
              </Button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-500/30 bg-rose-500/5 p-3">
              <div>
                <div className="font-medium text-rose-300">Account Deletion Workflow</div>
                <div className="text-[var(--text-muted)]">
                  Purges profile, encrypted keys, and user-owned tables
                </div>
              </div>
              <Button variant="danger" size="sm" onClick={() => setDeleteAccountModal(true)}>
                Delete Account
              </Button>
            </div>
          </CardBody>
        </Card>
      </div>

      <Modal
        open={deleteDataModal}
        onClose={() => setDeleteDataModal(false)}
        title="Delete Selected Data"
      >
        <div className="space-y-3 text-xs">
          <p className="text-[var(--text-secondary)]">Choose which datasets to permanently delete:</p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="danger"
              size="sm"
              onClick={async () => {
                if (!accessToken) return;
                await apiClient.post('/privacy/delete-data', { delete_conversations: true }, accessToken);
                await refreshBackendState();
                setDeleteDataModal(false);
                addToast({ title: 'All conversations deleted', type: 'warning' });
              }}
            >
              Clear All Conversations ({conversations.length})
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={async () => {
                if (!accessToken) return;
                await apiClient.post('/privacy/delete-data', { delete_finished_tasks: true }, accessToken);
                await refreshBackendState();
                setDeleteDataModal(false);
                addToast({ title: 'Finished tasks deleted', type: 'warning' });
              }}
            >
              Clear Finished Tasks
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={deleteAccountModal}
        onClose={() => {
          setDeleteAccountModal(false);
          setConfirmPhrase('');
        }}
        title="Confirm Account Deletion Workflow"
        subtitle="Permanently purges user-owned backend data"
      >
        <div className="space-y-4 text-xs">
          <p className="text-[var(--text-secondary)]">
            Type <code className="font-mono font-semibold text-rose-400">DELETE MY ACCOUNT</code> to confirm.
          </p>
          <Input
            value={confirmPhrase}
            onChange={(e) => setConfirmPhrase(e.target.value)}
            placeholder="DELETE MY ACCOUNT"
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setDeleteAccountModal(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={confirmPhrase !== 'DELETE MY ACCOUNT'}
              onClick={async () => {
                if (!accessToken) return;
                await apiClient.post(
                  '/privacy/delete-account',
                  { confirmation_phrase: confirmPhrase },
                  accessToken,
                );
                await refreshBackendState();
                addToast({ title: 'User data purged from backend', type: 'warning' });
                setDeleteAccountModal(false);
                setConfirmPhrase('');
              }}
            >
              Submit Deletion Request
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
