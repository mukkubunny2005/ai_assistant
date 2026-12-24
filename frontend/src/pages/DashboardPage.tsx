import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  BarChart3,
  Bell,
  Bot,
  CheckCircle2,
  CheckSquare,
  Cpu,
  CreditCard,
  Crown,
  Database,
  DollarSign,
  Download,
  FlaskConical,
  KeyRound,
  MessageSquare,
  Power,
  RefreshCw,
  Server,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Smartphone,
  Tags,
  TrendingUp,
  UserPlus,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { BreakdownChart, MiniBarChart } from '../components/dashboard/AnalyticsCharts';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  ErrorBanner,
  Input,
  Modal,
  Select,
  Switch,
  Textarea,
} from '../components/ui';
import { useAppState } from '../contexts/appStateStore';
import { useToast } from '../contexts/toastStore';
import { API_BASE_URL, apiClient } from '../services/apiClient';

type DateRangeKey = 'today' | '7d' | '30d' | '90d' | '12m';

interface CommandCenterResponse {
  range: string;
  generated_at: string;
  system_health: {
    frontend_status: string;
    backend_status: string;
    database_ready: boolean;
    database_mode: string;
    supabase_configured: boolean;
    auth_service_configured: boolean;
    db_latency_ms: number | null;
    server_uptime_seconds: number;
    api_error_rate_pct: number;
  };
  user_stats: {
    total_registered: number;
    active: number;
    inactive_or_suspended: number;
    new_today: number;
    new_in_range: number;
    growth_pct: number | null;
  };
  subscription_stats: {
    free: number;
    trial: number;
    paid: number;
    expired: number;
    cancelled: number;
    renewals: number;
    conversion_rate_pct: number | null;
    plan_distribution: Array<{ plan: string; users: number }>;
    expiring_soon: Array<{
      user_email: string;
      plan_name: string;
      status: string;
      expires_at: string;
    }>;
  };
  ai_stats: {
    ai_enabled: boolean;
    current_provider: string | null;
    current_model: string | null;
    default_model: string | null;
    total_requests: number;
    requests_today: number;
    requests_in_range: number;
    successful_requests: number;
    failed_requests: number;
    error_rate_pct: number;
    avg_latency_ms: number | null;
    last_successful_at: string | null;
    provider_breakdown: Array<{ label: string; requests: number; errors: number }>;
  };
  device_stats: {
    total_devices: number;
    online_devices: number;
    offline_devices: number;
    authorized_installations: number;
    min_supported_version: string;
    last_sync_at: string | null;
  };
  task_and_chat_stats: {
    total_conversations: number;
    active_conversations: number;
    total_tasks: number;
    pending_tasks: number;
    completed_tasks: number;
    cancelled_tasks: number;
  };
  revenue_stats: {
    total_revenue_cents: number;
    revenue_today_cents: number;
    revenue_month_cents: number;
    revenue_year_cents: number;
    successful_transactions: number;
    failed_transactions: number;
    pending_transactions: number;
    refunded_transactions: number;
    recent_payments: Array<{
      id: string;
      plan_name: string;
      external_payment_id: string;
      provider: string;
      amount_cents: number;
      currency: string;
      status: string;
      created_at: string | null;
    }>;
  };
  charts: {
    labels: string[];
    user_growth: number[];
    ai_requests: number[];
    revenue_cents: number[];
  };
  providers_monitoring: Array<{
    id: string;
    display_name: string;
    provider_type: string;
    connection_status: string;
    is_enabled: boolean;
    is_default: boolean;
    is_global_admin_managed: boolean;
    configured_models_count: number;
    has_api_key: boolean;
    request_count: number;
    error_count: number;
    last_tested_at: string | null;
    last_error_summary: string | null;
  }>;
  models_monitoring: {
    total_models: number;
    enabled_models: number;
    disabled_models: number;
    default_model: string | null;
    items: Array<{
      id: string;
      display_name: string;
      model_identifier: string;
      provider_id: string;
      is_enabled: boolean;
      is_default: boolean;
      allowed_plan_slugs: string[];
      usage_count: number;
      avg_latency_ms: number | null;
      error_count: number;
    }>;
  };
  security_alerts: {
    failed_logins: number;
    provider_disconnections: number;
    api_errors: number;
    database_errors: number;
    subscription_expiry_alerts: number;
    recent_events: Array<{
      id: string;
      action: string;
      resource_type: string;
      status: string;
      ip_address: string | null;
      created_at: string | null;
    }>;
  };
  activity_timeline: Array<{
    id: string;
    category: string;
    title: string;
    description: string;
    status: string;
    timestamp: string;
  }>;
  app_controls: {
    maintenance_mode: boolean;
    maintenance_message: string;
    emergency_ai_stop: boolean;
    min_supported_app_version: string;
    trial_duration_days: number;
    announcement_active: boolean;
    announcement_title: string;
    announcement_body: string;
    enabled_features: Record<string, boolean>;
    provider_availability: Record<string, boolean>;
  };
}

interface DashboardSummaryResponse {
  ai_enabled: boolean;
  default_provider_id: string | null;
  default_model_id: string | null;
  providers_total: number;
  providers_enabled: number;
  models_total: number;
  models_enabled: number;
  conversations_count: number;
  messages_count: number;
  pending_tasks: number;
  completed_tasks: number;
  finished_tasks: number;
  api_usage: {
    daily_requests: number;
    daily_limit: number;
    monthly_requests: number;
    monthly_limit: number;
    total_requests: number;
  };
  provider_statuses: Array<{
    id: string;
    display_name: string;
    provider_type: string;
    is_enabled: boolean;
    is_default: boolean;
    is_fallback: boolean;
    connection_status: string;
    models_count: number;
    enabled_models_count: number;
    model_names: string[];
    last_tested_at: string | null;
    last_error_summary: string | null;
  }>;
  recent_tests: Array<{
    id: string;
    provider_id: string | null;
    provider_name?: string;
    model_identifier: string | null;
    test_type: string;
    status: string;
    latency_ms: number | null;
    error_summary: string | null;
    created_at: string;
  }>;
  recent_activity: Array<{
    id: string;
    category: string;
    title: string;
    description: string;
    status: string;
    timestamp: string;
  }>;
}

function formatMoney(cents: number) {
  return `$${(cents / 100).toFixed(2)}`;
}

function formatUptime(seconds: number) {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  if (hrs > 0) return `${hrs}h ${mins}m`;
  return `${mins}m ${Math.floor(seconds % 60)}s`;
}

