import { Activity, AlertTriangle, BarChart3, Clock, Coins, Cpu, MessageSquare, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { MiniBarChart } from '../components/dashboard/AnalyticsCharts';
import { Badge, Card, CardBody, CardHeader, DataTable, LoadingState, type TableColumn } from '../components/ui';
import { useAppState } from '../contexts/appStateStore';
import { apiClient } from '../services/apiClient';
import type { ProviderTestLog } from '../types/domain';

interface ModelUsageStat {
  model_identifier: string;
  requests: number;
  failed_requests: number;
  input_tokens: number;
  output_tokens: number;
  total_tokens: number;
  estimated_cost_usd: number;
  avg_latency_ms: number | null;
}

interface DailyUsageStat {
  date: string;
  requests: number;
  failed: number;
  tokens: number;
  estimated_cost_usd: number;
}

interface LiveAnalyticsOverview {
  conversations_count: number;
  messages_count: number;
  provider_reported_messages: number;
  average_chat_latency_ms: number | null;
  test_history_count: number;
  error_history_count: number;
  token_usage?: {
    total_input_tokens: number;
    total_output_tokens: number;
    total_tokens: number;
    estimated_cost_usd: number;
    cost_source: 'estimated' | 'unavailable';
  };
  model_usage?: ModelUsageStat[];
  daily_usage?: DailyUsageStat[];
  failed_requests_recent?: Array<{
    id: string;
    model_identifier: string | null;
    request_type: string;
    status: string;
    error_summary: string | null;
    created_at: string;
  }>;
}

interface AdminAnalyticsResponse {
  total_requests: number;
  total_input_tokens: number;
  total_output_tokens: number;
  total_tokens: number;
  total_estimated_cost_usd: number;
  user_usage: Array<{
    user_id: string;
    email: string;
    requests: number;
    failed_requests: number;
    input_tokens: number;
    output_tokens: number;
    total_tokens: number;
    estimated_cost_usd: number;
  }>;
  model_usage: ModelUsageStat[];
}

export function AnalyticsPage() {
  const { conversations, providers, models, tasks, testLogs, entitlements, isLiveMode, isLoadingData, accessToken } =
    useAppState();
  const [liveOverview, setLiveOverview] = useState<LiveAnalyticsOverview | null>(null);
  const [adminAnalytics, setAdminAnalytics] = useState<AdminAnalyticsResponse | null>(null);
  const isAdmin = entitlements?.user.role === 'admin';

  useEffect(() => {
    if (!isLiveMode || !accessToken) return;
    let active = true;
    apiClient
      .get<LiveAnalyticsOverview>('/analytics/overview', accessToken)
      .then((res) => {
        if (active) setLiveOverview(res);
      })
      .catch(() => undefined);

    if (isAdmin) {
      apiClient
        .get<AdminAnalyticsResponse>('/admin/analytics', accessToken)
        .then((res) => {
          if (active) setAdminAnalytics(res);
        })
        .catch(() => undefined);
    }

    return () => {
      active = false;
    };
  }, [isLiveMode, accessToken, isAdmin]);

  if (isLoadingData) {
    return <LoadingState label="Loading analytics..." />;
  }

  const totalMessages = liveOverview?.messages_count ?? 0;
  const completedTasks = tasks.filter((t) => t.status === 'completed').length;
  const pendingTasks = tasks.filter((t) => t.status !== 'completed' && t.status !== 'cancelled').length;

  const providerBreakdown = providers.map((p) => {
    const convCount = conversations.filter((c) => c.providerId === p.id).length;
    const msgCount = conversations
      .filter((c) => c.providerId === p.id)
      .reduce((acc, c) => acc + c.messages.length, 0);
    return { provider: p, convCount, msgCount };
  });

  const modelBreakdown = models.map((m) => {
    const convCount = conversations.filter((c) => c.modelId === m.id).length;
    return { model: m, convCount };
  });

  const measuredLatencies = testLogs
    .map((t) => t.latencyMs)
    .filter((ms): ms is number => ms !== null);
  const avgTestLatency =
    measuredLatencies.length > 0
      ? Math.round(measuredLatencies.reduce((a, b) => a + b, 0) / measuredLatencies.length)
      : null;

  const testColumns: TableColumn<ProviderTestLog>[] = [
    {
      key: 'provider',
      header: 'Provider',
      render: (r) => <span className="font-medium text-[var(--text-primary)]">{r.providerName}</span>,
    },
    {
      key: 'model',
      header: 'Model',
      render: (r) => <code className="font-mono text-xs">{r.modelIdentifier}</code>,
    },
    {
      key: 'status',
      header: 'Outcome',
      render: (r) => (
        <Badge variant={r.status === 'success' ? 'success' : 'danger'}>{r.status}</Badge>
      ),
    },
    {
      key: 'latency',
      header: 'Measured Latency',
      render: (r) => (
        <span className="tabular-nums font-mono text-xs">
          {r.latencyMs !== null ? `${r.latencyMs} ms` : '—'}
        </span>
      ),
    },
  ];

  const modelColumns: TableColumn<ModelUsageStat>[] = [
    {
      key: 'model',
      header: 'Model Identifier',
      render: (m) => <code className="font-mono text-xs text-[var(--text-primary)]">{m.model_identifier}</code>,
    },
    {
      key: 'req',
      header: 'Requests',
      render: (m) => <span className="tabular-nums">{m.requests} ({m.failed_requests} err)</span>,
    },
    {
      key: 'tokens',
      header: 'In / Out Tokens',
      render: (m) => (
        <span className="tabular-nums font-mono text-xs">
          {m.input_tokens.toLocaleString()} / {m.output_tokens.toLocaleString()}
        </span>
      ),
    },
    {
      key: 'cost',
      header: 'Est. Cost (USD)',
      render: (m) => (
        <span className="tabular-nums font-mono text-xs">
          ${m.estimated_cost_usd.toFixed(4)}
        </span>
      ),
    },
    {
      key: 'lat',
      header: 'Avg Latency',
      render: (m) => (
        <span className="tabular-nums font-mono text-xs">
          {m.avg_latency_ms !== null ? `${m.avg_latency_ms} ms` : '—'}
        </span>
      ),
    },
  ];

  const dailySeries = liveOverview?.daily_usage ?? [];
  const tokenStats = liveOverview?.token_usage;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <Card>
          <CardBody className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
              <span>Conversations</span>
              <Badge variant="success">Database Count</Badge>
            </div>
            <div className="tabular-nums text-2xl font-bold text-[var(--text-primary)]">
              {liveOverview?.conversations_count ?? conversations.length}
            </div>
            <div className="flex items-center gap-1 text-xs text-[var(--text-muted)]">
              <MessageSquare className="h-3.5 w-3.5 text-[var(--accent-neon)]" />
              <span>{totalMessages} total messages</span>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardBody className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
              <span>Task Completion</span>
              <Badge variant="success">Database Count</Badge>
            </div>
            <div className="tabular-nums text-2xl font-bold text-[var(--text-primary)]">
              {completedTasks} / {tasks.length}
            </div>
            <div className="text-xs text-[var(--text-muted)]">{pendingTasks} pending / scheduled</div>
          </CardBody>
        </Card>

        <Card>
          <CardBody className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
              <span>Input / Output Tokens</span>
              <Badge variant={tokenStats?.total_tokens ? 'success' : 'default'}>
                {tokenStats?.total_tokens ? 'Reported' : 'None Yet'}
              </Badge>
            </div>
            <div className="tabular-nums text-2xl font-bold text-[var(--text-primary)]">
              {(tokenStats?.total_tokens ?? 0).toLocaleString()}
            </div>
            <div className="text-xs text-[var(--text-muted)]">
              {(tokenStats?.total_input_tokens ?? 0).toLocaleString()} in · {(tokenStats?.total_output_tokens ?? 0).toLocaleString()} out
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardBody className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
              <span>Estimated API Cost</span>
              <Coins className="h-4 w-4 text-[var(--accent-neon)]" />
            </div>
            <div className="tabular-nums text-2xl font-bold text-[var(--text-primary)]">
              ${(tokenStats?.estimated_cost_usd ?? 0).toFixed(4)}
            </div>
            <div className="text-xs text-[var(--text-muted)]">
              {tokenStats?.cost_source === 'estimated'
                ? 'Estimated from reported tokens'
                : 'Awaiting token usage data'}
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardBody className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
              <span>Measured Latency</span>
              <Clock className="h-4 w-4 text-[var(--accent-neon)]" />
            </div>
            <div className="tabular-nums text-2xl font-bold text-[var(--text-primary)]">
              {liveOverview?.average_chat_latency_ms !== null &&
              liveOverview?.average_chat_latency_ms !== undefined
                ? `${liveOverview.average_chat_latency_ms} ms`
                : avgTestLatency !== null
                  ? `${avgTestLatency} ms`
                  : 'No Runs Yet'}
            </div>
            <div className="text-xs text-[var(--text-muted)]">
              {liveOverview?.test_history_count ?? testLogs.length} test events ·{' '}
              {liveOverview?.error_history_count ?? 0} failures
            </div>
          </CardBody>
        </Card>
      </div>

      {dailySeries.length > 0 && (
        <MiniBarChart
          title="Daily AI Request Activity (Last 30 Days)"
          subtitle="Recorded usage_logs daily volume"
          icon={<BarChart3 className="h-4 w-4" />}
          labels={dailySeries.map((d) => d.date.slice(5))}
          values={dailySeries.map((d) => d.requests)}
        />
      )}

      {(liveOverview?.model_usage?.length ?? 0) > 0 && (
        <Card>
          <CardHeader
            title="Model-Wise Token, Latency & Cost Report"
            subtitle="Public pricing estimates apply solely when upstream provider returns token counts"
            icon={<Cpu className="h-4 w-4" />}
          />
          <DataTable
            columns={modelColumns}
            data={liveOverview?.model_usage ?? []}
            rowKey={(r) => r.model_identifier}
          />
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Provider Usage (Database Conversation Counts)"
            icon={<BarChart3 className="h-4 w-4" />}
          />
          <CardBody className="space-y-3">
            {providerBreakdown.map(({ provider, convCount, msgCount }) => (
              <div key={provider.id} className="space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="font-medium text-[var(--text-primary)]">{provider.displayName}</span>
                  <span className="tabular-nums text-[var(--text-muted)]">
                    {convCount} chats · {msgCount} messages
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-violet-600 to-purple-500"
                    style={{
                      width: `${conversations.length ? Math.round((convCount / conversations.length) * 100) : 0}%`,
                    }}
                  />
                </div>
              </div>
            ))}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Model Conversation Breakdown" icon={<Cpu className="h-4 w-4" />} />
          <CardBody className="space-y-2.5 text-xs">
            {modelBreakdown.map(({ model, convCount }) => (
              <div
                key={model.id}
                className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] p-3"
              >
                <div>
                  <div className="font-medium text-[var(--text-primary)]">{model.displayName}</div>
                  <div className="font-mono text-[var(--text-muted)]">{model.modelIdentifier}</div>
                </div>
                <Badge variant="violet">{convCount} chats</Badge>
              </div>
            ))}
          </CardBody>
        </Card>
      </div>

      {isAdmin && adminAnalytics && (
        <Card>
          <CardHeader
            title="Admin Platform User-Wise Usage & Token Report"
            subtitle={`Aggregated across ${adminAnalytics.total_requests} requests · $${adminAnalytics.total_estimated_cost_usd.toFixed(4)} est. cost`}
            icon={<Users className="h-4 w-4" />}
          />
          <DataTable
            columns={[
              { key: 'email', header: 'User', render: (u) => <span className="font-medium">{u.email}</span> },
              { key: 'req', header: 'Requests', render: (u) => <span className="tabular-nums">{u.requests} ({u.failed_requests} err)</span> },
              { key: 'tok', header: 'Total Tokens', render: (u) => <span className="tabular-nums font-mono text-xs">{u.total_tokens.toLocaleString()}</span> },
              { key: 'cost', header: 'Est. Cost', render: (u) => <span className="tabular-nums font-mono text-xs">${u.estimated_cost_usd.toFixed(4)}</span> },
            ]}
            data={adminAnalytics.user_usage}
            rowKey={(u) => u.user_id}
          />
        </Card>
      )}

      {(liveOverview?.failed_requests_recent?.length ?? 0) > 0 && (
        <Card>
          <CardHeader
            title="Recent Failed AI Requests"
            icon={<AlertTriangle className="h-4 w-4 text-rose-400" />}
          />
          <CardBody className="space-y-2 text-xs">
            {(liveOverview?.failed_requests_recent ?? []).map((f) => (
              <div
                key={f.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2"
              >
                <div>
                  <span className="font-mono font-semibold text-rose-300">{f.model_identifier ?? 'Unknown'}</span>
                  <span className="ml-2 text-[var(--text-muted)]">({f.request_type})</span>
                  <p className="mt-0.5 text-[var(--text-secondary)]">{f.error_summary ?? 'Request failed'}</p>
                </div>
                <span className="text-[11px] text-[var(--text-muted)]">
                  {new Date(f.created_at).toLocaleString()}
                </span>
              </div>
            ))}
          </CardBody>
        </Card>
      )}

      <Card>
        <CardHeader
          title="Provider Test & Error History"
          subtitle="Real latency and sanitized error logs recorded across Playground & Chat"
          icon={<Activity className="h-4 w-4" />}
        />
        <DataTable columns={testColumns} data={testLogs} rowKey={(r) => r.id} />
      </Card>
    </div>
  );
}
