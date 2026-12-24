import { Activity, BarChart3, Clock, Cpu, MessageSquare } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Badge, Card, CardBody, CardHeader, DataTable, LoadingState, type TableColumn } from '../components/ui';
import { useAppState } from '../contexts/appStateStore';
import { apiClient } from '../services/apiClient';
import type { ProviderTestLog } from '../types/domain';

interface LiveAnalyticsOverview {
  conversations_count: number;
  messages_count: number;
  provider_reported_messages: number;
  average_chat_latency_ms: number | null;
  test_history_count: number;
  error_history_count: number;
}

export function AnalyticsPage() {
  const { conversations, providers, models, tasks, testLogs, isLiveMode, isLoadingData, accessToken } =
    useAppState();
  const [liveOverview, setLiveOverview] = useState<LiveAnalyticsOverview | null>(null);

  useEffect(() => {
    if (!isLiveMode || !accessToken) return;
    let active = true;
    apiClient
      .get<LiveAnalyticsOverview>('/analytics/overview', accessToken)
      .then((res) => {
        if (active) setLiveOverview(res);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [isLiveMode, accessToken]);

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

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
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
              <span>Provider-Reported Messages</span>
              <Badge variant={liveOverview?.provider_reported_messages ? 'success' : 'default'}>
                {liveOverview?.provider_reported_messages ? 'Reported' : 'None Yet'}
              </Badge>
            </div>
            <div className="tabular-nums text-2xl font-bold text-[var(--text-primary)]">
              {liveOverview?.provider_reported_messages ?? 0}
            </div>
            <div className="text-xs text-[var(--text-muted)]">
              Incremented only when upstream API returns usage metadata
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
          <CardHeader title="Model Usage Breakdown" icon={<Cpu className="h-4 w-4" />} />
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
