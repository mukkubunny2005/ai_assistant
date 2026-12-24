import { AlertOctagon, Megaphone, RefreshCw, Save, ShieldCheck, Sliders } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  DataTable,
  ErrorBanner,
  Input,
  LoadingState,
  Switch,
  Textarea,
  type TableColumn,
} from '../../components/ui';
import { useAppState } from '../../contexts/appStateStore';
import { useToast } from '../../contexts/toastStore';
import { apiClient, ApiClientError } from '../../services/apiClient';

interface AppControlsState {
  maintenance_mode: boolean;
  maintenance_message: string;
  emergency_ai_stop: boolean;
  min_supported_app_version: string;
  trial_duration_days: number;
  announcement_title: string;
  announcement_body: string;
  announcement_active: boolean;
  enabled_features: Record<string, boolean>;
  provider_availability: Record<string, boolean>;
}

interface AdminAuditLogRow {
  id: string;
  admin_user_id: string;
  action: string;
  target_type: string;
  target_id: string | null;
  ip_address: string | null;
  created_at: string;
}

export function AdminAppControlsPage() {
  const { accessToken, refreshBackendState } = useAppState();
  const { addToast } = useToast();

  const [controls, setControls] = useState<AppControlsState | null>(null);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadControls = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const [ctrl, logs] = await Promise.all([
        apiClient.get<AppControlsState>('/admin/app-controls', accessToken),
        apiClient.get<AdminAuditLogRow[]>('/admin/audit-logs', accessToken),
      ]);
      setControls(ctrl);
      setAuditLogs(logs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load app controls.');
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    if (!accessToken) return;
    let active = true;
    Promise.all([
      apiClient.get<AppControlsState>('/admin/app-controls', accessToken),
      apiClient.get<AdminAuditLogRow[]>('/admin/audit-logs', accessToken),
    ])
      .then(([ctrl, logs]) => {
        if (!active) return;
        setControls(ctrl);
        setAuditLogs(logs);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load app controls.');
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [accessToken]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!accessToken || !controls) return;
    setSaving(true);
    try {
      const updated = await apiClient.patch<AppControlsState>('/admin/app-controls', controls, accessToken);
      setControls(updated);
      addToast({
        title: 'App Controls saved & audited',
        description: 'Changes are active immediately across web and mobile APIs.',
        type: 'success',
      });
      await loadControls();
      await refreshBackendState();
    } catch (err) {
      addToast({
        title: 'Save failed',
        description: err instanceof ApiClientError ? err.message : 'Could not update controls.',
        type: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  if (loading && !controls) {
    return <LoadingState label="Loading App Control Center..." />;
  }

  const auditCols: TableColumn<AdminAuditLogRow>[] = [
    {
      key: 'action',
      header: 'Action',
      render: (row) => <Badge variant="violet">{row.action}</Badge>,
    },
    {
      key: 'target',
      header: 'Target',
      render: (row) => (
        <span className="font-mono text-xs">
          {row.target_type}
          {row.target_id ? `:${row.target_id}` : ''}
        </span>
      ),
    },
    {
      key: 'ip',
      header: 'Client IP',
      render: (row) => <span className="font-mono text-xs text-[var(--text-muted)]">{row.ip_address ?? '—'}</span>,
    },
    {
      key: 'time',
      header: 'Timestamp',
      render: (row) => <span className="text-xs">{new Date(row.created_at).toLocaleString()}</span>,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[var(--text-primary)]">App Control Center</h2>
          <p className="text-xs text-[var(--text-muted)]">
            Global kill-switches, maintenance banner, trial duration, and mobile version gates.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          icon={<RefreshCw className="h-3.5 w-3.5" />}
          onClick={() => void loadControls()}
          loading={loading}
        >
          Reload
        </Button>
      </div>

      {error && <ErrorBanner title="Failed to load app controls" message={error} />}

      {controls && (
        <form onSubmit={(e) => void handleSave(e)} className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader
                title="Safety & Emergency Switches"
                subtitle="Applies immediately to FastAPI AI & mobile routes"
                icon={<AlertOctagon className="h-4 w-4" />}
              />
              <CardBody className="space-y-5">
                <Switch
                  checked={controls.emergency_ai_stop}
                  onChange={(checked) => setControls({ ...controls, emergency_ai_stop: checked })}
                  label="Emergency AI Stop"
                  description="Halts all AI generation requests across web and Flutter immediately (HTTP 503)."
                />
                <Switch
                  checked={controls.maintenance_mode}
                  onChange={(checked) => setControls({ ...controls, maintenance_mode: checked })}
                  label="Global Maintenance Mode"
                  description="Puts AI execution into scheduled maintenance while keeping read-only status routes available."
                />
                <Textarea
                  label="Maintenance Notice"
                  value={controls.maintenance_message}
                  onChange={(e) => setControls({ ...controls, maintenance_message: e.target.value })}
                />
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Input
                    label="Min Supported App Version"
                    value={controls.min_supported_app_version}
                    onChange={(e) => setControls({ ...controls, min_supported_app_version: e.target.value })}
                  />
                  <Input
                    label="New User Trial Days"
                    type="number"
                    min="0"
                    max="90"
                    value={String(controls.trial_duration_days)}
                    onChange={(e) =>
                      setControls({ ...controls, trial_duration_days: Number(e.target.value) || 0 })
                    }
                  />
                </div>
              </CardBody>
            </Card>

            <Card>
              <CardHeader
                title="Announcements & Feature Flags"
                subtitle="Dynamic broadcasts and provider switches"
                icon={<Megaphone className="h-4 w-4" />}
              />
              <CardBody className="space-y-4">
                <Switch
                  checked={controls.announcement_active}
                  onChange={(checked) => setControls({ ...controls, announcement_active: checked })}
                  label="Publish Platform Announcement"
                  description="Shown in the top bar for logged-in users and Flutter clients."
                />
                <Input
                  label="Announcement Title"
                  value={controls.announcement_title}
                  onChange={(e) => setControls({ ...controls, announcement_title: e.target.value })}
                />
                <Textarea
                  label="Announcement Body"
                  value={controls.announcement_body}
                  onChange={(e) => setControls({ ...controls, announcement_body: e.target.value })}
                />

                <div className="space-y-2 border-t border-[var(--border-subtle)] pt-3">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)]">
                    <Sliders className="h-3.5 w-3.5" /> Global Feature Switches
                  </p>
                  {Object.entries(controls.enabled_features).map(([key, enabled]) => (
                    <Switch
                      key={key}
                      checked={enabled}
                      label={key.replaceAll('_', ' ')}
                      onChange={(checked) =>
                        setControls({
                          ...controls,
                          enabled_features: { ...controls.enabled_features, [key]: checked },
                        })
                      }
                    />
                  ))}
                </div>

                <div className="space-y-2 border-t border-[var(--border-subtle)] pt-3">
                  <p className="text-xs font-semibold text-[var(--text-secondary)]">Provider Availability Gates</p>
                  {Object.entries(controls.provider_availability).map(([prov, avail]) => (
                    <Switch
                      key={prov}
                      checked={avail}
                      label={prov}
                      onChange={(checked) =>
                        setControls({
                          ...controls,
                          provider_availability: { ...controls.provider_availability, [prov]: checked },
                        })
                      }
                    />
                  ))}
                </div>
              </CardBody>
            </Card>
          </div>

          <div className="flex justify-end">
            <Button type="submit" icon={<Save className="h-4 w-4" />} loading={saving}>
              Save & Audit Controls
            </Button>
          </div>
        </form>
      )}

      <Card>
        <CardHeader title="Administrative Audit Log" subtitle="Immutable compliance trail" icon={<ShieldCheck className="h-4 w-4" />} />
        <CardBody className="p-0">
          <DataTable columns={auditCols} data={auditLogs} rowKey={(row) => row.id} />
        </CardBody>
      </Card>
    </div>
  );
}
