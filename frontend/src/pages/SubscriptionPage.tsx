import { CheckCircle2, Clock, CreditCard, Crown, RefreshCw, ShieldCheck, Sparkles, Zap } from 'lucide-react';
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
} from '../components/ui';
import { useAppState } from '../contexts/appStateStore';
import { useToast } from '../contexts/toastStore';
import { apiClient, ApiClientError } from '../services/apiClient';

interface PlanRecord {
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
}

interface SubscriptionHistoryRow {
  id: string;
  plan_id: string;
  status: string;
  started_at: string;
  expires_at: string | null;
  auto_downgraded_at: string | null;
}

interface PaymentHistoryRow {
  id: string;
  plan_id: string;
  external_payment_id: string;
  provider: string;
  amount_cents: number;
  currency: string;
  status: string;
  paid_at: string | null;
  created_at: string;
}

interface SubscriptionDetailsResponse {
  plan: {
    id: string;
    slug: string;
    name: string;
    price_cents: number;
    billing_period: string;
  };
  subscription_status: string;
  is_trial: boolean;
  is_downgraded_to_free: boolean;
  expires_at: string | null;
  trial_seconds_remaining: number | null;
  limits: {
    daily_ai_requests_limit: number;
    monthly_ai_requests_limit: number;
    max_memories: number;
  };
  usage: {
    daily_ai_used: number;
    monthly_ai_used: number;
  };
  effective_features: Record<string, boolean>;
  available_plans: PlanRecord[];
  subscription_history: SubscriptionHistoryRow[];
  payment_history: PaymentHistoryRow[];
}

function formatPrice(cents: number, currency = 'USD', period = 'monthly') {
  if (cents <= 0) return 'Free';
  const amount = (cents / 100).toFixed(2);
  return `${currency} $${amount} / ${period}`;
}

function formatCountdown(seconds: number | null): string {
  if (seconds === null || seconds <= 0) return 'Expired';
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  if (days > 0) return `${days}d ${hours}h remaining`;
  const mins = Math.floor((seconds % 3600) / 60);
  return `${hours}h ${mins}m remaining`;
}

