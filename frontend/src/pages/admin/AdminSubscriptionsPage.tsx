import { CreditCard, Edit3, Plus, RefreshCw, RotateCcw, Tags } from 'lucide-react';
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
  Modal,
  Select,
  Switch,
  type TableColumn,
} from '../../components/ui';
import { useAppState } from '../../contexts/appStateStore';
import { useToast } from '../../contexts/toastStore';
import { apiClient, ApiClientError } from '../../services/apiClient';

interface AdminPlanRow {
  id: string;
  slug: string;
  name: string;
  description: string;
  price_cents: number;
  currency: string;
  billing_period: string;
  daily_ai_requests_limit: number;
  monthly_ai_requests_limit: number;
  max_memories: number;
  feature_permissions: Record<string, boolean>;
  is_active: boolean;
}

const PLAN_FEATURES = [
  { key: 'ai_chat', label: 'AI Chat' },
  { key: 'personal_memory', label: 'Personal Memory' },
  { key: 'file_analysis', label: 'File Analysis' },
  { key: 'voice_assistant', label: 'Voice Assistant' },
  { key: 'phone_control', label: 'Phone Control' },
  { key: 'automation', label: 'Automation' },
  { key: 'excel_export', label: 'Excel Export' },
] as const;

interface AdminPaymentRow {
  id: string;
  user_id: string;
  plan_id: string;
  external_payment_id: string;
  provider: string;
  amount_cents: number;
  currency: string;
  status: string;
  paid_at: string | null;
  created_at: string;
}

