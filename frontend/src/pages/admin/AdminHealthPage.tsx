import { AlertTriangle, Database, HeartPulse, Plus, RefreshCw, Server } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Badge, Button, Card, CardBody, CardHeader, ErrorBanner, Input, LoadingState, Select, Textarea } from '../../components/ui';
import { useAppState } from '../../contexts/appStateStore';
import { useToast } from '../../contexts/toastStore';
import { apiClient } from '../../services/apiClient';

interface SystemHealthResp {
  api_status: string;
  deployment_version: string;
  database: { connected: boolean; mode: string; latency_ms: number };
  storage: { mode: string; retention_minutes: number };
  workers: { name: string; status: string; active_jobs: number; last_heartbeat_at: string }[];
  providers: { name: string; type: string; enabled: boolean; status: string }[];
  incidents: { id: string; title: string; severity: string; status: string; summary: string; created_at: string }[];
  backups: { id: string; backup_ref: string; backup_type: string; status: string; created_at: string }[];
}

export function AdminHealthPage() {
  const { accessToken } = useAppState();
  const { addToast } = useToast();
  const [data, setData] = useState<SystemHealthResp | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [incTitle, setIncTitle] = useState('');
  const [incSev, setIncSev] = useState('warning');
  const [incSum, setIncSum] = useState('');

  const load = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    try {
      setData(await apiClient.get<SystemHealthResp>('/admin/system-health', accessToken));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load system health.');
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => { load(); }, [load]);

  const handleLogIncident = async (e: FormEvent) => {
    e.preventDefault();
    if (!accessToken || !incTitle.trim()) return;
    await apiClient.post('/admin/incidents', { title: incTitle, severity: incSev, summary: incSum }, accessToken);
    setIncTitle(''); setIncSum('');
    addToast({ title: 'Incident recorded', type: 'warning' });
    load();
  };

  if (loading) return <LoadingState label="Probing API, DB, workers & provider health..." />;
  if (error) return <ErrorBanner title="System Health Error" message={error} />;

  return (
    <div className="animate-fade-in space-y-6">
      <div className="hero-gradient flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--accent-neon)]"><HeartPulse className="h-4 w-4" />System Health</div>
          <h2 className="text-xl font-bold">API, Database, Workers, Storage &amp; Incidents</h2>
          <p className="text-xs text-[var(--text-secondary)]">Deployment version: <span className="font-mono">{data?.deployment_version}</span></p>
        </div>
        <Button size="sm" variant="secondary" icon={<RefreshCw className="h-3.5 w-3.5" />} onClick={load}>Run Probe</Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card><CardBody className="p-4"><p className="text-xs text-[var(--text-muted)]">FastAPI Runtime</p><div className="mt-2"><Badge variant="success">{data?.api_status}</Badge></div></CardBody></Card>
        <Card><CardBody className="p-4"><p className="flex items-center gap-1 text-xs text-[var(--text-muted)]"><Database className="h-3.5 w-3.5" />Database</p><p className="tabular-nums mt-1 text-lg font-bold">{data?.database.latency_ms} ms</p><p className="text-[11px] text-[var(--text-muted)]">{data?.database.mode}</p></CardBody></Card>
        <Card><CardBody className="p-4"><p className="flex items-center gap-1 text-xs text-[var(--text-muted)]"><Server className="h-3.5 w-3.5" />Workers Active</p><p className="tabular-nums mt-1 text-lg font-bold">{data?.workers.length ?? 0}</p></CardBody></Card>
        <Card><CardBody className="p-4"><p className="text-xs text-[var(--text-muted)]">File Retention</p><p className="tabular-nums mt-1 text-lg font-bold">{data?.storage.retention_minutes} min</p><p className="text-[11px] text-[var(--text-muted)]">{data?.storage.mode}</p></CardBody></Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Log Operational Incident" subtitle="Track outages, webhook delays, or degraded providers" />
          <CardBody>
            <form onSubmit={handleLogIncident} className="space-y-3">
              <Input id="inc-t" label="Incident Title" value={incTitle} onChange={(e) => setIncTitle(e.target.value)} placeholder="Upstream provider latency spike" />
              <Select id="inc-s" label="Severity" value={incSev} onChange={(e) => setIncSev(e.target.value)}>
                <option value="info">Info</option>
                <option value="warning">Warning</option>
                <option value="critical">Critical</option>
              </Select>
              <Textarea id="inc-m" label="Summary" rows={2} value={incSum} onChange={(e) => setIncSum(e.target.value)} />
              <Button type="submit" icon={<Plus className="h-4 w-4" />}>Log Incident</Button>
            </form>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Backup Verification Ledger" subtitle="Recovery readiness metadata" />
          <CardBody className="space-y-2">
            {(data?.backups ?? []).map((b) => (
              <div key={b.id} className="surface-elevated flex items-center justify-between rounded-xl p-3 text-xs">
                <div><p className="font-mono font-semibold">{b.backup_ref}</p><p className="text-[var(--text-muted)]">{b.backup_type}</p></div>
                <Badge variant={b.status === 'verified' ? 'success' : 'warning'}>{b.status}</Badge>
              </div>
            ))}
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader title="Active & Recent Incidents" icon={<AlertTriangle className="h-4 w-4" />} />
        <CardBody className="space-y-2">
          {(data?.incidents ?? []).length === 0 ? <p className="py-6 text-center text-xs text-[var(--text-muted)]">Zero incidents reported — all systems healthy.</p> : (data?.incidents ?? []).map((inc) => (
            <div key={inc.id} className="surface-elevated flex flex-wrap items-center justify-between gap-2 rounded-xl p-3 text-xs">
              <div><p className="font-semibold">{inc.title}</p><p className="text-[var(--text-muted)]">{inc.summary}</p></div>
              <div className="flex items-center gap-2">
                <Badge variant={inc.status === 'resolved' ? 'success' : 'warning'}>{inc.status}</Badge>
                {inc.status !== 'resolved' && (
                  <Button size="sm" variant="secondary" onClick={async () => { if (!accessToken) return; await apiClient.patch(`/admin/incidents/${inc.id}`, { status: 'resolved' }, accessToken); load(); }}>Resolve</Button>
                )}
              </div>
            </div>
          ))}
        </CardBody>
      </Card>
    </div>
  );
}