export function SubscriptionPage() {
  const { accessToken, refreshBackendState } = useAppState();
  const { addToast } = useToast();
  const [data, setData] = useState<SubscriptionDetailsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [checkingOutSlug, setCheckingOutSlug] = useState<string | null>(null);

  const loadSubscription = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.get<SubscriptionDetailsResponse>('/me/subscription', accessToken);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load subscription details.');
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    if (!accessToken) return;
    let active = true;
    apiClient
      .get<SubscriptionDetailsResponse>('/me/subscription', accessToken)
      .then((res) => {
        if (!active) return;
        setData(res);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load subscription details.');
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [accessToken]);

  const handleCheckout = async (planSlug: string) => {
    if (!accessToken) return;
    setCheckingOutSlug(planSlug);
    try {
      const externalId = `chk_${planSlug}_${Date.now()}`;
      const res = await apiClient.post<{
        payment_id: string;
        external_payment_id: string;
        status: string;
        note?: string;
      }>(
        '/payments/checkout',
        {
          plan_slug: planSlug,
          external_payment_id: externalId,
          provider: 'manual',
        },
        accessToken,
      );
      addToast({
        title: `Checkout intent created (${res.status})`,
        description:
          res.note ??
          `Reference ${res.external_payment_id} recorded. Plan activates upon payment webhook or Admin confirmation.`,
        type: 'info',
      });
      await loadSubscription();
      await refreshBackendState();
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Checkout request failed.';
      addToast({ title: 'Checkout failed', description: msg, type: 'error' });
    } finally {
      setCheckingOutSlug(null);
    }
  };

  if (loading && !data) {
    return <LoadingState label="Loading subscription & entitlements..." />;
  }

  const dailyPct = data
    ? Math.min(100, Math.round((data.usage.daily_ai_used / Math.max(1, data.limits.daily_ai_requests_limit)) * 100))
    : 0;
  const monthlyPct = data
    ? Math.min(
        100,
        Math.round((data.usage.monthly_ai_used / Math.max(1, data.limits.monthly_ai_requests_limit)) * 100),
      )
    : 0;

  const historyColumns: TableColumn<SubscriptionHistoryRow>[] = [
    {
      key: 'status',
      header: 'Status',
      render: (row) => (
        <Badge variant={row.status === 'active' ? 'success' : row.status === 'trial' ? 'violet' : 'warning'}>
          {row.status}
        </Badge>
      ),
    },
    {
      key: 'plan',
      header: 'Plan ID',
      render: (row) => <span className="font-mono text-xs text-[var(--text-secondary)]">{row.plan_id}</span>,
    },
    {
      key: 'started',
      header: 'Started',
      render: (row) => <span className="text-xs">{new Date(row.started_at).toLocaleString()}</span>,
    },
    {
      key: 'expires',
      header: 'Expires',
      render: (row) => (
        <span className="text-xs text-[var(--text-muted)]">
          {row.expires_at ? new Date(row.expires_at).toLocaleString() : 'Indefinite'}
        </span>
      ),
    },
  ];

  const paymentColumns: TableColumn<PaymentHistoryRow>[] = [
    {
      key: 'external_id',
      header: 'Reference',
      render: (row) => <span className="font-mono text-xs">{row.external_payment_id}</span>,
    },
    {
      key: 'provider',
      header: 'Provider',
      render: (row) => <Badge variant="default">{row.provider}</Badge>,
    },
    {
      key: 'amount',
      header: 'Amount',
      render: (row) => (
        <span className="font-medium">
          {row.currency} ${(row.amount_cents / 100).toFixed(2)}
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
      key: 'created_at',
      header: 'Date',
      render: (row) => <span className="text-xs">{new Date(row.created_at).toLocaleString()}</span>,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[var(--text-primary)]">Subscription & Entitlements</h2>
          <p className="text-xs text-[var(--text-muted)]">
            Backend-enforced plan permissions, trial countdown, usage quotas, and billing history.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          icon={<RefreshCw className="h-3.5 w-3.5" />}
          onClick={() => void loadSubscription()}
          loading={loading}
        >
          Refresh Status
        </Button>
      </div>

      {error && <ErrorBanner title="Subscription check failed" message={error} />}

      {data?.is_downgraded_to_free && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs text-[var(--text-secondary)]">
          <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
          <div>
            <p className="font-semibold text-amber-300">Subscription Expired — Free Plan Active</p>
            <p className="mt-0.5">
              Your previous trial or paid plan expired and was automatically transitioned to the Free Plan. All of your
              conversations, tasks, and memories remain preserved. Upgrade anytime below to unlock Pro or Premium
              limits.
            </p>
          </div>
        </div>
      )}

      {data && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader
              title={`Current Plan: ${data.plan.name}`}
              subtitle={
                data.is_trial
                  ? `Free Trial Active • ${formatCountdown(data.trial_seconds_remaining)}`
                  : `Status: ${data.subscription_status}`
              }
              icon={<Crown className="h-4 w-4" />}
              action={
                <Badge variant={data.is_trial ? 'violet' : data.plan.slug === 'free' ? 'default' : 'success'}>
                  {data.is_trial ? 'Trial' : data.plan.name}
                </Badge>
              }
            />
            <CardBody className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 p-3.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[var(--text-muted)]">Daily AI Requests</span>
                    <span className="font-mono font-medium text-[var(--text-primary)]">
                      {data.usage.daily_ai_used} / {data.limits.daily_ai_requests_limit}
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-violet-600 to-fuchsia-500 transition-all"
                      style={{ width: `${dailyPct}%` }}
                    />
                  </div>
                </div>

                <div className="space-y-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 p-3.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[var(--text-muted)]">Monthly AI Requests</span>
                    <span className="font-mono font-medium text-[var(--text-primary)]">
                      {data.usage.monthly_ai_used} / {data.limits.monthly_ai_requests_limit}
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-500 transition-all"
                      style={{ width: `${monthlyPct}%` }}
                    />
                  </div>
                </div>
              </div>

              <div>
                <p className="mb-2 text-xs font-medium text-[var(--text-secondary)]">Enabled Plan Capabilities</p>
                <div className="flex flex-wrap gap-2">
                  {Object.entries(data.effective_features).map(([feature, allowed]) => (
                    <Badge key={feature} variant={allowed ? 'success' : 'default'}>
                      {allowed ? <CheckCircle2 className="h-3 w-3" /> : null}
                      {feature.replaceAll('_', ' ')}: {allowed ? 'Included' : 'Locked'}
                    </Badge>
                  ))}
                  <Badge variant="info">Max Memories: {data.limits.max_memories}</Badge>
                </div>
              </div>
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Security & Lifecycle"
              subtitle="Server-verified UTC rules"
              icon={<ShieldCheck className="h-4 w-4" />}
            />
            <CardBody className="space-y-3 text-xs text-[var(--text-secondary)]">
              <div className="flex items-center justify-between">
                <span className="text-[var(--text-muted)]">Price</span>
                <span className="font-medium text-[var(--text-primary)]">
                  {formatPrice(data.plan.price_cents, 'USD', data.plan.billing_period)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[var(--text-muted)]">Expiry Timestamp (UTC)</span>
                <span className="font-mono text-[var(--text-primary)]">
                  {data.expires_at ? new Date(data.expires_at).toLocaleDateString() : 'Never (Free)'}
                </span>
              </div>
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/45 p-3 leading-relaxed">
                Free Plan remains permanently available. Paid plans unlock strictly upon server-verified payment webhook
                or Admin assignment.
              </div>
            </CardBody>
          </Card>
        </div>
      )}

      {data && (
        <div className="space-y-3">
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">Available Plans</h3>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {data.available_plans.map((plan) => {
              const isCurrent = data.plan.slug === plan.slug && !data.is_trial;
              return (
                <Card key={plan.id} className={isCurrent ? 'border-[var(--border-strong)]' : ''}>
                  <CardHeader
                    title={plan.name}
                    subtitle={plan.description || `${plan.billing_period} tier`}
                    icon={<Sparkles className="h-4 w-4" />}
                    action={isCurrent ? <Badge variant="violet">Active</Badge> : undefined}
                  />
                  <CardBody className="space-y-4">
                    <div className="text-2xl font-bold text-[var(--text-primary)]">
                      {formatPrice(plan.price_cents, plan.currency, plan.billing_period)}
                    </div>
                    <ul className="space-y-1.5 text-xs text-[var(--text-secondary)]">
                      <li>Daily limit: {plan.daily_ai_requests_limit} AI requests</li>
                      <li>Monthly limit: {plan.monthly_ai_requests_limit} AI requests</li>
                      <li>Personal memory slots: {plan.max_memories}</li>
                    </ul>
                    {plan.slug === 'free' ? (
                      <Button variant="secondary" size="sm" className="w-full" disabled>
                        Always Included
                      </Button>
                    ) : (
                      <Button
                        variant={isCurrent ? 'outline' : 'primary'}
                        size="sm"
                        className="w-full"
                        icon={<Zap className="h-3.5 w-3.5" />}
                        loading={checkingOutSlug === plan.slug}
                        onClick={() => void handleCheckout(plan.slug)}
                      >
                        {isCurrent ? 'Create Renewal Intent' : `Request ${plan.name} Checkout`}
                      </Button>
                    )}
                  </CardBody>
                </Card>
              );
            })}
          </div>
        </div>
      )}

      {data && (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
          <Card>
            <CardHeader
              title="Subscription History"
              subtitle="Recorded trials, active terms, and automatic transitions"
              icon={<Clock className="h-4 w-4" />}
            />
            <CardBody className="p-0">
              <DataTable
                columns={historyColumns}
                data={data.subscription_history}
                rowKey={(row) => row.id}
                emptyTitle="No subscription transitions recorded"
                emptyDescription="Plan transitions and trials will appear here."
              />
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Payment History"
              subtitle="Checkout intents, verified webhooks, and refunds"
              icon={<CreditCard className="h-4 w-4" />}
            />
            <CardBody className="p-0">
              <DataTable
                columns={paymentColumns}
                data={data.payment_history}
                rowKey={(row) => row.id}
                emptyTitle="No payment transactions yet"
                emptyDescription="Submitted checkout intents and paid invoices will appear here."
              />
            </CardBody>
          </Card>
        </div>
      )}
    </div>
  );
}
