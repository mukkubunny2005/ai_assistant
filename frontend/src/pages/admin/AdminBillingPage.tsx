import { CreditCard, FileText, RefreshCw, ShieldCheck } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  DataTable,
  ErrorBanner,
  LoadingState,
  type TableColumn,
} from '../../components/ui';
import { useAppState } from '../../contexts/appStateStore';
import { useToast } from '../../contexts/toastStore';
import { apiClient } from '../../services/apiClient';

interface BillingOrder {
  id: string;
  gateway: string;
  gateway_order_ref: string;
  amount_cents: number;
  currency: string;
  status: string;
  created_at: string;
}

interface InvoiceRow {
  id: string;
  invoice_number: string;
  plan_name: string;
  total_cents: number;
  currency: string;
  status: string;
  issued_at: string;
}

interface RefundRow {
  id: string;
  payment_id: string;
  reason: string;
  status: string;
  admin_note: string | null;
  created_at: string;
}

interface BillingResponse {
  orders: BillingOrder[];
  invoices: InvoiceRow[];
  refund_requests: RefundRow[];
  payments_count: number;
  card_credentials_stored: boolean;
}

export function AdminBillingPage() {
  const { accessToken } = useAppState();
  const { addToast } = useToast();
  const [data, setData] = useState<BillingResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.get<BillingResponse>('/admin/billing/orders', accessToken);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load billing overview.');
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    load();
  }, [load]);

  const handleRefundAction = async (id: string, status: 'approved' | 'rejected') => {
    if (!accessToken) return;
    try {
      await apiClient.patch(
        `/admin/billing/refund-requests/${id}`,
        { status, admin_note: `Reviewed as ${status} via Super Admin Console.` },
        accessToken,
      );
      addToast({ title: `Refund ${status}`, type: 'success' });
      load();
    } catch (err) {
      addToast({ title: err instanceof Error ? err.message : 'Refund update failed', type: 'error' });
    }
  };

  if (loading) return <LoadingState label="Loading payments & billing..." />;
  if (error) return <ErrorBanner title="Billing Error" message={error} />;

  const orderCols: TableColumn<BillingOrder>[] = [
    { key: 'ref', header: 'Gateway Ref', render: (r) => <span className="font-mono text-xs">{r.gateway_order_ref}</span> },
    { key: 'gw', header: 'Gateway', render: (r) => <Badge variant="violet">{r.gateway}</Badge> },
    { key: 'amt', header: 'Amount', render: (r) => `${r.currency} ${(r.amount_cents / 100).toFixed(2)}` },
    { key: 'st', header: 'Status', render: (r) => <Badge variant={r.status === 'paid' ? 'success' : 'warning'}>{r.status}</Badge> },
    { key: 'dt', header: 'Created', render: (r) => new Date(r.created_at).toLocaleString() },
  ];

  const invoiceCols: TableColumn<InvoiceRow>[] = [
    { key: 'num', header: 'Invoice #', render: (r) => <span className="font-mono text-xs">{r.invoice_number}</span> },
    { key: 'plan', header: 'Plan', render: (r) => r.plan_name },
    { key: 'tot', header: 'Total', render: (r) => `${r.currency} ${(r.total_cents / 100).toFixed(2)}` },
    { key: 'st', header: 'Status', render: (r) => <Badge variant="success">{r.status}</Badge> },
    { key: 'dt', header: 'Issued', render: (r) => new Date(r.issued_at).toLocaleDateString() },
  ];

  const refundCols: TableColumn<RefundRow>[] = [
    { key: 'pay', header: 'Payment ID', render: (r) => <span className="font-mono text-xs">{r.payment_id.slice(0, 8)}</span> },
    { key: 'reason', header: 'Reason', render: (r) => r.reason },
    { key: 'st', header: 'Status', render: (r) => <Badge variant={r.status === 'approved' ? 'success' : r.status === 'rejected' ? 'danger' : 'warning'}>{r.status}</Badge> },
    {
      key: 'act',
      header: 'Actions',
      render: (r) =>
        r.status === 'pending' ? (
          <div className="flex gap-2">
            <Button size="sm" onClick={() => handleRefundAction(r.id, 'approved')}>Approve</Button>
            <Button size="sm" variant="secondary" onClick={() => handleRefundAction(r.id, 'rejected')}>Reject</Button>
          </div>
        ) : (
          <span className="text-xs text-[var(--text-muted)]">Resolved</span>
        ),
    },
  ];

  return (
    <div className="animate-fade-in space-y-6">
      <div className="hero-gradient flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--accent-neon)]">
            <CreditCard className="h-4 w-4" />
            Payments &amp; Billing
          </div>
          <h2 className="text-xl font-bold">Gateway Orders, Invoices &amp; Refund Queue</h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Server-calculated pricing and cryptographically signed webhook verification. Raw card credentials are never stored.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="success">
            <ShieldCheck className="mr-1 h-3 w-3" />
            Zero Card Storage
          </Badge>
          <Button size="sm" variant="secondary" icon={<RefreshCw className="h-3.5 w-3.5" />} onClick={load}>
            Refresh
          </Button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-4">
        {[
          { label: 'Total Payments', value: data?.payments_count ?? 0 },
          { label: 'Gateway Orders', value: data?.orders.length ?? 0 },
          { label: 'Invoices Issued', value: data?.invoices.length ?? 0 },
          { label: 'Pending Refunds', value: data?.refund_requests.filter((r) => r.status === 'pending').length ?? 0 },
        ].map((kpi) => (
          <Card key={kpi.label}>
            <CardBody className="p-4">
              <p className="text-xs text-[var(--text-muted)]">{kpi.label}</p>
              <p className="tabular-nums mt-1 text-2xl font-bold text-[var(--text-primary)]">{kpi.value}</p>
            </CardBody>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader title="Gateway Orders" subtitle="Idempotent orders awaiting or verified by signed webhook" />
        <CardBody>
          <DataTable columns={orderCols} data={data?.orders ?? []} rowKey={(r) => r.id} emptyTitle="No gateway orders recorded yet." />
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Invoices & Receipts" subtitle="User-owned billing records (metadata view only)" icon={<FileText className="h-4 w-4" />} />
        <CardBody>
          <DataTable columns={invoiceCols} data={data?.invoices ?? []} rowKey={(r) => r.id} emptyTitle="No invoices issued yet." />
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Refund Requests" subtitle="Audit-logged refund review queue" />
        <CardBody>
          <DataTable columns={refundCols} data={data?.refund_requests ?? []} rowKey={(r) => r.id} emptyTitle="No refund requests submitted." />
        </CardBody>
      </Card>
    </div>
  );
}
