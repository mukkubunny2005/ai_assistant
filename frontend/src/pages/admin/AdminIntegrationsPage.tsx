import { Plug, Plus, RefreshCw, ShieldCheck, Webhook } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Badge, Button, Card, CardBody, CardHeader, ErrorBanner, Input, LoadingState, Switch } from '../../components/ui';
import { useAppState } from '../../contexts/appStateStore';
import { useToast } from '../../contexts/toastStore';
import { apiClient } from '../../services/apiClient';

interface IntegrationRow { id: string; key: string; category: string; display_name: string; is_enabled: boolean; status: string; masked_secret: string | null; }
interface WebhookRow { id: string; name: string; target_url: string; event_types: string[]; is_active: boolean; masked_secret_last4: string | null; }

export function AdminIntegrationsPage() {
  const { accessToken } = useAppState();
  const { addToast } = useToast();
  const [integrations, setIntegrations] = useState<IntegrationRow[]>([]);
  const [webhooks, setWebhooks] = useState<WebhookRow[]>([]);
  const [secretInputs, setSecretInputs] = useState<Record<string, string>>({});
  const [whName, setWhName] = useState('');
  const [whUrl, setWhUrl] = useState('');
  const [newWhSecret, setNewWhSecret] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.get<{ integrations: IntegrationRow[]; webhooks: WebhookRow[] }>('/admin/integrations', accessToken);
      setIntegrations(res.integrations);
      setWebhooks(res.webhooks);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load integrations.');
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => { load(); }, [load]);

  const handleSaveIntegration = async (row: IntegrationRow, enabled?: boolean) => {
    if (!accessToken) return;
    const secretVal = secretInputs[row.id]?.trim();
    await apiClient.patch(`/admin/integrations/${row.id}`, { is_enabled: enabled ?? row.is_enabled, secret_value: secretVal || undefined }, accessToken);
    setSecretInputs((p) => ({ ...p, [row.id]: '' }));
    addToast({ title: `${row.display_name} updated (secret encrypted)`, type: 'success' });
    load();
  };

  const handleAddWebhook = async (e: FormEvent) => {
    e.preventDefault();
    if (!accessToken || !whName.trim() || !whUrl.trim()) return;
    const res = await apiClient.post<{ signing_secret_once: string }>('/admin/webhooks', { name: whName, target_url: whUrl, event_types: ['payment.verified'] }, accessToken);
    setNewWhSecret(res.signing_secret_once);
    setWhName(''); setWhUrl('');
    addToast({ title: 'Webhook endpoint created', type: 'success' });
    load();
  };

  if (loading) return <LoadingState label="Loading integrations & webhooks..." />;
  if (error) return <ErrorBanner title="Integrations Error" message={error} />;

  return (
    <div className="animate-fade-in space-y-6">
      <div className="hero-gradient flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--accent-neon)]"><Plug className="h-4 w-4" />Integrations</div>
          <h2 className="text-xl font-bold">Payment, Email, Push, Storage &amp; Webhook Connectors</h2>
          <p className="text-xs text-[var(--text-secondary)]">All integration secrets are AES-256-GCM encrypted at rest and displayed masked after save.</p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="success"><ShieldCheck className="mr-1 h-3 w-3" />Encrypted Secrets</Badge>
          <Button size="sm" variant="secondary" icon={<RefreshCw className="h-3.5 w-3.5" />} onClick={load}>Refresh</Button>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {integrations.map((row) => (
          <Card key={row.id}>
            <CardBody className="space-y-3 p-5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="font-semibold">{row.display_name}</p>
                  <p className="text-xs text-[var(--text-muted)]">{row.category} · {row.masked_secret ? `Secret: ${row.masked_secret}` : 'No secret saved'}</p>
                </div>
                <Badge variant={row.status === 'configured' ? 'success' : 'warning'}>{row.status}</Badge>
              </div>
              <Switch checked={row.is_enabled} onChange={(v) => handleSaveIntegration(row, v)} label={row.is_enabled ? 'Enabled' : 'Disabled'} />
              <div className="flex items-end gap-2">
                <div className="flex-1">
                  <Input
                    id={`int-sec-${row.id}`}
                    type="password"
                    label="Update Encrypted Secret"
                    value={secretInputs[row.id] ?? ''}
                    onChange={(e) => setSecretInputs((p) => ({ ...p, [row.id]: e.target.value }))}
                    placeholder="Paste new secret key"
                  />
                </div>
                <Button size="sm" onClick={() => handleSaveIntegration(row)}>Save</Button>
              </div>
            </CardBody>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader title="Signed Webhooks" subtitle="HMAC signing secrets are revealed once upon creation" icon={<Webhook className="h-4 w-4" />} />
        <CardBody className="space-y-4">
          {newWhSecret && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs">
              <p className="font-semibold text-amber-300">Copy signing secret now (never shown again):</p>
              <p className="mt-1 font-mono break-all">{newWhSecret}</p>
            </div>
          )}
          <form onSubmit={handleAddWebhook} className="grid gap-3 sm:grid-cols-3">
            <Input id="wh-name" label="Name" value={whName} onChange={(e) => setWhName(e.target.value)} placeholder="Billing Receiver" />
            <Input id="wh-url" label="Target URL" value={whUrl} onChange={(e) => setWhUrl(e.target.value)} placeholder="https://..." />
            <div className="flex items-end"><Button type="submit" icon={<Plus className="h-4 w-4" />}>Add Webhook</Button></div>
          </form>
          <div className="space-y-2">
            {webhooks.map((w) => (
              <div key={w.id} className="surface-elevated flex items-center justify-between rounded-xl p-3 text-xs">
                <div><p className="font-semibold">{w.name}</p><p className="font-mono text-[var(--text-muted)]">{w.target_url} · secret ••••{w.masked_secret_last4}</p></div>
                <Badge variant={w.is_active ? 'success' : 'default'}>{w.is_active ? 'Active' : 'Paused'}</Badge>
              </div>
            ))}
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
