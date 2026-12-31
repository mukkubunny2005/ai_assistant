import { BarChart3, RefreshCw, ShieldCheck } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import aiIntelArt from '../../assets/images/ai_assistant_hero.jpg';
import { Badge, Button, Card, CardBody, CardHeader, DataTable, ErrorBanner, Input, LoadingState, type TableColumn } from '../../components/ui';
import { useAppState } from '../../contexts/appStateStore';
import { apiClient } from '../../services/apiClient';

interface ModelCohortRow {
  model_identifier: string;
  request_count: number;
  avg_latency_ms: number | null;
  total_tokens: number;
}

interface CohortResponse {
  min_cohort_threshold: number;
  total_users: number;
  total_requests: number;
  suppressed_small_cohorts: number;
  models: ModelCohortRow[];
}

export function AdminAnalyticsPage() {
  const { accessToken } = useAppState();
  const [minCohort, setMinCohort] = useState(5);
  const [data, setData] = useState<CohortResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    try {
      setData(await apiClient.get<CohortResponse>(`/admin/analytics/cohorts?min_cohort=${minCohort}`, accessToken));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load cohort analytics.');
    } finally {
      setLoading(false);
    }
  }, [accessToken, minCohort]);

  useEffect(() => { load(); }, [load]);

  if (loading) return <LoadingState label="Aggregating cohort-protected analytics..." />;
  if (error) return <ErrorBanner title="Analytics Error" message={error} />;

  const maxReq = Math.max(1, ...(data?.models ?? []).map((m) => m.request_count));
  const cols: TableColumn<ModelCohortRow>[] = [
    { key: 'm', header: 'Model Identifier', render: (r) => <span className="font-mono text-xs">{r.model_identifier}</span> },
    { key: 'c', header: 'Requests', render: (r) => <span className="tabular-nums font-semibold">{r.request_count}</span> },
    { key: 'l', header: 'Avg Latency', render: (r) => (r.avg_latency_ms != null ? `${r.avg_latency_ms} ms` : '—') },
    { key: 't', header: 'Tokens Reported', render: (r) => <span className="tabular-nums">{r.total_tokens.toLocaleString()}</span> },
  ];

  return (
    <div className="animate-fade-in space-y-6">
      <div className="relative overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[#08051B] p-6 text-white">
        <img src={aiIntelArt} alt="AI Analytics Core" className="absolute inset-0 h-full w-full object-cover opacity-35" />
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-violet-300">
              <BarChart3 className="h-4 w-4" />
              Analytics &amp; Reports
            </div>
            <h2 className="mt-1 text-xl font-bold">Aggregate Model Usage &amp; Cohort Privacy</h2>
            <p className="mt-1 text-xs text-violet-100/80">
              Minimum cohort thresholds suppress tiny groups so individuals can never be singled out.
            </p>
          </div>
          <div className="flex items-end gap-2">
            <div className="w-28">
              <Input
                id="min-cohort"
                type="number"
                min={1}
                max={100}
                label="Min Cohort"
                value={String(minCohort)}
                onChange={(e) => setMinCohort(Math.max(1, Number(e.target.value) || 5))}
              />
            </div>
            <Button size="sm" icon={<RefreshCw className="h-3.5 w-3.5" />} onClick={load}>Apply</Button>
          </div>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card><CardBody className="p-4"><p className="text-xs text-[var(--text-muted)]">Total Users</p><p className="tabular-nums mt-1 text-2xl font-bold">{data?.total_users ?? 0}</p></CardBody></Card>
        <Card><CardBody className="p-4"><p className="text-xs text-[var(--text-muted)]">Aggregate Requests</p><p className="tabular-nums mt-1 text-2xl font-bold">{data?.total_requests ?? 0}</p></CardBody></Card>
        <Card><CardBody className="p-4"><p className="text-xs text-[var(--text-muted)]">Suppressed Small Cohorts</p><div className="mt-1 flex items-center gap-2"><span className="tabular-nums text-2xl font-bold">{data?.suppressed_small_cohorts ?? 0}</span><Badge variant="success"><ShieldCheck className="mr-1 h-3 w-3" />k ≥ {data?.min_cohort_threshold}</Badge></div></CardBody></Card>
      </div>

      {(data?.models ?? []).length > 0 && (
        <Card>
          <CardHeader title="Model Volume Distribution" subtitle="Relative request counts across active models" />
          <CardBody className="space-y-3">
            {(data?.models ?? []).map((m) => (
              <div key={m.model_identifier} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="font-mono text-[var(--text-secondary)]">{m.model_identifier}</span>
                  <span className="tabular-nums text-[var(--text-muted)]">{m.request_count} reqs</span>
                </div>
                <div className="h-2.5 overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-violet-500 to-cyan-400"
                    style={{ width: `${Math.max(4, (m.request_count / maxReq) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </CardBody>
        </Card>
      )}

      <Card>
        <CardHeader title="Model Breakdown Table" subtitle="Aggregate operational totals only — zero prompt content" />
        <CardBody>
          <DataTable columns={cols} data={data?.models ?? []} rowKey={(r) => r.model_identifier} emptyTitle="No cohorts meet the configured privacy threshold yet." />
        </CardBody>
      </Card>
    </div>
  );
}
