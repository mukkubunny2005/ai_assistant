import { KeyRound, Lock, ShieldCheck, ShieldOff } from 'lucide-react';
import { useState } from 'react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  DataTable,
  Input,
  LoadingState,
  Modal,
  Switch,
  type TableColumn,
} from '../components/ui';
import { useAppState } from '../contexts/appStateStore';
import { useToast } from '../contexts/toastStore';
import { enrollTotpMfa, isSupabaseAuthConfigured, verifyTotpMfa, type MfaEnrollResult } from '../services/supabaseAuth';
import type { AuditLogItem } from '../types/domain';

export function SecurityPage() {
  const {
    userSettings,
    setUserSettings,
    sessions,
    setSessions,
    auditLogs,
    credentials,
    isLiveMode,
    isLoadingData,
    accessToken,
  } = useAppState();
  const { addToast } = useToast();
  const [mfaModalOpen, setMfaModalOpen] = useState(false);
  const [mfaEnrollment, setMfaEnrollment] = useState<MfaEnrollResult | null>(null);
  const [mfaCode, setMfaCode] = useState('');

  if (isLoadingData) {
    return <LoadingState label="Loading security overview and audit logs..." />;
  }

  const startMfaEnrollment = async () => {
    if (!accessToken || !isSupabaseAuthConfigured) {
      addToast({
        title: 'Supabase Auth session required for TOTP MFA enrollment',
        type: 'error',
      });
      return;
    }
    try {
      const enrolled = await enrollTotpMfa(accessToken);
      setMfaEnrollment(enrolled);
      setMfaModalOpen(true);
    } catch (err) {
      addToast({
        title: 'MFA enrollment failed',
        description: err instanceof Error ? err.message : 'Supabase Auth error',
        type: 'error',
      });
    }
  };

  const auditColumns: TableColumn<AuditLogItem>[] = [
    {
      key: 'action',
      header: 'Action',
      render: (r) => <code className="font-mono text-xs text-[var(--accent-neon)]">{r.action}</code>,
    },
    {
      key: 'resource',
      header: 'Resource',
      render: (r) => <span className="text-xs text-[var(--text-secondary)]">{r.resourceType}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => (
        <Badge variant={r.status === 'success' ? 'success' : 'danger'}>{r.status}</Badge>
      ),
    },
    {
      key: 'details',
      header: 'Details',
      render: (r) => <span className="text-xs text-[var(--text-muted)]">{r.details}</span>,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardBody className="space-y-1.5 text-xs">
            <div className="text-[var(--text-muted)]">Account Security Status</div>
            <div className="flex items-center gap-2 text-base font-bold text-[var(--text-primary)]">
              <ShieldCheck className="h-5 w-5 text-emerald-400" />
              <span>{isLiveMode ? 'JWT + RLS Active' : 'Disconnected'}</span>
            </div>
            <p className="text-[var(--text-muted)]">No secrets in browser storage</p>
          </CardBody>
        </Card>

        <Card>
          <CardBody className="space-y-1.5 text-xs">
            <div className="text-[var(--text-muted)]">Multi-Factor Auth (MFA)</div>
            <div className="text-base font-bold text-[var(--text-primary)]">
              {userSettings.mfaEnabled ? 'Enabled' : 'Not Enrolled'}
            </div>
            <p className="text-[var(--text-muted)]">Managed via Supabase Auth TOTP</p>
          </CardBody>
        </Card>

        <Card>
          <CardBody className="space-y-1.5 text-xs">
            <div className="text-[var(--text-muted)]">Active Sessions</div>
            <div className="tabular-nums text-base font-bold text-[var(--text-primary)]">
              {sessions.length}
            </div>
            <p className="text-[var(--text-muted)]">Current JWT session</p>
          </CardBody>
        </Card>

        <Card>
          <CardBody className="space-y-1.5 text-xs">
            <div className="text-[var(--text-muted)]">Encrypted Credentials</div>
            <div className="tabular-nums text-base font-bold text-[var(--text-primary)]">
              {credentials.length}
            </div>
            <p className="text-[var(--text-muted)]">AES-256-GCM server vault</p>
          </CardBody>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="MFA Configuration"
            subtitle="TOTP authenticator enrollment via Supabase Auth"
            icon={<Lock className="h-4 w-4" />}
          />
          <CardBody className="space-y-4 text-xs">
            <Switch
              checked={userSettings.mfaEnabled}
              onChange={(checked) => {
                if (checked) {
                  void startMfaEnrollment();
                } else {
                  setUserSettings((prev) => ({ ...prev, mfaEnabled: false }));
                }
              }}
              label="Require 6-Digit TOTP Code on Sign In"
              description="Protects provider credentials, chat history, and security settings."
            />
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Active Sessions & Login History"
            subtitle="Current authenticated browser session"
            icon={<KeyRound className="h-4 w-4" />}
          />
          <CardBody className="space-y-3 text-xs">
            {sessions.map((s) => (
              <div
                key={s.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] p-3"
              >
                <div>
                  <div className="font-medium text-[var(--text-primary)]">{s.deviceLabel}</div>
                  <div className="text-[var(--text-muted)]">
                    {s.location} · {s.lastActiveAt}
                  </div>
                </div>
                {s.isCurrent ? (
                  <Badge variant="violet">Current Session</Badge>
                ) : (
                  <Button
                    size="sm"
                    variant="danger"
                    icon={<ShieldOff className="h-3.5 w-3.5" />}
                    onClick={() =>
                      setSessions((prev) => prev.filter((item) => item.id !== s.id))
                    }
                  >
                    Revoke
                  </Button>
                )}
              </div>
            ))}
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader title="Security Audit Logs" subtitle="Chronological log of sensitive control-center events" />
        <DataTable columns={auditColumns} data={auditLogs} rowKey={(r) => r.id} />
      </Card>

      <Modal
        open={mfaModalOpen}
        onClose={() => setMfaModalOpen(false)}
        title="Enroll TOTP Authenticator"
        subtitle="Scan or enter the TOTP secret in your authenticator app"
      >
        <div className="space-y-4 text-xs">
          {mfaEnrollment && (
            <div className="space-y-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/55 p-3">
              <div>
                Secret: <code className="font-mono text-[var(--accent-neon)]">{mfaEnrollment.secret}</code>
              </div>
              <div className="break-all text-[11px] text-[var(--text-muted)]">{mfaEnrollment.totpUri}</div>
            </div>
          )}
          <Input
            label="Enter 6-Digit Verification Code"
            value={mfaCode}
            onChange={(e) => setMfaCode(e.target.value)}
            placeholder="123456"
            maxLength={6}
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setMfaModalOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={async () => {
                if (!accessToken || !mfaEnrollment || !/^\d{6}$/.test(mfaCode.trim())) {
                  addToast({ title: 'Enter a valid 6-digit code', type: 'error' });
                  return;
                }
                try {
                  await verifyTotpMfa(accessToken, mfaEnrollment.factorId, mfaCode.trim());
                  setUserSettings((prev) => ({ ...prev, mfaEnabled: true }));
                  setMfaModalOpen(false);
                  setMfaCode('');
                  addToast({ title: 'MFA verified and enabled', type: 'success' });
                } catch (err) {
                  addToast({
                    title: 'MFA verification failed',
                    description: err instanceof Error ? err.message : 'Invalid code',
                    type: 'error',
                  });
                }
              }}
            >
              Verify & Enable
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