function StatKpiCard({
  label,
  value,
  description,
  icon,
  badge,
}: {
  label: string;
  value: string | number;
  description: string;
  icon: ReactNode;
  badge?: ReactNode;
}) {
  return (
    <Card className="h-full">
      <CardBody className="flex h-full flex-col justify-between space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-[var(--text-muted)]">{label}</span>
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-neon)]">
            {icon}
          </span>
        </div>
        <div className="flex items-baseline justify-between gap-2">
          <span className="tabular-nums text-2xl font-bold text-[var(--text-primary)]">{value}</span>
          {badge}
        </div>
        <p className="text-[11px] text-[var(--text-muted)]">{description}</p>
      </CardBody>
    </Card>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-6" aria-label="Loading dashboard">
      <div className="h-28 w-full animate-pulse rounded-2xl bg-[var(--bg-surface)]" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 8 }).map((_, idx) => (
          <div key={idx} className="h-28 animate-pulse rounded-2xl bg-[var(--bg-surface)]" />
        ))}
      </div>
    </div>
  );
}

export function DashboardPage() {
  const {
    aiConfig,
    providers,
    models,
    conversations,
    tasks,
    testLogs,
    auditLogs,
    devices,
    entitlements,
    backendHealth,
    isLiveMode,
    isLoadingData,
    backendError,
    accessToken,
    refreshBackendState,
  } = useAppState();
  const { addToast } = useToast();

  const isAdmin = entitlements?.user.role === 'admin';

  const [dateRange, setDateRange] = useState<DateRangeKey>('30d');
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [showAnalytics, setShowAnalytics] = useState(true);
  const [showRevenueMobile, setShowRevenueMobile] = useState(true);
  const [customizeOpen, setCustomizeOpen] = useState(false);

  const [summary, setSummary] = useState<DashboardSummaryResponse | null>(null);
  const [adminCmd, setAdminCmd] = useState<CommandCenterResponse | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);

  const [confirmAiState, setConfirmAiState] = useState<boolean | null>(null);
  const [confirmEmergencyStop, setConfirmEmergencyStop] = useState<boolean | null>(null);
  const [broadcastOpen, setBroadcastOpen] = useState(false);
  const [broadcastTitle, setBroadcastTitle] = useState('');
  const [broadcastMsg, setBroadcastMsg] = useState('');
  const [broadcastSeverity, setBroadcastSeverity] = useState<'info' | 'warning' | 'success' | 'error'>('info');
  const [mutating, setMutating] = useState(false);

  const fetchDashboardData = useCallback(
    async (rangeVal: DateRangeKey) => {
      if (!accessToken || !backendHealth.online) return;
      setSyncing(true);
      setSyncError(null);
      try {
        const summaryPromise = apiClient.get<DashboardSummaryResponse>(
          '/dashboard/summary',
          accessToken,
        );
        const adminPromise = isAdmin
          ? apiClient.get<CommandCenterResponse>(
              `/admin/command-center?range=${rangeVal}`,
              accessToken,
            )
          : Promise.resolve(null);

        const [sumRes, admRes] = await Promise.all([summaryPromise, adminPromise]);
        setSummary(sumRes);
        if (admRes) setAdminCmd(admRes);
        setLastSyncAt(new Date().toISOString());
      } catch (err) {
        setSyncError(
          err instanceof Error ? err.message : 'Unable to synchronize dashboard telemetry.',
        );
      } finally {
        setSyncing(false);
      }
    },
    [accessToken, backendHealth.online, isAdmin],
  );

  useEffect(() => {
    if (!accessToken || !backendHealth.online || isLoadingData) return;
    let active = true;
    Promise.all([
      apiClient.get<DashboardSummaryResponse>('/dashboard/summary', accessToken),
      isAdmin
        ? apiClient.get<CommandCenterResponse>(
            `/admin/command-center?range=${dateRange}`,
            accessToken,
          )
        : Promise.resolve(null),
    ])
      .then(([sumRes, admRes]) => {
        if (!active) return;
        setSummary(sumRes);
        if (admRes) setAdminCmd(admRes);
        setSyncError(null);
        setLastSyncAt(new Date().toISOString());
      })
      .catch((err) => {
        if (!active) return;
        setSyncError(
          err instanceof Error ? err.message : 'Unable to synchronize dashboard telemetry.',
        );
      });
    return () => {
      active = false;
    };
  }, [accessToken, backendHealth.online, isAdmin, dateRange, isLoadingData]);

  useEffect(() => {
    if (!autoRefresh || !accessToken || !backendHealth.online) return;
    const timer = window.setInterval(() => {
      void fetchDashboardData(dateRange);
    }, 30000);
    return () => window.clearInterval(timer);
  }, [autoRefresh, accessToken, backendHealth.online, dateRange, fetchDashboardData]);

  const handleRefreshAll = async () => {
    await Promise.all([refreshBackendState(), fetchDashboardData(dateRange)]);
  };

  const executeAiToggle = async (next: boolean) => {
    if (!accessToken) return;
    setMutating(true);
    try {
      await apiClient.patch('/settings', { ai_enabled: next }, accessToken);
      await handleRefreshAll();
      addToast({
        title: `AI Engine ${next ? 'Enabled' : 'Paused'}`,
        type: next ? 'success' : 'warning',
      });
    } catch (err) {
      addToast({
        title: 'Failed to update AI Engine',
        description: err instanceof Error ? err.message : 'Backend error',
        type: 'error',
      });
    } finally {
      setMutating(false);
      setConfirmAiState(null);
    }
  };

  const toggleEmergencyStop = async (nextStop: boolean) => {
    if (!accessToken) return;
    setMutating(true);
    try {
      await apiClient.patch('/admin/app-controls', { emergency_ai_stop: nextStop }, accessToken);
      await handleRefreshAll();
      addToast({
        title: nextStop ? 'Emergency AI Stop Activated' : 'Emergency AI Stop Cleared',
        type: nextStop ? 'error' : 'success',
      });
    } catch (err) {
      addToast({
        title: 'Emergency control failed',
        description: err instanceof Error ? err.message : 'Admin permission required.',
        type: 'error',
      });
    } finally {
      setMutating(false);
      setConfirmEmergencyStop(null);
    }
  };

  const toggleMaintenance = async (nextMaint: boolean) => {
    if (!accessToken) return;
    try {
      await apiClient.patch('/admin/app-controls', { maintenance_mode: nextMaint }, accessToken);
      await handleRefreshAll();
      addToast({
        title: nextMaint ? 'Maintenance Mode Enabled' : 'Maintenance Mode Disabled',
        type: 'warning',
      });
    } catch (err) {
      addToast({
        title: 'Update failed',
        description: err instanceof Error ? err.message : 'Failed to update maintenance mode.',
        type: 'error',
      });
    }
  };

  const toggleProviderEnabled = async (providerId: string, nextEnabled: boolean) => {
    if (!accessToken) return;
    try {
      if (isAdmin) {
        await apiClient.patch(`/admin/providers/${providerId}`, { is_enabled: nextEnabled }, accessToken);
      } else {
        await apiClient.patch(`/providers/${providerId}`, { is_enabled: nextEnabled }, accessToken);
      }
      await handleRefreshAll();
      addToast({ title: `Provider ${nextEnabled ? 'enabled' : 'disabled'}`, type: 'success' });
    } catch (err) {
      addToast({
        title: 'Provider toggle failed',
        description: err instanceof Error ? err.message : 'Request failed.',
        type: 'error',
      });
    }
  };

  const testProviderNow = async (providerId: string) => {
    if (!accessToken) return;
    try {
      const res = await apiClient.post<{ status: string; summary: string }>(
        `/providers/${providerId}/test`,
        {},
        accessToken,
      );
      addToast({
        title: `Provider check: ${res.status}`,
        description: res.summary,
        type: res.status === 'success' ? 'success' : 'error',
      });
      await handleRefreshAll();
    } catch (err) {
      addToast({
        title: 'Connection test failed',
        description: err instanceof Error ? err.message : 'Provider test failed.',
        type: 'error',
      });
    }
  };

  const handleBroadcastNotification = async () => {
    if (!accessToken || !broadcastTitle.trim() || !broadcastMsg.trim()) return;
    setMutating(true);
    try {
      const res = await apiClient.post<{ sent_count: number }>(
        '/admin/notifications/broadcast',
        { title: broadcastTitle.trim(), message: broadcastMsg.trim(), severity: broadcastSeverity },
        accessToken,
      );
      addToast({
        title: `Notification sent to ${res.sent_count} active account(s)`,
        type: 'success',
      });
      setBroadcastOpen(false);
      setBroadcastTitle('');
      setBroadcastMsg('');
      await handleRefreshAll();
    } catch (err) {
      addToast({
        title: 'Broadcast failed',
        description: err instanceof Error ? err.message : 'Could not send notification.',
        type: 'error',
      });
    } finally {
      setMutating(false);
    }
  };

  const handleExportReport = async () => {
    if (!accessToken) return;
    try {
      const res = await fetch(`${API_BASE_URL}/excel/export/reports`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => null);
        throw new Error(errBody?.error?.message ?? `Export failed (HTTP ${res.status})`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'ai_controller_reports.xlsx';
      a.click();
      URL.revokeObjectURL(url);
      addToast({ title: 'Excel report downloaded', type: 'success' });
    } catch (err) {
      addToast({
        title: 'Excel export unavailable',
        description: err instanceof Error ? err.message : 'Export failed.',
        type: 'error',
      });
    }
  };

  if (isLoadingData && !summary && !adminCmd) {
    return <DashboardSkeleton />;
  }

  const combinedError = backendError || syncError;
  const aiEnabled = adminCmd?.ai_stats.ai_enabled ?? summary?.ai_enabled ?? aiConfig.aiEnabled;
  const activeProvider = providers.find(
    (p) => p.id === (summary?.default_provider_id ?? aiConfig.defaultProviderId),
  );
  const activeModel = models.find(
    (m) => m.id === (summary?.default_model_id ?? aiConfig.defaultModelId),
  );

  const isPostgresConnected =
    backendHealth.online && backendHealth.databaseMode === 'supabase_postgresql';
  const emergencyActive =
    adminCmd?.app_controls.emergency_ai_stop ?? entitlements?.app_controls.emergency_ai_stop ?? false;
  const maintenanceActive =
    adminCmd?.app_controls.maintenance_mode ?? entitlements?.app_controls.maintenance_mode ?? false;

  const providerList = adminCmd?.providers_monitoring ?? [];
  const activityFeed =
    adminCmd?.activity_timeline ??
    summary?.recent_activity ??
    auditLogs.map((a) => ({
      id: a.id,
      category: a.resourceType,
      title: a.action,
      description: a.details,
      status: a.status,
      timestamp: a.timestamp,
    }));

  const pendingTasksCount =
    adminCmd?.task_and_chat_stats.pending_tasks ??
    summary?.pending_tasks ??
    tasks.filter((t) => t.status !== 'completed' && t.status !== 'cancelled').length;
  const completedTasksCount =
    adminCmd?.task_and_chat_stats.completed_tasks ??
    summary?.completed_tasks ??
    tasks.filter((t) => t.status === 'completed').length;
  const totalConversationsCount =
    adminCmd?.task_and_chat_stats.total_conversations ??
    summary?.conversations_count ??
    conversations.length;

  return (
    <div className="space-y-6">
      {combinedError && (
        <ErrorBanner
          title="Backend Sync Error"
          message={combinedError}
          action={
            <Button
              variant="outline"
              size="sm"
              icon={<RefreshCw className="h-3.5 w-3.5" />}
              loading={syncing}
              onClick={() => void handleRefreshAll()}
            >
              Retry Sync
            </Button>
          }
        />
      )}

      {/* SECTION 4 & 18: Welcome & System Status Header + Customization Controls */}
      <div className="surface-card rounded-2xl border border-[var(--border-strong)] bg-gradient-to-br from-[#17172b] via-[#121226] to-[#1a1333] p-5 sm:p-6">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={isAdmin ? 'violet' : 'info'}>
                {isAdmin ? 'Enterprise Admin Command' : 'User Control Workspace'}
              </Badge>
              <Badge variant={isPostgresConnected ? 'success' : backendHealth.online ? 'warning' : 'danger'}>
                {isPostgresConnected
                  ? 'Supabase PostgreSQL Connected'
                  : backendHealth.online
                    ? 'SQLite Fallback Active'
                    : 'Database Offline'}
              </Badge>
            </div>
            <h2 className="text-xl font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl">
              {isAdmin ? 'Welcome Back, Administrator' : 'Welcome Back to AI Controller'}
            </h2>
            <p className="text-xs text-[var(--text-muted)] sm:text-sm">
              Monitor and control your entire AI Controller ecosystem from one place.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Select
              aria-label="Date Range Filter"
              value={dateRange}
              onChange={(e) => setDateRange(e.target.value as DateRangeKey)}
            >
              <option value="today">Today</option>
              <option value="7d">7 Days</option>
              <option value="30d">30 Days</option>
              <option value="90d">90 Days</option>
              <option value="12m">12 Months</option>
            </Select>
            <Button
              variant={autoRefresh ? 'primary' : 'outline'}
              size="sm"
              onClick={() => setAutoRefresh((v) => !v)}
            >
              {autoRefresh ? 'Auto: 30s' : 'Auto Off'}
            </Button>
            <Button
              variant="outline"
              size="sm"
              icon={<Sliders className="h-3.5 w-3.5" />}
              onClick={() => setCustomizeOpen(true)}
            >
              Customize
            </Button>
            <Button
              variant="outline"
              size="sm"
              icon={<Download className="h-3.5 w-3.5" />}
              onClick={() => void handleExportReport()}
            >
              Export Excel
            </Button>
            <Button
              variant="primary"
              size="sm"
              icon={<RefreshCw className="h-3.5 w-3.5" />}
              loading={syncing}
              onClick={() => void handleRefreshAll()}
            >
              Refresh Dashboard
            </Button>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3 border-t border-[var(--border-subtle)] pt-4 sm:grid-cols-3 lg:grid-cols-5">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/55 px-3 py-2 text-xs">
            <p className="text-[var(--text-muted)]">Overall System</p>
            <p className="mt-0.5 font-semibold text-[var(--text-primary)]">
              {!backendHealth.online
                ? 'Offline'
                : emergencyActive
                  ? 'Emergency Stop'
                  : maintenanceActive
                    ? 'Maintenance'
                    : 'Operational'}
            </p>
          </div>
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/55 px-3 py-2 text-xs">
            <p className="text-[var(--text-muted)]">AI Engine</p>
            <p className="mt-0.5 font-semibold text-[var(--text-primary)]">
              {aiEnabled ? 'Active' : 'Paused'}
            </p>
          </div>
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/55 px-3 py-2 text-xs">
            <p className="text-[var(--text-muted)]">FastAPI Backend</p>
            <p className="mt-0.5 font-semibold text-[var(--text-primary)]">
              {backendHealth.online ? 'Connected' : 'Disconnected'}
            </p>
          </div>
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/55 px-3 py-2 text-xs">
            <p className="text-[var(--text-muted)]">Database</p>
            <p className="mt-0.5 font-semibold text-[var(--text-primary)]">
              {isPostgresConnected ? 'PostgreSQL Live' : backendHealth.databaseMode ?? 'Unreachable'}
            </p>
          </div>
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/55 px-3 py-2 text-xs">
            <p className="text-[var(--text-muted)]">Last Synchronization</p>
            <p className="mt-0.5 font-mono text-[var(--text-primary)]">
              {lastSyncAt ? new Date(lastSyncAt).toLocaleTimeString() : 'Syncing...'}
            </p>
          </div>
        </div>
      </div>

      {/* SECTION 5: Main Statistics Cards */}
      {isAdmin && adminCmd ? (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatKpiCard
              label="Total Registered Users"
              value={adminCmd.user_stats.total_registered}
              description={`${adminCmd.user_stats.new_today} registered today`}
              icon={<Users className="h-4 w-4" />}
              badge={
                adminCmd.user_stats.growth_pct !== null ? (
                  <Badge variant={adminCmd.user_stats.growth_pct >= 0 ? 'success' : 'warning'}>
                    {adminCmd.user_stats.growth_pct >= 0 ? '+' : ''}
                    {adminCmd.user_stats.growth_pct}%
                  </Badge>
                ) : (
                  <Badge variant="info">Live</Badge>
                )
              }
            />
            <StatKpiCard
              label="Active vs Inactive Users"
              value={`${adminCmd.user_stats.active} / ${adminCmd.user_stats.inactive_or_suspended}`}
              description="Active accounts vs suspended accounts"
              icon={<UserPlus className="h-4 w-4" />}
              badge={<Badge variant="success">Active</Badge>}
            />
            <StatKpiCard
              label="Subscriptions (Free / Trial / Paid)"
              value={`${adminCmd.subscription_stats.free} / ${adminCmd.subscription_stats.trial} / ${adminCmd.subscription_stats.paid}`}
              description={`${adminCmd.subscription_stats.expired} expired -> Free fallback`}
              icon={<Crown className="h-4 w-4" />}
              badge={<Badge variant="violet">Plans</Badge>}
            />
            <StatKpiCard
              label="AI Requests (Total / Today)"
              value={`${adminCmd.ai_stats.total_requests} / ${adminCmd.ai_stats.requests_today}`}
              description={`${adminCmd.ai_stats.successful_requests} ok · ${adminCmd.ai_stats.failed_requests} failed`}
              icon={<BarChart3 className="h-4 w-4" />}
              badge={
                <Badge variant={adminCmd.ai_stats.failed_requests > 0 ? 'warning' : 'success'}>
                  {adminCmd.ai_stats.error_rate_pct}% err
                </Badge>
              }
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatKpiCard
              label="Connected Devices (On / Off)"
              value={`${adminCmd.device_stats.online_devices} / ${adminCmd.device_stats.offline_devices}`}
              description={`${adminCmd.device_stats.total_devices} registered · ${adminCmd.device_stats.authorized_installations} authorized`}
              icon={<Smartphone className="h-4 w-4" />}
            />
            <StatKpiCard
              label="Total Conversations"
              value={adminCmd.task_and_chat_stats.total_conversations}
              description={`${adminCmd.task_and_chat_stats.active_conversations} active in window`}
              icon={<MessageSquare className="h-4 w-4" />}
            />
            <StatKpiCard
              label="Tasks (Pending / Completed)"
              value={`${adminCmd.task_and_chat_stats.pending_tasks} / ${adminCmd.task_and_chat_stats.completed_tasks}`}
              description={`${adminCmd.task_and_chat_stats.total_tasks} total tasks`}
              icon={<CheckSquare className="h-4 w-4" />}
            />
            <StatKpiCard
              label="Verified Revenue (Total / Mo)"
              value={formatMoney(adminCmd.revenue_stats.total_revenue_cents)}
              description={`${formatMoney(adminCmd.revenue_stats.revenue_month_cents)} this month · ${adminCmd.revenue_stats.successful_transactions} paid`}
              icon={<DollarSign className="h-4 w-4" />}
              badge={<Badge variant="success">Ledger</Badge>}
            />
          </div>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          <StatKpiCard
            label="Total Conversations"
            value={totalConversationsCount}
            description={`${summary?.messages_count ?? 0} messages`}
            icon={<MessageSquare className="h-4 w-4" />}
          />
          <StatKpiCard
            label="Pending Tasks"
            value={pendingTasksCount}
            description="Active & scheduled"
            icon={<CheckSquare className="h-4 w-4" />}
          />
          <StatKpiCard
            label="Completed Tasks"
            value={completedTasksCount}
            description="Verified done"
            icon={<CheckCircle2 className="h-4 w-4" />}
          />
          <StatKpiCard
            label="Enabled Providers"
            value={`${summary?.providers_enabled ?? providers.filter((p) => p.isEnabled).length} / ${summary?.providers_total ?? providers.length}`}
            description="Encrypted adapters"
            icon={<KeyRound className="h-4 w-4" />}
          />
          <StatKpiCard
            label="Configured Models"
            value={`${summary?.models_enabled ?? models.filter((m) => m.isEnabled).length} / ${summary?.models_total ?? models.length}`}
            description="Enabled endpoints"
            icon={<Cpu className="h-4 w-4" />}
          />
          <StatKpiCard
            label="API Usage (Daily)"
            value={`${summary?.api_usage.daily_requests ?? entitlements?.usage.daily_ai_used ?? 0} / ${summary?.api_usage.daily_limit ?? entitlements?.limits.daily_ai_requests_limit ?? 0}`}
            description={`${summary?.api_usage.monthly_requests ?? 0} this month`}
            icon={<BarChart3 className="h-4 w-4" />}
          />
        </div>
      )}

      {/* SECTION 6: Interactive Analytics Section (Admin) */}
      {isAdmin && adminCmd && showAnalytics && (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <MiniBarChart
            title="User Growth Analytics"
            subtitle={`New accounts (${dateRange})`}
            icon={<TrendingUp className="h-4 w-4" />}
            labels={adminCmd.charts.labels}
            values={adminCmd.charts.user_growth}
          />
          <BreakdownChart
            title="Subscription Distribution"
            subtitle="Live plan tiers (auto Free fallback)"
            icon={<Crown className="h-4 w-4" />}
            items={[
              { label: 'Free Plan', value: adminCmd.subscription_stats.free },
              { label: 'Free Trial', value: adminCmd.subscription_stats.trial },
              { label: 'Paid Active', value: adminCmd.subscription_stats.paid },
              { label: 'Expired -> Free', value: adminCmd.subscription_stats.expired },
            ]}
          />
          <MiniBarChart
            title="Revenue Analytics"
            subtitle={`Verified payments (${dateRange})`}
            icon={<DollarSign className="h-4 w-4" />}
            labels={adminCmd.charts.labels}
            values={adminCmd.charts.revenue_cents}
            colorClass="from-emerald-600 to-teal-400"
            formatValue={(cents) => formatMoney(cents)}
          />
          <MiniBarChart
            title="AI Usage Analytics"
            subtitle={`API consumption (${dateRange})`}
            icon={<Activity className="h-4 w-4" />}
            labels={adminCmd.charts.labels}
            values={adminCmd.charts.ai_requests}
            colorClass="from-indigo-600 to-violet-400"
          />
        </div>
      )}

      {/* SECTION 7 & 17: AI Engine Control Center + Quick Actions */}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            title="AI Engine Control Center"
            subtitle="Live model routing, performance telemetry, and execution state"
            icon={<Bot className="h-4 w-4" />}
            action={
              <Badge variant={aiEnabled && !emergencyActive ? 'success' : 'warning'}>
                {emergencyActive ? 'Emergency Halted' : aiEnabled ? 'Engine ON' : 'Engine Paused'}
              </Badge>
            }
          />
          <CardBody className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 text-xs">
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/45 p-3">
                <p className="text-[var(--text-muted)]">Current Provider</p>
                <p className="mt-1 font-semibold text-[var(--text-primary)]">
                  {adminCmd?.ai_stats.current_provider ?? activeProvider?.displayName ?? 'None Selected'}
                </p>
              </div>
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/45 p-3">
                <p className="text-[var(--text-muted)]">Current / Default Model</p>
                <p className="mt-1 font-mono font-semibold text-[var(--accent-neon)]">
                  {adminCmd?.ai_stats.current_model ?? activeModel?.modelIdentifier ?? 'Unassigned'}
                </p>
              </div>
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/45 p-3">
                <p className="text-[var(--text-muted)]">Avg Response Time</p>
                <p className="mt-1 font-mono font-semibold text-[var(--text-primary)]">
                  {adminCmd?.ai_stats.avg_latency_ms !== null && adminCmd?.ai_stats.avg_latency_ms !== undefined
                    ? `${adminCmd.ai_stats.avg_latency_ms} ms`
                    : 'No measured requests'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/35 p-3.5 text-xs">
              <div className="space-y-0.5">
                <p className="font-medium text-[var(--text-primary)]">
                  Availability: {emergencyActive ? 'Blocked by Admin Emergency Stop' : aiEnabled ? 'Available' : 'Paused by Settings'}
                </p>
                <p className="text-[var(--text-muted)]">
                  Last successful request:{' '}
                  {adminCmd?.ai_stats.last_successful_at
                    ? new Date(adminCmd.ai_stats.last_successful_at).toLocaleString()
                    : 'None recorded'}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant={aiEnabled ? 'danger' : 'primary'}
                  size="sm"
                  icon={<Power className="h-3.5 w-3.5" />}
                  onClick={() => setConfirmAiState(!aiEnabled)}
                >
                  {aiEnabled ? 'Pause AI' : 'Enable / Resume AI'}
                </Button>
                <Link to="/playground">
                  <Button variant="secondary" size="sm" icon={<FlaskConical className="h-3.5 w-3.5" />}>
                    Open API Playground
                  </Button>
                </Link>
                <Link to="/models">
                  <Button variant="outline" size="sm" icon={<Cpu className="h-3.5 w-3.5" />}>
                    Manage AI Models
                  </Button>
                </Link>
              </div>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Quick Actions" subtitle="Direct operational & admin shortcuts" icon={<Sliders className="h-4 w-4" />} />
          <CardBody className="grid grid-cols-2 gap-2">
            {isAdmin && (
              <>
                <Link to="/admin/users">
                  <Button variant="outline" size="sm" className="w-full justify-start" icon={<Users className="h-3.5 w-3.5" />}>
                    Manage Users
                  </Button>
                </Link>
                <Link to="/admin/subscriptions">
                  <Button variant="outline" size="sm" className="w-full justify-start" icon={<Tags className="h-3.5 w-3.5" />}>
                    Subscriptions
                  </Button>
                </Link>
              </>
            )}
            <Link to="/providers">
              <Button variant="outline" size="sm" className="w-full justify-start" icon={<KeyRound className="h-3.5 w-3.5" />}>
                Providers & Keys
              </Button>
            </Link>
            <Link to="/models">
              <Button variant="outline" size="sm" className="w-full justify-start" icon={<Cpu className="h-3.5 w-3.5" />}>
                AI Models
              </Button>
            </Link>
            <Link to="/playground">
              <Button variant="outline" size="sm" className="w-full justify-start" icon={<FlaskConical className="h-3.5 w-3.5" />}>
                API Playground
              </Button>
            </Link>
            <Link to="/settings">
              <Button variant="outline" size="sm" className="w-full justify-start" icon={<Settings className="h-3.5 w-3.5" />}>
                System Settings
              </Button>
            </Link>
            {isAdmin && (
              <>
                <Button
                  variant="secondary"
                  size="sm"
                  className="w-full justify-start"
                  icon={<Bell className="h-3.5 w-3.5" />}
                  onClick={() => setBroadcastOpen(true)}
                >
                  Send Notice
                </Button>
                <Link to="/admin/controls">
                  <Button variant="outline" size="sm" className="w-full justify-start" icon={<Sliders className="h-3.5 w-3.5" />}>
                    App Config
                  </Button>
                </Link>
                <Button
                  variant={emergencyActive ? 'primary' : 'danger'}
                  size="sm"
                  className="col-span-2 w-full justify-center"
                  icon={<AlertOctagon className="h-3.5 w-3.5" />}
                  onClick={() => setConfirmEmergencyStop(!emergencyActive)}
                >
                  {emergencyActive ? 'Clear Emergency Stop' : 'Emergency AI Stop'}
                </Button>
              </>
            )}
          </CardBody>
        </Card>
      </div>

      {/* SECTION 8 & 9: AI Providers Monitoring + Model Monitoring */}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            title="AI Providers & API Monitoring"
            subtitle="Encrypted adapter health, request volume, and connection controls (keys masked server-side)"
            icon={<Server className="h-4 w-4" />}
            action={
              <Link to={isAdmin ? '/admin/providers' : '/providers'}>
                <Button variant="secondary" size="sm">
                  Add / Manage Providers
                </Button>
              </Link>
            }
          />
          <CardBody className="space-y-3">
            {(isAdmin ? providerList : summary?.provider_statuses ?? []).length === 0 ? (
              <EmptyState
                title="No AI Providers Configured"
                description="Add a Gemini, OpenAI, Anthropic, Groq, or custom OpenAI-compatible provider."
                action={
                  <Link to="/providers">
                    <Button size="sm">Add AI Provider</Button>
                  </Link>
                }
              />
            ) : isAdmin ? (
              providerList.map((pr) => (
                <div
                  key={pr.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/45 p-3.5 text-xs"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-[var(--text-primary)]">
                        {pr.display_name}
                      </span>
                      <Badge variant="default">{pr.provider_type}</Badge>
                      <Badge variant={pr.has_api_key ? 'success' : 'warning'}>
                        {pr.has_api_key ? 'Key Configured' : 'No Key'}
                      </Badge>
                      <Badge
                        variant={
                          pr.connection_status === 'connected'
                            ? 'success'
                            : pr.connection_status === 'error'
                              ? 'danger'
                              : 'warning'
                        }
                      >
                        {pr.connection_status}
                      </Badge>
                    </div>
                    <p className="text-[var(--text-muted)]">
                      Models: {pr.configured_models_count} · Requests: {pr.request_count} · Errors: {pr.error_count} ·
                      Last Check: {pr.last_tested_at ? new Date(pr.last_tested_at).toLocaleString() : 'Never'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => void toggleProviderEnabled(pr.id, !pr.is_enabled)}
                    >
                      {pr.is_enabled ? 'Disable' : 'Enable'}
                    </Button>
                    <Button variant="secondary" size="sm" onClick={() => void testProviderNow(pr.id)}>
                      Test
                    </Button>
                  </div>
                </div>
              ))
            ) : (
              (summary?.provider_statuses ?? []).map((pr) => (
                <div
                  key={pr.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/45 p-3.5 text-xs"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-[var(--text-primary)]">{pr.display_name}</span>
                      <Badge variant={pr.is_enabled ? 'success' : 'default'}>
                        {pr.is_enabled ? 'Enabled' : 'Disabled'}
                      </Badge>
                    </div>
                    <p className="mt-0.5 text-[var(--text-muted)]">
                      Models: {pr.enabled_models_count}/{pr.models_count} · Checked:{' '}
                      {pr.last_tested_at ? new Date(pr.last_tested_at).toLocaleString() : 'Never'}
                    </p>
                  </div>
                  <Button variant="secondary" size="sm" onClick={() => void testProviderNow(pr.id)}>
                    Test Connection
                  </Button>
                </div>
              ))
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="AI Model Monitoring"
            subtitle="Registered models & performance"
            icon={<Cpu className="h-4 w-4" />}
            action={
              <Link to="/models">
                <Button variant="ghost" size="sm">
                  Model Manager
                </Button>
              </Link>
            }
          />
          <CardBody className="space-y-3 text-xs">
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-xl border border-[var(--border-subtle)] p-2.5 text-center">
                <p className="text-[var(--text-muted)]">Total</p>
                <p className="mt-1 text-lg font-bold">{adminCmd?.models_monitoring.total_models ?? models.length}</p>
              </div>
              <div className="rounded-xl border border-[var(--border-subtle)] p-2.5 text-center">
                <p className="text-[var(--text-muted)]">Enabled</p>
                <p className="mt-1 text-lg font-bold text-emerald-400">
                  {adminCmd?.models_monitoring.enabled_models ?? models.filter((m) => m.isEnabled).length}
                </p>
              </div>
              <div className="rounded-xl border border-[var(--border-subtle)] p-2.5 text-center">
                <p className="text-[var(--text-muted)]">Disabled</p>
                <p className="mt-1 text-lg font-bold text-amber-400">
                  {adminCmd?.models_monitoring.disabled_models ?? models.filter((m) => !m.isEnabled).length}
                </p>
              </div>
            </div>
            {(adminCmd?.models_monitoring.items ?? []).slice(0, 4).map((m) => (
              <div
                key={m.id}
                className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] px-3 py-2"
              >
                <div className="min-w-0">
                  <p className="truncate font-mono font-medium text-[var(--text-primary)]">{m.model_identifier}</p>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {m.usage_count} reqs · {m.avg_latency_ms !== null ? `${m.avg_latency_ms}ms` : 'n/a'} · {m.error_count} err
                  </p>
                </div>
                <Badge variant={m.is_enabled ? 'success' : 'default'}>
                  {m.is_default ? 'Default' : m.is_enabled ? 'Active' : 'Off'}
                </Badge>
              </div>
            ))}
          </CardBody>
        </Card>
      </div>

      {/* SECTION 10, 11, 12: Subscriptions, Revenue, & Mobile App Control Center */}
      {isAdmin && adminCmd && showRevenueMobile && (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card>
            <CardHeader
              title="Subscription Overview"
              subtitle="Automatic Free fallback policy enforced"
              icon={<Crown className="h-4 w-4" />}
              action={
                <Link to="/admin/subscriptions">
                  <Button variant="ghost" size="sm">
                    Manage
                  </Button>
                </Link>
              }
            />
            <CardBody className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-xl border border-[var(--border-subtle)] p-2.5">
                  <span className="text-[var(--text-muted)]">Conversion Rate</span>
                  <p className="mt-1 font-bold text-[var(--text-primary)]">
                    {adminCmd.subscription_stats.conversion_rate_pct !== null
                      ? `${adminCmd.subscription_stats.conversion_rate_pct}%`
                      : 'No trials converted yet'}
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--border-subtle)] p-2.5">
                  <span className="text-[var(--text-muted)]">Renewals / Cancelled</span>
                  <p className="mt-1 font-bold text-[var(--text-primary)]">
                    {adminCmd.subscription_stats.renewals} / {adminCmd.subscription_stats.cancelled}
                  </p>
                </div>
              </div>
              <p className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 p-2.5 text-[11px] text-[var(--text-muted)]">
                Expired trials or paid terms automatically transition to Free without deleting user conversations, tasks, or personal memories.
              </p>
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Revenue & Payments"
              subtitle="Verified payment ledger"
              icon={<CreditCard className="h-4 w-4" />}
            />
            <CardBody className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-xl border border-[var(--border-subtle)] p-2.5">
                  <span className="text-[var(--text-muted)]">Today / Year</span>
                  <p className="mt-1 font-bold text-emerald-400">
                    {formatMoney(adminCmd.revenue_stats.revenue_today_cents)} /{' '}
                    {formatMoney(adminCmd.revenue_stats.revenue_year_cents)}
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--border-subtle)] p-2.5">
                  <span className="text-[var(--text-muted)]">Pending / Refunded</span>
                  <p className="mt-1 font-bold text-[var(--text-primary)]">
                    {adminCmd.revenue_stats.pending_transactions} / {adminCmd.revenue_stats.refunded_transactions}
                  </p>
                </div>
              </div>
              {adminCmd.revenue_stats.recent_payments.length === 0 ? (
                <p className="py-3 text-center text-[var(--text-muted)]">No payment transactions recorded yet.</p>
              ) : (
                adminCmd.revenue_stats.recent_payments.slice(0, 3).map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between rounded-lg border border-[var(--border-subtle)] px-2.5 py-1.5"
                  >
                    <span className="truncate font-mono">{p.plan_name}</span>
                    <div className="flex items-center gap-2">
                      <span>{formatMoney(p.amount_cents)}</span>
                      <Badge variant={p.status === 'paid' ? 'success' : 'warning'}>{p.status}</Badge>
                    </div>
                  </div>
                ))
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Mobile App Control Center"
              subtitle={`Min Version: ${adminCmd.device_stats.min_supported_version}`}
              icon={<Smartphone className="h-4 w-4" />}
              action={
                <Link to="/admin/controls">
                  <Button variant="ghost" size="sm">
                    Controls
                  </Button>
                </Link>
              }
            />
            <CardBody className="space-y-3 text-xs">
              <div className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] px-3 py-2">
                <span>Online / Total Devices</span>
                <span className="font-mono font-semibold">
                  {adminCmd.device_stats.online_devices} / {adminCmd.device_stats.total_devices}
                </span>
              </div>
              <Switch
                checked={maintenanceActive}
                onChange={(val) => void toggleMaintenance(val)}
                label="App Maintenance Mode"
                description="Notify connected mobile & web clients cleanly."
              />
              <Switch
                checked={emergencyActive}
                onChange={(val) => setConfirmEmergencyStop(val)}
                label="Emergency AI Stop"
                description="Immediately halt AI generation platform-wide."
              />
            </CardBody>
          </Card>
        </div>
      )}

      {/* SECTION 13 & 14: Task/Chat Overview + Verified System Health Monitoring */}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader
            title="Tasks & Conversations"
            subtitle="Live workflow counters"
            icon={<CheckSquare className="h-4 w-4" />}
          />
          <CardBody className="space-y-3 text-xs">
            <div className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] p-3">
              <span>Total / Active Conversations</span>
              <span className="font-mono font-semibold">
                {totalConversationsCount} /{' '}
                {adminCmd?.task_and_chat_stats.active_conversations ?? totalConversationsCount}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] p-3">
              <span>Pending / Completed / Cancelled Tasks</span>
              <span className="font-mono font-semibold">
                {pendingTasksCount} / {completedTasksCount} /{' '}
                {adminCmd?.task_and_chat_stats.cancelled_tasks ?? 0}
              </span>
            </div>
            <div className="flex gap-2">
              <Link to="/tasks" className="flex-1">
                <Button variant="outline" size="sm" className="w-full">
                  Open Tasks
                </Button>
              </Link>
              <Link to="/chat" className="flex-1">
                <Button variant="outline" size="sm" className="w-full">
                  Open AI Chat
                </Button>
              </Link>
            </div>
          </CardBody>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader
            title="System Health Monitoring"
            subtitle="Verified infrastructure probes (never reports unverified services as healthy)"
            icon={<Database className="h-4 w-4" />}
          />
          <CardBody className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 text-xs">
            <div className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] p-3">
              <span>React + Vite Frontend</span>
              <Badge variant="success">Connected</Badge>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] p-3">
              <span>FastAPI Backend</span>
              <Badge variant={backendHealth.online ? 'success' : 'danger'}>
                {backendHealth.online ? 'Connected' : 'Disconnected'}
              </Badge>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] p-3">
              <span>Supabase PostgreSQL</span>
              <Badge variant={isPostgresConnected ? 'success' : backendHealth.online ? 'warning' : 'danger'}>
                {isPostgresConnected ? 'Connected' : backendHealth.online ? 'SQLite Fallback' : 'Disconnected'}
              </Badge>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] p-3">
              <span>DB Latency / Uptime</span>
              <span className="font-mono text-[var(--text-primary)]">
                {adminCmd?.system_health.db_latency_ms !== null && adminCmd?.system_health.db_latency_ms !== undefined
                  ? `${adminCmd.system_health.db_latency_ms}ms · ${formatUptime(adminCmd.system_health.server_uptime_seconds)}`
                  : backendHealth.online
                    ? 'Healthy'
                    : 'Unreachable'}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] p-3">
              <span>Auth & API Connectivity</span>
              <Badge variant={isLiveMode && !combinedError ? 'success' : 'warning'}>
                {isLiveMode && !combinedError ? 'Verified' : 'Warning'}
              </Badge>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] p-3">
              <span>Connected Devices</span>
              <span className="font-mono text-[var(--text-muted)]">
                {devices.length} prep record(s)
              </span>
            </div>
          </CardBody>
        </Card>
      </div>

      {/* SECTION 15 & 16: Security & Alert Center + Recent Activity Timeline */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Security & Alert Center"
            subtitle="Auth, provider, API, DB, and expiry alerts"
            icon={<ShieldAlert className="h-4 w-4" />}
            action={
              <Link to="/security">
                <Button variant="ghost" size="sm">
                  Security Center
                </Button>
              </Link>
            }
          />
          <CardBody className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="rounded-xl border border-[var(--border-subtle)] p-2.5">
                <span className="text-[var(--text-muted)]">Failed Logins</span>
                <p className="mt-1 font-bold">{adminCmd?.security_alerts.failed_logins ?? 0}</p>
              </div>
              <div className="rounded-xl border border-[var(--border-subtle)] p-2.5">
                <span className="text-[var(--text-muted)]">Provider Off</span>
                <p className="mt-1 font-bold">{adminCmd?.security_alerts.provider_disconnections ?? 0}</p>
              </div>
              <div className="rounded-xl border border-[var(--border-subtle)] p-2.5">
                <span className="text-[var(--text-muted)]">API Errors</span>
                <p className="mt-1 font-bold">{adminCmd?.security_alerts.api_errors ?? 0}</p>
              </div>
              <div className="rounded-xl border border-[var(--border-subtle)] p-2.5">
                <span className="text-[var(--text-muted)]">Expiring Trials</span>
                <p className="mt-1 font-bold">{adminCmd?.security_alerts.subscription_expiry_alerts ?? 0}</p>
              </div>
            </div>
            {(adminCmd?.security_alerts.recent_events ?? []).slice(0, 4).length === 0 ? (
              <EmptyState title="No Security Alerts" description="Audit events and provider alerts appear here." />
            ) : (
              (adminCmd?.security_alerts.recent_events ?? []).slice(0, 4).map((ev) => (
                <div key={ev.id} className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] px-3 py-2">
                  <div>
                    <span className="font-mono font-medium text-[var(--accent-neon)]">{ev.action}</span>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {ev.resource_type} · {ev.ip_address ?? 'local'}
                    </p>
                  </div>
                  <Badge variant={ev.status === 'blocked' ? 'danger' : 'success'}>{ev.status}</Badge>
                </div>
              ))
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Recent Activity Timeline"
            subtitle="Registrations, subscriptions, payments, providers, models & admin audits"
            icon={<Activity className="h-4 w-4" />}
          />
          <CardBody className="space-y-2.5">
            {activityFeed.length === 0 ? (
              <EmptyState
                title="No Activity Recorded"
                description="Real user, payment, AI, and admin events will appear chronologically here."
              />
            ) : (
              activityFeed.slice(0, 6).map((item) => (
                <div
                  key={item.id}
                  className="flex items-start justify-between gap-3 rounded-xl border border-[var(--border-subtle)] p-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-medium text-[var(--accent-neon)]">{item.title}</span>
                      <Badge variant="default">{item.category}</Badge>
                    </div>
                    <p className="mt-0.5 truncate text-[var(--text-muted)]">{item.description}</p>
                    <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                      {item.timestamp ? new Date(item.timestamp).toLocaleString() : ''}
                    </p>
                  </div>
                  <Badge
                    variant={
                      item.status === 'failed' || item.status === 'blocked' || item.status === 'suspended'
                        ? 'danger'
                        : item.status === 'pending'
                          ? 'warning'
                          : 'success'
                    }
                  >
                    {item.status}
                  </Badge>
                </div>
              ))
            )}
          </CardBody>
        </Card>
      </div>

      {/* Recent Provider Tests (Preserved link to Playground) */}
      <Card>
        <CardHeader
          title="Recent Provider Connection Tests"
          subtitle="Verified live Playground tests"
          icon={<ShieldCheck className="h-4 w-4" />}
          action={
            <Link to="/playground">
              <Button variant="ghost" size="sm">
                Open Playground
              </Button>
            </Link>
          }
        />
        <CardBody className="space-y-2">
          {(summary?.recent_tests ?? testLogs.slice(0, 4)).length === 0 ? (
            <EmptyState
              title="No Provider Tests Yet"
              description="Test an AI provider key in the Playground to verify connectivity."
            />
          ) : (
            (summary?.recent_tests ?? []).slice(0, 4).map((t) => (
              <div
                key={t.id}
                className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] px-3.5 py-2.5 text-xs"
              >
                <div>
                  <span className="font-medium text-[var(--text-primary)]">{t.provider_name || 'Provider'}</span>{' '}
                  · <span className="font-mono text-[var(--text-muted)]">{t.model_identifier || t.test_type}</span>
                </div>
                <Badge variant={t.status === 'success' ? 'success' : 'danger'}>{t.status}</Badge>
              </div>
            ))
          )}
        </CardBody>
      </Card>

      {/* Modals for Critical Confirmation & Customization */}
      <Modal
        open={confirmAiState !== null}
        onClose={() => setConfirmAiState(null)}
        title={confirmAiState ? 'Enable / Resume AI Engine?' : 'Pause AI Engine?'}
        subtitle="Critical AI state change"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setConfirmAiState(null)}>
              Cancel
            </Button>
            <Button
              variant={confirmAiState ? 'primary' : 'danger'}
              loading={mutating}
              onClick={() => confirmAiState !== null && void executeAiToggle(confirmAiState)}
            >
              {confirmAiState ? 'Confirm Enable AI' : 'Confirm Pause AI'}
            </Button>
          </div>
        }
      >
        <p className="text-xs text-[var(--text-secondary)]">
          This synchronizes `ai_enabled` directly with FastAPI `/api/v1/settings` and records an audit event.
        </p>
      </Modal>

      <Modal
        open={confirmEmergencyStop !== null}
        onClose={() => setConfirmEmergencyStop(null)}
        title={confirmEmergencyStop ? 'Activate Emergency AI Stop?' : 'Clear Emergency AI Stop?'}
        subtitle="Global platform kill switch"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setConfirmEmergencyStop(null)}>
              Cancel
            </Button>
            <Button
              variant={confirmEmergencyStop ? 'danger' : 'primary'}
              loading={mutating}
              onClick={() => confirmEmergencyStop !== null && void toggleEmergencyStop(confirmEmergencyStop)}
            >
              {confirmEmergencyStop ? 'Confirm Emergency Stop' : 'Confirm Restore AI'}
            </Button>
          </div>
        }
      >
        <div className="flex items-start gap-2.5 text-xs text-[var(--text-secondary)]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
          <p>
            {confirmEmergencyStop
              ? 'Immediately halts all AI generation across the Web Control Center and Flutter Mobile clients (HTTP 503).'
              : 'Re-enables normal subscription-gated AI routing across all clients.'}
          </p>
        </div>
      </Modal>

      <Modal
        open={broadcastOpen}
        onClose={() => setBroadcastOpen(false)}
        title="Send Platform Notification"
        subtitle="Persists notification to active users and logs admin audit"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setBroadcastOpen(false)}>
              Cancel
            </Button>
            <Button loading={mutating} onClick={() => void handleBroadcastNotification()}>
              Send Broadcast
            </Button>
          </div>
        }
      >
        <div className="space-y-3">
          <Input
            label="Notification Title"
            placeholder="Scheduled Provider Upgrade"
            value={broadcastTitle}
            onChange={(e) => setBroadcastTitle(e.target.value)}
          />
          <Select
            label="Severity"
            value={broadcastSeverity}
            onChange={(e) =>
              setBroadcastSeverity(e.target.value as 'info' | 'warning' | 'success' | 'error')
            }
          >
            <option value="info">Info</option>
            <option value="success">Success</option>
            <option value="warning">Warning</option>
            <option value="error">Error</option>
          </Select>
          <Textarea
            label="Message"
            placeholder="Enter notification details..."
            value={broadcastMsg}
            onChange={(e) => setBroadcastMsg(e.target.value)}
          />
        </div>
      </Modal>

      <Modal
        open={customizeOpen}
        onClose={() => setCustomizeOpen(false)}
        title="Customize Dashboard Sections"
        subtitle="Toggle high-density analytics or billing blocks"
      >
        <div className="space-y-4">
          <Switch
            checked={showAnalytics}
            onChange={setShowAnalytics}
            label="Interactive Analytics Charts"
            description="Show User Growth, Subscription, Revenue, and AI Usage charts."
          />
          <Switch
            checked={showRevenueMobile}
            onChange={setShowRevenueMobile}
            label="Subscriptions, Revenue & Mobile App Control"
            description="Show billing ledger, plan conversion, and mobile maintenance toggles."
          />
        </div>
      </Modal>
    </div>
  );
}