export function AdminSubscriptionsPage() {
  const { accessToken } = useAppState();
  const { addToast } = useToast();

  const [plans, setPlans] = useState<AdminPlanRow[]>([]);
  const [payments, setPayments] = useState<AdminPaymentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [slug, setSlug] = useState('');
  const [name, setName] = useState('');
  const [priceCents, setPriceCents] = useState('2900');
  const [currency, setCurrency] = useState('INR');
  const [billingPeriod, setBillingPeriod] = useState('monthly');
  const [dailyLimit, setDailyLimit] = useState('150');
  const [monthlyLimit, setMonthlyLimit] = useState('3000');
  const [maxMemories, setMaxMemories] = useState('200');
  const [creating, setCreating] = useState(false);
  const [createFeaturePermissions, setCreateFeaturePermissions] = useState<Record<string, boolean>>({
    ai_chat: true,
    personal_memory: true,
    file_analysis: false,
    voice_assistant: false,
    phone_control: false,
    automation: false,
    excel_export: true,
  });
  const [editFeaturePermissions, setEditFeaturePermissions] = useState<Record<string, boolean>>({});

  const [editingPlan, setEditingPlan] = useState<AdminPlanRow | null>(null);
  const [editPriceCents, setEditPriceCents] = useState('0');
  const [editCurrency, setEditCurrency] = useState('INR');
  const [editDailyLimit, setEditDailyLimit] = useState('50');
  const [editMonthlyLimit, setEditMonthlyLimit] = useState('1000');
  const [editMaxMemories, setEditMaxMemories] = useState('50');
  const [editActive, setEditActive] = useState(true);

  const loadData = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const [planList, payList] = await Promise.all([
        apiClient.get<AdminPlanRow[]>('/admin/plans', accessToken),
        apiClient.get<AdminPaymentRow[]>('/admin/payments', accessToken),
      ]);
      setPlans(planList);
      setPayments(payList);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load plans & payments.');
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    if (!accessToken) return;
    let active = true;
    Promise.all([
      apiClient.get<AdminPlanRow[]>('/admin/plans', accessToken),
      apiClient.get<AdminPaymentRow[]>('/admin/payments', accessToken),
    ])
      .then(([planList, payList]) => {
        if (!active) return;
        setPlans(planList);
        setPayments(payList);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load plans & payments.');
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [accessToken]);

  const handleCreatePlan = async (e: FormEvent) => {
    e.preventDefault();
    if (!accessToken || !slug.trim() || !name.trim()) return;
    setCreating(true);
    try {
      await apiClient.post(
        '/admin/plans',
        {
          slug: slug.trim().toLowerCase(),
          name: name.trim(),
          description: `${name.trim()} tier`,
          price_cents: Number(priceCents) || 0,
          currency,
          billing_period: billingPeriod,
          daily_ai_requests_limit: Number(dailyLimit) || 50,
          monthly_ai_requests_limit: Number(monthlyLimit) || 1000,
          max_memories: Number(maxMemories) || 50,
          feature_permissions: createFeaturePermissions,
          is_active: true,
        },
        accessToken,
      );
      setSlug('');
      setName('');
      addToast({ title: 'Subscription plan created', type: 'success' });
      await loadData();
    } catch (err) {
      addToast({
        title: 'Failed to create plan',
        description: err instanceof ApiClientError ? err.message : 'Request failed.',
        type: 'error',
      });
    } finally {
      setCreating(false);
    }
  };

  const handleSaveEdit = async () => {
    if (!accessToken || !editingPlan) return;
    try {
      await apiClient.patch(
        `/admin/plans/${editingPlan.id}`,
        {
          price_cents: Number(editPriceCents) || 0,
          currency: editCurrency,
          feature_permissions: editFeaturePermissions,
          daily_ai_requests_limit: Number(editDailyLimit) || 0,
          monthly_ai_requests_limit: Number(editMonthlyLimit) || 0,
          max_memories: Number(editMaxMemories) || 0,
          is_active: editActive,
        },
        accessToken,
      );
      setEditingPlan(null);
      addToast({ title: 'Plan updated', type: 'success' });
      await loadData();
    } catch (err) {
      addToast({
        title: 'Update failed',
        description: err instanceof ApiClientError ? err.message : 'Could not update plan.',
        type: 'error',
      });
    }
  };

  const handleRefund = async (paymentId: string) => {
    if (!accessToken) return;
    try {
      await apiClient.post(`/admin/payments/${paymentId}/refund`, {}, accessToken);
      addToast({ title: 'Payment refunded & entitlements updated', type: 'warning' });
      await loadData();
    } catch (err) {
      addToast({
        title: 'Refund failed',
        description: err instanceof Error ? err.message : 'Request failed.',
        type: 'error',
      });
    }
  };

  if (loading && plans.length === 0) {
    return <LoadingState label="Loading subscription catalog & payments..." />;
  }

  const planColumns: TableColumn<AdminPlanRow>[] = [
    {
      key: 'name',
      header: 'Plan',
      render: (row) => (
        <div>
          <p className="font-medium text-[var(--text-primary)]">{row.name}</p>
          <p className="font-mono text-xs text-[var(--text-muted)]">{row.slug}</p>
        </div>
      ),
    },
    {
      key: 'price',
      header: 'Price',
      render: (row) => (
        <span className="font-medium">
          {row.currency} {(row.price_cents / 100).toFixed(2)} / {row.billing_period}
        </span>
      ),
    },
    {
      key: 'limits',
      header: 'Quotas',
      render: (row) => (
        <span className="font-mono text-xs text-[var(--text-secondary)]">
          {row.daily_ai_requests_limit}/day • {row.monthly_ai_requests_limit}/mo • {row.max_memories} mem
        </span>
      ),
    },
    {
      key: 'active',
      header: 'Status',
      render: (row) => (
        <Badge variant={row.is_active ? 'success' : 'default'}>{row.is_active ? 'Active' : 'Disabled'}</Badge>
      ),
    },
    {
      key: 'actions',
      header: 'Edit',
      render: (row) => (
        <Button
          variant="outline"
          size="sm"
          icon={<Edit3 className="h-3.5 w-3.5" />}
          onClick={() => {
            setEditingPlan(row);
            setEditPriceCents(String(row.price_cents));
            setEditCurrency(row.currency);
            setEditDailyLimit(String(row.daily_ai_requests_limit));
            setEditMonthlyLimit(String(row.monthly_ai_requests_limit));
            setEditMaxMemories(String(row.max_memories));
            setEditActive(row.is_active);
            setEditFeaturePermissions({
              ...(row.feature_permissions ?? {}),
              ...(row.slug === 'free' ? { ai_chat: true, phone_control: false } : {}),
            });
          }}
        >
          Configure
        </Button>
      ),
    },
  ];

  const paymentColumns: TableColumn<AdminPaymentRow>[] = [
    {
      key: 'ref',
      header: 'Payment Ref',
      render: (row) => <span className="font-mono text-xs">{row.external_payment_id}</span>,
    },
    {
      key: 'amount',
      header: 'Amount',
      render: (row) => (
        <span>
          {row.currency} {(row.amount_cents / 100).toFixed(2)}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => (
        <Badge
          variant={
            row.status === 'paid'
              ? 'success'
              : row.status === 'pending'
                ? 'warning'
                : row.status === 'refunded'
                  ? 'info'
                  : 'danger'
          }
        >
          {row.status}
        </Badge>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (row) =>
        row.status === 'paid' ? (
          <Button
            variant="danger"
            size="sm"
            icon={<RotateCcw className="h-3.5 w-3.5" />}
            onClick={() => void handleRefund(row.id)}
          >
            Refund
          </Button>
        ) : (
          <span className="text-xs text-[var(--text-muted)]">—</span>
        ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[var(--text-primary)]">Subscription Plans & Payments</h2>
          <p className="text-xs text-[var(--text-muted)]">
            Configure Free, Pro, Premium, and custom plans dynamically; inspect & refund transactions.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          icon={<RefreshCw className="h-3.5 w-3.5" />}
          onClick={() => void loadData()}
          loading={loading}
        >
          Refresh
        </Button>
      </div>

      {error && <ErrorBanner title="Failed to load plans & billing" message={error} />}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Card>
          <CardHeader title="Create New Plan" subtitle="Dynamic plan catalog" icon={<Plus className="h-4 w-4" />} />
          <CardBody>
            <form onSubmit={(e) => void handleCreatePlan(e)} className="space-y-3.5">
              <Input label="Plan Slug" placeholder="enterprise" value={slug} onChange={(e) => setSlug(e.target.value)} required />
              <Input label="Display Name" placeholder="Enterprise" value={name} onChange={(e) => setName(e.target.value)} required />
              <Select label="Currency" value={currency} onChange={(e) => setCurrency(e.target.value)}>
                <option value="INR">INR</option>
                <option value="USD">USD</option>
                <option value="EUR">EUR</option>
                <option value="GBP">GBP</option>
              </Select>
              <Input
                label="Price (Minor Units: paise/cents)"
                type="number"
                value={priceCents}
                onChange={(e) => setPriceCents(e.target.value)}
              />
              <Select label="Billing Period" value={billingPeriod} onChange={(e) => setBillingPeriod(e.target.value)}>
                <option value="monthly">Monthly</option>
                <option value="yearly">Yearly</option>
                <option value="lifetime">Lifetime</option>
              </Select>
              <div className="grid grid-cols-3 gap-2">
                <Input label="Daily" type="number" value={dailyLimit} onChange={(e) => setDailyLimit(e.target.value)} />
                <Input label="Monthly" type="number" value={monthlyLimit} onChange={(e) => setMonthlyLimit(e.target.value)} />
                <Input label="Memories" type="number" value={maxMemories} onChange={(e) => setMaxMemories(e.target.value)} />
              </div>
              <div className="space-y-2 rounded-xl border border-[var(--border-subtle)] p-3">
                <p className="text-xs font-semibold text-[var(--text-secondary)]">Feature Permissions</p>
                {PLAN_FEATURES.map((feature) => (
                  <Switch
                    key={feature.key}
                    checked={Boolean(createFeaturePermissions[feature.key])}
                    onChange={(enabled) => setCreateFeaturePermissions((prev) => ({ ...prev, [feature.key]: enabled }))}
                    label={feature.label}
                  />
                ))}
              </div>
              <Button type="submit" className="w-full" loading={creating}>
                Create Plan
              </Button>
            </form>
          </CardBody>
        </Card>

        <Card className="xl:col-span-2">
          <CardHeader
            title="Active Plan Tiers"
            subtitle="Free Plan remains active indefinitely"
            icon={<Tags className="h-4 w-4" />}
          />
          <CardBody className="p-0">
            <DataTable columns={planColumns} data={plans} rowKey={(row) => row.id} />
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader title="Payment Transactions" subtitle="Audited billing records" icon={<CreditCard className="h-4 w-4" />} />
        <CardBody className="p-0">
          <DataTable
            columns={paymentColumns}
            data={payments}
            rowKey={(row) => row.id}
            emptyTitle="No payment transactions yet"
            emptyDescription="Verified checkouts, webhook payments, and refunds appear here."
          />
        </CardBody>
      </Card>

      <Modal
        open={Boolean(editingPlan)}
        onClose={() => setEditingPlan(null)}
        title={`Edit Plan: ${editingPlan?.name ?? ''}`}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setEditingPlan(null)}>
              Cancel
            </Button>
            <Button onClick={() => void handleSaveEdit()}>Save Plan Configuration</Button>
          </div>
        }
      >
        <div className="space-y-4">
          <Select label="Currency" value={editCurrency} onChange={(e) => setEditCurrency(e.target.value)}>
            <option value="INR">INR</option>
            <option value="USD">USD</option>
            <option value="EUR">EUR</option>
            <option value="GBP">GBP</option>
          </Select>
          <Input
            label="Price (Minor Units: paise/cents)"
            type="number"
            value={editPriceCents}
            onChange={(e) => setEditPriceCents(e.target.value)}
          />
          <Input
            label="Daily AI Requests Limit"
            type="number"
            value={editDailyLimit}
            onChange={(e) => setEditDailyLimit(e.target.value)}
          />
          <Input
            label="Monthly AI Requests Limit"
            type="number"
            value={editMonthlyLimit}
            onChange={(e) => setEditMonthlyLimit(e.target.value)}
          />
          <Input
            label="Max Personal Memories"
            type="number"
            value={editMaxMemories}
            onChange={(e) => setEditMaxMemories(e.target.value)}
          />
          <div className="space-y-2 rounded-xl border border-[var(--border-subtle)] p-3">
            <p className="text-xs font-semibold text-[var(--text-secondary)]">Feature Permissions</p>
            {PLAN_FEATURES.map((feature) => (
              <Switch
                key={feature.key}
                checked={Boolean(editFeaturePermissions[feature.key])}
                onChange={(enabled) => setEditFeaturePermissions((prev) => ({ ...prev, [feature.key]: enabled }))}
                label={feature.label}
                disabled={editingPlan?.slug === 'free' && (feature.key === 'ai_chat' || feature.key === 'phone_control')}
                description={
                  editingPlan?.slug === 'free' && feature.key === 'ai_chat'
                    ? 'Required so expired subscriptions retain normal chat.'
                    : editingPlan?.slug === 'free' && feature.key === 'phone_control'
                      ? 'Always disabled on the Free Plan.'
                      : undefined
                }
              />
            ))}
          </div>
          <Switch
            checked={editActive}
            onChange={setEditActive}
            label="Plan Active"
            description="Disabled plans cannot be selected for new checkouts (Free plan stays required)."
            disabled={editingPlan?.slug === 'free'}
          />
        </div>
      </Modal>
    </div>
  );
}
