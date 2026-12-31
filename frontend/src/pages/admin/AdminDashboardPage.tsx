import { Activity, DollarSign, Lock, RefreshCw, Server, ShieldAlert, ShieldCheck, Users } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import heroArt from '../../assets/images/ai_assistant_hero.jpg';
import { GlowProgressBars, PlanDonutChart } from '../../components/admin/NeonCharts';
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
import { apiClient, clearApiCache } from '../../services/apiClient';

interface ProviderHealthRow {
  id: string;
  display_name: string;
  provider_type: string;
  is_enabled: boolean;
  is_global_admin_managed: boolean;
  connection_status: string;
  last_tested_at: string | null;
  last_error_summary: string | null;
}

interface AdminAuditActivityRow {
  id: string;
  admin_user_id: string;
  action: string;
  target_type: string;
  target_id: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

interface AdminDashboardResponse {
  users: {
    total_registered: number;
    active: number;
    suspended: number;
    free: number;
    trial: number;
    paid: number;
    expired_or_downgraded: number;
  };
  revenue: {
    total_revenue_cents: number;
    paid_transactions: number;
    total_transactions: number;
  };
  ai_usage: {
    total_requests: number;
    failed_requests: number;
  };
  provider_health: ProviderHealthRow[];
  recent_activities: AdminAuditActivityRow[];
}

export function AdminDashboardPage() {
  const { accessToken } = useAppState();
  const [data, setData] = useState<AdminDashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.get<AdminDashboardResponse>('/admin/dashboard', accessToken);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load admin overview.');
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    if (!accessToken) return;
    let active = true;
    apiClient
      .get<AdminDashboardResponse>('/admin/dashboard', accessToken)
      .then((res) => {
        if (!active) return;
        setData(res);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load admin overview.');
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [accessToken]);

  if (loading && !data) {
    return <LoadingState label="Loading admin command dashboard..." />;
  }

  const providerCols: TableColumn<ProviderHealthRow>[] = [
    {
      key: 'name',
      header: 'Provider',
      render: (row) => (
        <div>
          <p className="font-medium text-[var(--text-primary)]">{row.display_name}</p>
          <p className="text-xs text-[var(--text-muted)]">
            {row.provider_type} {row.is_global_admin_managed ? '• Global Admin' : '• User Owned'}
          </p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Health',
      render: (row) => (
        <Badge
          variant={
            row.connection_status === 'connected'
              ? 'success'
              : row.connection_status === 'error'
                ? 'danger'
                : 'warning'
          }
        >
          {row.connection_status}
        </Badge>
      ),
    },
    {
      key: 'enabled',
      header: 'Enabled',
      render: (row) => (
        <Badge variant={row.is_enabled ? 'violet' : 'default'}>
          {row.is_enabled ? 'Enabled' : 'Disabled'}
        </Badge>
      ),
    },
    {
      key: 'error',
      header: 'Last Note',
      render: (row) => (
        <span className="text-xs text-[var(--text-muted)]">{row.last_error_summary ?? '—'}</span>
      ),
    },
  ];

  const activityCols: TableColumn<AdminAuditActivityRow>[] = [
    {
      key: 'action',
      header: 'Action',
      render: (row) => <Badge variant="violet">{row.action}</Badge>,
    },
    {
      key: 'target',
      header: 'Target',
      render: (row) => (
        <span className="font-mono text-xs text-[var(--text-secondary)]">
          {row.target_type}
          {row.target_id ? `:${row.target_id}` : ''}
        </span>
      ),
    },
    {
      key: 'time',
      header: 'Timestamp',
      render: (row) => <span className="text-xs">{new Date(row.created_at).toLocaleString()}</span>,
    },
  ];

  return (
    <div className="animate-fade-in space-y-6">
      <div className="relative overflow-hidden rounded-3xl border border-[var(--border-strong)] bg-[#08051B] p-6 text-white shadow-[0_18px_50px_-20px_rgba(124,58,237,0.55)]">
        <img src={heroArt} alt="AI Controller Executive Core" className="absolute inset-0 h-full w-full object-cover opacity-40" />
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-wider text-violet-300">
              <ShieldCheck className="h-4 w-4 text-cyan-300" />
              Admin Command Dashboard
              <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px]">Aggregate Metrics Only</span>
            </div>
            <h2 className="text-2xl font-bold tracking-tight">AI Controller Platform Overview</h2>
            <p className="max-w-xl text-xs text-violet-100/80">
              Real-time sanitized telemetry across users, plans, billing, 14 AI providers &amp; security posture — zero private chats, files, or OTPs exposed.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="success">
              <Lock className="h-3 w-3" />
              Single Super Admin
            </Badge>
            <Button
              variant="secondary"
              size="sm"
              icon={<RefreshCw className="h-3.5 w-3.5" />}
              onClick={() => {
                clearApiCache();
                void loadDashboard();
              }}
              loading={loading}
            >
              Refresh Telemetry
            </Button>
          </div>
        </div>
      </div>

      {error && <ErrorBanner title="Failed to load dashboard telemetry" message={error} />}

      {data && (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Card>
              <CardBody className="space-y-2">
                <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                  <span>Registered Users</span>
                  <Users className="h-4 w-4 text-[var(--accent-neon)]" />
                </div>
                <p className="text-2xl font-bold text-[var(--text-primary)]">{data.users.total_registered}</p>
                <div className="flex flex-wrap gap-1.5 text-[11px]">
                  <Badge variant="success">Active: {data.users.active}</Badge>
                  <Badge variant="danger">Suspended: {data.users.suspended}</Badge>
                </div>
              </CardBody>
            </Card>

            <Card>
              <CardBody className="space-y-2">
                <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                  <span>Subscription Tiers</span>
                  <ShieldAlert className="h-4 w-4 text-[var(--accent-neon)]" />
                </div>
                <p className="text-2xl font-bold text-[var(--text-primary)]">
                  {data.users.paid + data.users.trial} <span className="text-xs font-normal text-[var(--text-muted)]">Paid/Trial</span>
                </p>
                <div className="flex flex-wrap gap-1.5 text-[11px]">
                  <Badge variant="violet">Trial: {data.users.trial}</Badge>
                  <Badge variant="success">Paid: {data.users.paid}</Badge>
                  <Badge variant="default">Free: {data.users.free}</Badge>
                  <Badge variant="warning">Downgraded: {data.users.expired_or_downgraded}</Badge>
                </div>
              </CardBody>
            </Card>

            <Card>
              <CardBody className="space-y-2">
                <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                  <span>Verified Revenue</span>
                  <DollarSign className="h-4 w-4 text-emerald-400" />
                </div>
                <p className="text-2xl font-bold text-[var(--text-primary)]">
                  ${(data.revenue.total_revenue_cents / 100).toFixed(2)}
                </p>
                <p className="text-xs text-[var(--text-muted)]">
                  {data.revenue.paid_transactions} paid / {data.revenue.total_transactions} total records
                </p>
              </CardBody>
            </Card>

            <Card>
              <CardBody className="space-y-2">
                <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                  <span>Platform AI Requests</span>
                  <Activity className="h-4 w-4 text-[var(--accent-neon)]" />
                </div>
                <p className="text-2xl font-bold text-[var(--text-primary)]">{data.ai_usage.total_requests}</p>
                <p className="text-xs text-[var(--text-muted)]">
                  Failed executions: {data.ai_usage.failed_requests}
                </p>
              </CardBody>
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
            <Card>
              <CardHeader
                title="Subscription Tier Distribution"
                subtitle="Live breakdown across Free, Trial, Paid & Downgraded accounts"
                icon={<Users className="h-4 w-4" />}
              />
              <CardBody>
                <PlanDonutChart
                  centerValue={data.users.total_registered}
                  centerLabel="Users"
                  segments={[
                    { label: 'Paid Active', value: data.users.paid, color: '#22c55e' },
                    { label: 'Free Trial', value: data.users.trial, color: '#a855f7' },
                    { label: 'Free Base', value: data.users.free, color: '#38bdf8' },
                    { label: 'Downgraded', value: data.users.expired_or_downgraded, color: '#f59e0b' },
                  ]}
                />
              </CardBody>
            </Card>

            <Card>
              <CardHeader
                title="AI Traffic & Reliability"
                subtitle="Aggregate request health across configured providers"
                icon={<Activity className="h-4 w-4" />}
              />
              <CardBody className="space-y-4">
                <GlowProgressBars
                  items={[
                    {
                      label: 'Successful Requests',
                      value: Math.max(0, data.ai_usage.total_requests - data.ai_usage.failed_requests),
                      color: 'linear-gradient(90deg, #7c3aed 0%, #22c55e 100%)',
                    },
                    {
                      label: 'Failed Executions',
                      value: data.ai_usage.failed_requests,
                      color: 'linear-gradient(90deg, #f59e0b 0%, #ef4444 100%)',
                    },
                    {
                      label: 'Paid Transactions',
                      value: data.revenue.paid_transactions,
                      color: 'linear-gradient(90deg, #38bdf8 0%, #8b5cf6 100%)',
                    },
                  ]}
                />
                <div className="flex flex-wrap gap-2 pt-1 text-xs">
                  <Link to="/admin/providers" className="rounded-lg border border-[var(--border-subtle)] bg-[var(--accent-soft)] px-2.5 py-1 font-medium text-[var(--accent-neon)]">AI Engine →</Link>
                  <Link to="/admin/security" className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 font-medium text-[var(--text-secondary)]">Privacy Checks →</Link>
                  <Link to="/admin/health" className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 font-medium text-[var(--text-secondary)]">System Health →</Link>
                  <Link to="/admin/support" className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 font-medium text-[var(--text-secondary)]">Support Queue →</Link>
                </div>
              </CardBody>
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
            <Card>
              <CardHeader
                title="AI Provider Health"
                subtitle="Configured global and user providers"
                icon={<Server className="h-4 w-4" />}
              />
              <CardBody className="p-0">
                <DataTable
                  columns={providerCols}
                  data={data.provider_health}
                  rowKey={(row) => row.id}
                  emptyTitle="No providers configured"
                  emptyDescription="Add a global AI provider in Admin Providers to serve mobile and web users."
                />
              </CardBody>
            </Card>

            <Card>
              <CardHeader
                title="Recent Admin Audit Events"
                subtitle="Every administrative mutation is logged"
                icon={<Activity className="h-4 w-4" />}
              />
              <CardBody className="p-0">
                <DataTable
                  columns={activityCols}
                  data={data.recent_activities}
                  rowKey={(row) => row.id}
                  emptyTitle="No admin actions recorded yet"
                  emptyDescription="Administrative changes will appear here chronologically."
                />
              </CardBody>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
