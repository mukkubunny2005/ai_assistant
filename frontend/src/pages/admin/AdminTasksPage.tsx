import { Cpu, Layers, RefreshCw, ShieldCheck } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import fileArt from '../../assets/images/file_analysis.jpg';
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
import { apiClient } from '../../services/apiClient';

interface WorkerRow { id: string; worker_name: string; queue_name: string; status: string; active_jobs: number; last_heartbeat_at: string; }
interface BgTaskRow { id: string; task_type: string; queue_name: string; status: string; attempts: number; duration_ms: number | null; error_category: string | null; created_at: string; }
interface OpaqueFileTask { opaque_task_ref: string; mime_category: string; size_band: string; status: string; duration_ms: number | null; error_category: string | null; deleted_at: string | null; created_at: string; }

interface TasksOverview { workers: WorkerRow[]; background_tasks: BgTaskRow[]; opaque_file_tasks: OpaqueFileTask[]; }

export function AdminTasksPage() {
  const { accessToken } = useAppState();
  const [data, setData] = useState<TasksOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    try {
      setData(await apiClient.get<TasksOverview>('/admin/tasks/overview', accessToken));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load task queues.');
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => { load(); }, [load]);

  if (loading) return <LoadingState label="Loading workers & opaque task queues..." />;
  if (error) return <ErrorBanner title="Tasks Overview Error" message={error} />;

  const fileCols: TableColumn<OpaqueFileTask>[] = [
    { key: 'ref', header: 'Opaque Ref', render: (r) => <span className="font-mono text-xs">{r.opaque_task_ref}</span> },
    { key: 'cat', header: 'Category', render: (r) => <Badge variant="violet">{r.mime_category}</Badge> },
    { key: 'band', header: 'Size Band', render: (r) => r.size_band },
    { key: 'st', header: 'Status', render: (r) => <Badge variant={r.status === 'deleted' ? 'success' : 'warning'}>{r.status}</Badge> },
    { key: 'dur', header: 'Duration', render: (r) => (r.duration_ms != null ? `${r.duration_ms} ms` : '—') },
    { key: 'del', header: 'Cleanup', render: (r) => (r.deleted_at ? 'Verified Deleted' : 'Pending Retention') },
  ];

  const bgCols: TableColumn<BgTaskRow>[] = [
    { key: 'type', header: 'Task Type', render: (r) => r.task_type },
    { key: 'q', header: 'Queue', render: (r) => r.queue_name },
    { key: 'st', header: 'Status', render: (r) => <Badge variant={r.status === 'completed' ? 'success' : 'default'}>{r.status}</Badge> },
    { key: 'att', header: 'Retries', render: (r) => String(r.attempts) },
    { key: 'err', header: 'Error Category', render: (r) => r.error_category ?? '—' },
  ];

  return (
    <div className="animate-fade-in space-y-6">
      <div className="relative overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[#08051B] p-6 text-white">
        <img src={fileArt} alt="Opaque Task Processing" className="absolute inset-0 h-full w-full object-cover opacity-30" />
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-violet-300">
              <Layers className="h-4 w-4" />
              Tasks &amp; Automation
            </div>
            <h2 className="mt-1 text-xl font-bold">Background Queues &amp; Opaque File Processing</h2>
            <p className="mt-1 text-xs text-violet-100/80">
              Shows task status, retries, and cleanup verification only — never file names, paths, URLs, or contents.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="success"><ShieldCheck className="mr-1 h-3 w-3" />Zero Filename Exposure</Badge>
            <Button size="sm" variant="secondary" icon={<RefreshCw className="h-3.5 w-3.5" />} onClick={load}>Refresh</Button>
          </div>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        {(data?.workers ?? []).map((w) => (
          <Card key={w.id}>
            <CardBody className="space-y-2 p-4">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 font-semibold"><Cpu className="h-4 w-4 text-[var(--accent-neon)]" />{w.worker_name}</span>
                <Badge variant={w.status === 'idle' || w.status === 'running' ? 'success' : 'warning'}>{w.status}</Badge>
              </div>
              <p className="text-xs text-[var(--text-muted)]">Queue: {w.queue_name} · Active jobs: {w.active_jobs}</p>
            </CardBody>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader title="Opaque File Processing Metadata" subtitle="Strictly anonymized task refs and size bands" />
        <CardBody>
          <DataTable columns={fileCols} data={data?.opaque_file_tasks ?? []} rowKey={(r) => r.opaque_task_ref} emptyTitle="No file processing tasks recorded yet." />
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Background Job Queue" subtitle="System retries, durations, and sanitized error categories" />
        <CardBody>
          <DataTable columns={bgCols} data={data?.background_tasks ?? []} rowKey={(r) => r.id} emptyTitle="No background jobs queued." />
        </CardBody>
      </Card>
    </div>
  );
}
