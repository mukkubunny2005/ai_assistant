import { FileClock, RefreshCw, ShieldCheck } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Badge, Button, Card, CardBody, CardHeader, DataTable, ErrorBanner, LoadingState, type TableColumn } from '../../components/ui';
import { useAppState } from '../../contexts/appStateStore';
import { apiClient } from '../../services/apiClient';

interface AuditRow { id: string; action: string; target_type: string; target_id: string | null; details: Record<string, unknown>; created_at: string; }
interface SecEventRow { id: string; event_type: string; severity: string; summary: string; correlation_id: string | null; created_at: string; }
interface ErrLogRow { id: string; correlation_id: string; error_code: string; component: string; sanitized_message: string; created_at: string; }

export function AdminAuditPage() {
  const { accessToken } = useAppState();
  const [audits, setAudits] = useState<AuditRow[]>([]);
  const [events, setEvents] = useState<SecEventRow[]>([]);
  const [errors, setErrors] = useState<ErrLogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.get<{ admin_audits: AuditRow[]; security_events: SecEventRow[]; system_errors: ErrLogRow[] }>('/admin/security-events', accessToken);
      setAudits(res.admin_audits);
      setEvents(res.security_events);
      setErrors(res.system_errors);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load audit logs.');
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => { load(); }, [load]);

  if (loading) return <LoadingState label="Loading sanitized audit trail..." />;
  if (error) return <ErrorBanner title="Audit Logs Error" message={error} />;

  const auditCols: TableColumn<AuditRow>[] = [
    { key: 'a', header: 'Action', render: (r) => <Badge variant="violet">{r.action}</Badge> },
    { key: 't', header: 'Target', render: (r) => `${r.target_type}${r.target_id ? ` (${r.target_id.slice(0, 8)})` : ''}` },
    { key: 'd', header: 'Time', render: (r) => new Date(r.created_at).toLocaleString() },
  ];

  const errCols: TableColumn<ErrLogRow>[] = [
    { key: 'c', header: 'Correlation ID', render: (r) => <span className="font-mono text-xs">{r.correlation_id.slice(0, 12)}</span> },
    { key: 'e', header: 'Code', render: (r) => <Badge variant="danger">{r.error_code}</Badge> },
    { key: 'm', header: 'Sanitized Message', render: (r) => r.sanitized_message },
    { key: 't', header: 'Time', render: (r) => new Date(r.created_at).toLocaleString() },
  ];

  return (
    <div className="animate-fade-in space-y-6">
      <div className="hero-gradient flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--accent-neon)]"><FileClock className="h-4 w-4" />Activity &amp; Audit Logs</div>
          <h2 className="text-xl font-bold">Admin Action Trail &amp; Sanitized System Logs</h2>
          <p className="text-xs text-[var(--text-secondary)]">Correlation-ID indexed logs with automatic secret, OTP, filename, and prompt redaction.</p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="success"><ShieldCheck className="mr-1 h-3 w-3" />Redacted Logs</Badge>
          <Button size="sm" variant="secondary" icon={<RefreshCw className="h-3.5 w-3.5" />} onClick={load}>Refresh</Button>
        </div>
      </div>

      <Card>
        <CardHeader title="Admin Audit Trail" subtitle={`${audits.length} recorded administrative actions`} />
        <CardBody><DataTable columns={auditCols} data={audits} rowKey={(r) => r.id} emptyTitle="No admin audit entries yet." /></CardBody>
      </Card>

      <Card>
        <CardHeader title="Security Events" subtitle={`${events.length} event(s)`} />
        <CardBody className="space-y-2">
          {events.length === 0 ? <p className="py-6 text-center text-xs text-[var(--text-muted)]">No security events flagged.</p> : events.map((e) => (
            <div key={e.id} className="surface-elevated flex items-center justify-between rounded-xl p-3 text-xs">
              <div><span className="font-semibold">{e.event_type}</span> — {e.summary}</div>
              <Badge variant={e.severity === 'critical' ? 'danger' : 'warning'}>{e.severity}</Badge>
            </div>
          ))}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Sanitized System Errors" subtitle="Never includes stack traces, secrets, or private user content" />
        <CardBody><DataTable columns={errCols} data={errors} rowKey={(r) => r.id} emptyTitle="Zero sanitized system errors recorded." /></CardBody>
      </Card>
    </div>
  );
}
