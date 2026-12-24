import { Eye, Lock, Search, Unlock, UserCheck, Users } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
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
  type TableColumn,
} from '../../components/ui';
import { useAppState } from '../../contexts/appStateStore';
import { useToast } from '../../contexts/toastStore';
import { apiClient, ApiClientError } from '../../services/apiClient';

interface AdminUserRow {
  id: string;
  email: string;
  full_name: string | null;
  role: string;
  account_status: string;
  created_at: string;
  last_active_at: string | null;
  plan_slug: string;
  plan_name: string;
  subscription_status: string;
  expires_at: string | null;
  daily_ai_used: number;
  monthly_ai_used: number;
}

interface AdminUsersResponse {
  total: number;
  page: number;
  page_size: number;
  privacy_protected: boolean;
  items: AdminUserRow[];
}

interface AdminUserDetailResponse {
  profile: {
    id: string;
    email: string;
    full_name: string | null;
    role: string;
    account_status: string;
    suspended_reason: string | null;
    created_at: string;
    last_active_at: string | null;
  };
  subscription: {
    plan_slug: string;
    plan_name: string;
    status: string;
    expires_at: string | null;
    is_downgraded_to_free: boolean;
  };
  usage: {
    daily_ai_used: number;
    monthly_ai_used: number;
    recent_usage_logs: Array<{
      id: string;
      model_identifier: string;
      status: string;
      latency_ms: number | null;
      created_at: string;
    }>;
  };
  private_conversations_and_memories_redacted: boolean;
}

