import { Bell, Plus, RefreshCw, Send, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Badge, Button, Card, CardBody, CardHeader, DataTable, ErrorBanner, Input, LoadingState, Select, Textarea, type TableColumn } from '../../components/ui';
import { useAppState } from '../../contexts/appStateStore';
import { useToast } from '../../contexts/toastStore';
import { apiClient } from '../../services/apiClient';

interface TemplateRow { id: string; key: string; category: string; title_template: string; body_template: string; is_active: boolean; }
interface DeliveryRow { id: string; channel: string; status: string; error_category: string | null; delivered_at: string; }

export function AdminNotificationsPage() {
  const { accessToken } = useAppState();
  const { addToast } = useToast();
  const [templates, setTemplates] = useState<TemplateRow[]>([]);
  const [deliveries, setDeliveries] = useState<DeliveryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [tplKey, setTplKey] = useState('');
  const [tplCategory, setTplCategory] = useState('system');
  const [tplTitle, setTplTitle] = useState('');
  const [tplBody, setTplBody] = useState('');

  const [broadcastTitle, setBroadcastTitle] = useState('');
  const [broadcastMsg, setBroadcastMsg] = useState('');
  const [broadcastSev, setBroadcastSev] = useState<'info' | 'warning' | 'error' | 'success'>('info');

  const load = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.get<{ templates: TemplateRow[]; deliveries: DeliveryRow[] }>('/admin/notification-templates', accessToken);
      setTemplates(res.templates);
      setDeliveries(res.deliveries);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load notification templates.');
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => { load(); }, [load]);

  const handleCreateTemplate = async (e: FormEvent) => {
    e.preventDefault();
    if (!accessToken || !tplKey.trim() || !tplTitle.trim() || !tplBody.trim()) return;
    try {
      await apiClient.post('/admin/notification-templates', { key: tplKey, category: tplCategory, title_template: tplTitle, body_template: tplBody }, accessToken);
      setTplKey(''); setTplTitle(''); setTplBody('');
      addToast({ title: 'Template created', type: 'success' });
      load();
    } catch (err) {
      addToast({ title: err instanceof Error ? err.message : 'Template error', type: 'error' });
    }
  };

  const handleBroadcast = async (e: FormEvent) => {
    e.preventDefault();
    if (!accessToken || !broadcastTitle.trim() || !broadcastMsg.trim()) return;
    try {
      await apiClient.post('/admin/notifications/broadcast', { title: broadcastTitle, message: broadcastMsg, severity: broadcastSev }, accessToken);
      setBroadcastTitle(''); setBroadcastMsg('');
      addToast({ title: 'Broadcast sent to users', type: 'success' });
    } catch (err) {
      addToast({ title: err instanceof Error ? err.message : 'Broadcast error', type: 'error' });
    }
  };

  if (loading) return <LoadingState label="Loading notifications console..." />;
  if (error) return <ErrorBanner title="Notifications Error" message={error} />;

  const tplCols: TableColumn<TemplateRow>[] = [
    { key: 'k', header: 'Key', render: (r) => <span className="font-mono text-xs">{r.key}</span> },
    { key: 'c', header: 'Category', render: (r) => <Badge variant="violet">{r.category}</Badge> },
    { key: 't', header: 'Title', render: (r) => r.title_template },
    { key: 'b', header: 'Body', render: (r) => <span className="text-xs text-[var(--text-muted)]">{r.body_template}</span> },
    { key: 'a', header: 'Action', render: (r) => <Button size="sm" variant="secondary" icon={<Trash2 className="h-3.5 w-3.5" />} onClick={async () => { if (!accessToken) return; await apiClient.del(`/admin/notification-templates/${r.id}`, accessToken); load(); }}>Delete</Button> },
  ];

  const delCols: TableColumn<DeliveryRow>[] = [
    { key: 'ch', header: 'Channel', render: (r) => r.channel },
    { key: 'st', header: 'Status', render: (r) => <Badge variant={r.status === 'delivered' ? 'success' : 'warning'}>{r.status}</Badge> },
    { key: 'err', header: 'Error Category', render: (r) => r.error_category ?? '—' },
    { key: 'dt', header: 'Time', render: (r) => new Date(r.delivered_at).toLocaleString() },
  ];

  return (
    <div className="animate-fade-in space-y-6">
      <div className="hero-gradient flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--accent-neon)]"><Bell className="h-4 w-4" />Notifications</div>
          <h2 className="text-xl font-bold">Templates, System Broadcasts &amp; Delivery Status</h2>
          <p className="text-xs text-[var(--text-secondary)]">Manages platform service notices only — never reads private notifications from users&apos; phones.</p>
        </div>
        <Button size="sm" variant="secondary" icon={<RefreshCw className="h-3.5 w-3.5" />} onClick={load}>Refresh</Button>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Send System Broadcast" subtitle="Deliver an in-app notice to all active users" />
          <CardBody>
            <form onSubmit={handleBroadcast} className="space-y-3">
              <Input id="bc-title" label="Notice Title" value={broadcastTitle} onChange={(e) => setBroadcastTitle(e.target.value)} placeholder="Scheduled update window" />
              <Select id="bc-sev" label="Severity" value={broadcastSev} onChange={(e) => setBroadcastSev(e.target.value as 'info' | 'warning' | 'error' | 'success')}>
                <option value="info">Info</option>
                <option value="success">Success</option>
                <option value="warning">Warning</option>
                <option value="error">Alert</option>
              </Select>
              <Textarea id="bc-msg" label="Message" rows={3} value={broadcastMsg} onChange={(e) => setBroadcastMsg(e.target.value)} placeholder="Write concise notice..." />
              <Button type="submit" icon={<Send className="h-4 w-4" />}>Send Broadcast</Button>
            </form>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Create Notification Template" subtitle="Reusable template key for billing/security/system events" />
          <CardBody>
            <form onSubmit={handleCreateTemplate} className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <Input id="tpl-key" label="Template Key" value={tplKey} onChange={(e) => setTplKey(e.target.value)} placeholder="quota_warning" />
                <Select id="tpl-cat" label="Category" value={tplCategory} onChange={(e) => setTplCategory(e.target.value)}>
                  <option value="system">System</option>
                  <option value="billing">Billing</option>
                  <option value="security">Security</option>
                  <option value="product">Product</option>
                </Select>
              </div>
              <Input id="tpl-title" label="Title Template" value={tplTitle} onChange={(e) => setTplTitle(e.target.value)} placeholder="Approaching Daily Limit" />
              <Textarea id="tpl-body" label="Body Template" rows={2} value={tplBody} onChange={(e) => setTplBody(e.target.value)} placeholder="Template body text..." />
              <Button type="submit" variant="secondary" icon={<Plus className="h-4 w-4" />}>Save Template</Button>
            </form>
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader title="Notification Templates" subtitle={`${templates.length} active template(s)`} />
        <CardBody><DataTable columns={tplCols} data={templates} rowKey={(r) => r.id} emptyTitle="No templates created." /></CardBody>
      </Card>

      <Card>
        <CardHeader title="Delivery Status Logs" subtitle="Sanitized delivery events" />
        <CardBody><DataTable columns={delCols} data={deliveries} rowKey={(r) => r.id} emptyTitle="No delivery logs recorded yet." /></CardBody>
      </Card>
    </div>
  );
}