export function AdminUsersPage() {
  const { accessToken } = useAppState();
  const { addToast } = useToast();

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [planFilter, setPlanFilter] = useState('all');
  const [sortBy, setSortBy] = useState('created_at');
  const [page, setPage] = useState(1);

  const [data, setData] = useState<AdminUsersResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedUser, setSelectedUser] = useState<AdminUserDetailResponse | null>(null);
  const [assignTarget, setAssignTarget] = useState<AdminUserRow | null>(null);
  const [assignPlanSlug, setAssignPlanSlug] = useState('pro');
  const [extendDays, setExtendDays] = useState('30');
  const [assignNotes, setAssignNotes] = useState('Admin plan update');
  const [submitting, setSubmitting] = useState(false);

  const loadUsers = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        q: query,
        status_filter: statusFilter,
        plan_filter: planFilter,
        sort_by: sortBy,
        page: String(page),
        page_size: '20',
      });
      const res = await apiClient.get<AdminUsersResponse>(`/admin/users?${qs.toString()}`, accessToken);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load user directory.');
    } finally {
      setLoading(false);
    }
  }, [accessToken, query, statusFilter, planFilter, sortBy, page]);

  useEffect(() => {
    if (!accessToken) return;
    let active = true;
    const qs = new URLSearchParams({
      q: query,
      status_filter: statusFilter,
      plan_filter: planFilter,
      sort_by: sortBy,
      page: String(page),
      page_size: '20',
    });
    apiClient
      .get<AdminUsersResponse>(`/admin/users?${qs.toString()}`, accessToken)
      .then((res) => {
        if (!active) return;
        setData(res);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load user directory.');
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [accessToken, query, statusFilter, planFilter, sortBy, page]);

  const openDetail = async (userId: string) => {
    if (!accessToken) return;
    try {
      const detail = await apiClient.get<AdminUserDetailResponse>(`/admin/users/${userId}`, accessToken);
      setSelectedUser(detail);
    } catch (err) {
      addToast({
        title: 'Could not inspect user',
        description: err instanceof Error ? err.message : 'Request failed.',
        type: 'error',
      });
    }
  };

  const toggleSuspension = async (user: AdminUserRow) => {
    if (!accessToken) return;
    try {
      if (user.account_status === 'suspended') {
        await apiClient.post(`/admin/users/${user.id}/reactivate`, {}, accessToken);
        addToast({ title: `Reactivated ${user.email}`, type: 'success' });
      } else {
        await apiClient.post(
          `/admin/users/${user.id}/suspend`,
          { reason: 'Suspended by administrator from User Management.' },
          accessToken,
        );
        addToast({ title: `Suspended ${user.email}`, type: 'warning' });
      }
      await loadUsers();
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Status update failed.';
      addToast({ title: 'Action failed', description: msg, type: 'error' });
    }
  };

  const submitPlanAssignment = async () => {
    if (!accessToken || !assignTarget) return;
    setSubmitting(true);
    try {
      const daysNum = Number(extendDays);
      await apiClient.post(
        `/admin/users/${assignTarget.id}/subscription`,
        {
          plan_slug: assignPlanSlug,
          extend_days: Number.isFinite(daysNum) && daysNum > 0 ? daysNum : undefined,
          notes: assignNotes,
        },
        accessToken,
      );
      addToast({
        title: 'Subscription updated',
        description: `Assigned ${assignPlanSlug} plan to ${assignTarget.email}.`,
        type: 'success',
      });
      setAssignTarget(null);
      await loadUsers();
    } catch (err) {
      addToast({
        title: 'Subscription update failed',
        description: err instanceof Error ? err.message : 'Request failed.',
        type: 'error',
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (loading && !data) {
    return <LoadingState label="Loading user directory..." />;
  }

  const columns: TableColumn<AdminUserRow>[] = [
    {
      key: 'user',
      header: 'User',
      render: (row) => (
        <div>
          <p className="font-medium text-[var(--text-primary)]">{row.email}</p>
          <p className="text-xs text-[var(--text-muted)]">
            {row.full_name || 'No display name'} • Role: {row.role}
          </p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Account',
      render: (row) => (
        <Badge variant={row.account_status === 'active' ? 'success' : 'danger'}>{row.account_status}</Badge>
      ),
    },
    {
      key: 'plan',
      header: 'Subscription',
      render: (row) => (
        <div className="space-y-1">
          <Badge variant={row.plan_slug === 'free' ? 'default' : 'violet'}>
            {row.plan_name} ({row.subscription_status})
          </Badge>
          {row.expires_at && (
            <p className="text-[11px] text-[var(--text-muted)]">
              Exp: {new Date(row.expires_at).toLocaleDateString()}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'usage',
      header: 'AI Usage',
      render: (row) => (
        <span className="font-mono text-xs text-[var(--text-secondary)]">
          {row.daily_ai_used} today / {row.monthly_ai_used} mo
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (row) => (
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" icon={<Eye className="h-3.5 w-3.5" />} onClick={() => void openDetail(row.id)}>
            Inspect
          </Button>
          <Button
            variant="secondary"
            size="sm"
            icon={<UserCheck className="h-3.5 w-3.5" />}
            onClick={() => {
              setAssignTarget(row);
              setAssignPlanSlug(row.plan_slug || 'pro');
              setExtendDays('30');
            }}
          >
            Plan
          </Button>
          <Button
            variant={row.account_status === 'suspended' ? 'outline' : 'danger'}
            size="sm"
            icon={row.account_status === 'suspended' ? <Unlock className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
            onClick={() => void toggleSuspension(row)}
          >
            {row.account_status === 'suspended' ? 'Reactivate' : 'Suspend'}
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[var(--text-primary)]">User Management</h2>
          <p className="text-xs text-[var(--text-muted)]">
            Search, filter, assign/extend plans, and suspend accounts. Private user chats & memories stay redacted.
          </p>
        </div>
        <Badge variant="violet">Total: {data?.total ?? 0} Users</Badge>
      </div>

      {error && <ErrorBanner title="Failed to load user directory" message={error} />}

      <Card>
        <CardHeader
          title="Filter & Search Users"
          icon={<Users className="h-4 w-4" />}
        />
        <CardBody>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="relative">
              <Input
                label="Search Email or Name"
                placeholder="Search user..."
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
              />
            </div>
            <Select
              label="Account Status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="all">All Statuses</option>
              <option value="active">Active</option>
              <option value="suspended">Suspended</option>
            </Select>
            <Select
              label="Effective Plan"
              value={planFilter}
              onChange={(e) => {
                setPlanFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="all">All Plans</option>
              <option value="free">Free</option>
              <option value="pro">Pro</option>
              <option value="premium">Premium</option>
            </Select>
            <Select label="Sort By" value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
              <option value="created_at">Newest Registered</option>
              <option value="email">Email A-Z</option>
            </Select>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardBody className="p-0">
          <DataTable
            columns={columns}
            data={data?.items ?? []}
            rowKey={(row) => row.id}
            emptyTitle="No matching users found"
            emptyDescription="Adjust your search query or filters."
          />
          {data && data.total > data.page_size && (
            <div className="flex items-center justify-between border-t border-[var(--border-subtle)] px-4 py-3 text-xs">
              <span className="text-[var(--text-muted)]">
                Page {data.page} of {Math.max(1, Math.ceil(data.total / data.page_size))}
              </span>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page * data.page_size >= data.total}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </CardBody>
      </Card>

      <Modal
        open={Boolean(selectedUser)}
        onClose={() => setSelectedUser(null)}
        title={`User Account: ${selectedUser?.profile.email ?? ''}`}
        subtitle="Privacy guard active: personal conversations & memories are excluded."
        size="lg"
      >
        {selectedUser && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 p-3.5">
              <div>
                <p className="text-[var(--text-muted)]">Account Status</p>
                <p className="font-semibold text-[var(--text-primary)]">{selectedUser.profile.account_status}</p>
              </div>
              <div>
                <p className="text-[var(--text-muted)]">Effective Plan</p>
                <p className="font-semibold text-[var(--text-primary)]">
                  {selectedUser.subscription.plan_name} ({selectedUser.subscription.status})
                </p>
              </div>
              <div>
                <p className="text-[var(--text-muted)]">Registered</p>
                <p className="font-mono">{new Date(selectedUser.profile.created_at).toLocaleString()}</p>
              </div>
              <div>
                <p className="text-[var(--text-muted)]">Usage Counters</p>
                <p className="font-mono">
                  {selectedUser.usage.daily_ai_used} daily / {selectedUser.usage.monthly_ai_used} monthly
                </p>
              </div>
            </div>
            <div>
              <p className="mb-2 font-semibold text-[var(--text-secondary)]">Recent AI Request Metadata</p>
              {selectedUser.usage.recent_usage_logs.length === 0 ? (
                <p className="text-[var(--text-muted)]">No usage logs recorded.</p>
              ) : (
                <div className="space-y-1.5">
                  {selectedUser.usage.recent_usage_logs.map((u) => (
                    <div
                      key={u.id}
                      className="flex items-center justify-between rounded-lg border border-[var(--border-subtle)] px-3 py-2"
                    >
                      <span className="font-mono">{u.model_identifier}</span>
                      <div className="flex items-center gap-2">
                        <Badge variant={u.status === 'success' ? 'success' : 'danger'}>{u.status}</Badge>
                        {u.latency_ms !== null && <span>{u.latency_ms}ms</span>}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-emerald-300">
              <Search className="h-3.5 w-3.5 shrink-0" />
              <span>Private conversations & user memories remain strictly inaccessible from Admin APIs.</span>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(assignTarget)}
        onClose={() => setAssignTarget(null)}
        title={`Manage Plan: ${assignTarget?.email ?? ''}`}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setAssignTarget(null)}>
              Cancel
            </Button>
            <Button loading={submitting} onClick={() => void submitPlanAssignment()}>
              Apply Subscription
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <Select label="Target Plan" value={assignPlanSlug} onChange={(e) => setAssignPlanSlug(e.target.value)}>
            <option value="free">Free</option>
            <option value="pro">Pro</option>
            <option value="premium">Premium</option>
          </Select>
          <Input
            label="Term Duration (Days)"
            type="number"
            min="1"
            max="3650"
            value={extendDays}
            onChange={(e) => setExtendDays(e.target.value)}
            hint="Number of days from now before UTC expiry (triggers Free fallback if unpaid)."
          />
          <Input label="Audit Notes" value={assignNotes} onChange={(e) => setAssignNotes(e.target.value)} />
        </div>
      </Modal>
    </div>
  );
}
