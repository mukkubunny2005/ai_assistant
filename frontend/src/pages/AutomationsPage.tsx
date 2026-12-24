import { Play, Plus, RefreshCw, ShieldAlert, ShieldCheck, Trash2, Workflow } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  DataTable,
  EmptyState,
  Input,
  LoadingState,
  Modal,
  Select,
  Switch,
  Textarea,
  type TableColumn,
} from '../components/ui';
import { useAppState } from '../contexts/appStateStore';
import { useToast } from '../contexts/toastStore';
import { apiClient } from '../services/apiClient';
import type { AutomationLog, AutomationRule } from '../types/domain';

export function AutomationsPage() {
  const {
    automations,
    automationLogs,
    setAutomationLogs,
    isLoadingData,
    accessToken,
    refreshBackendState,
  } = useAppState();
  const { addToast } = useToast();

  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [triggerType, setTriggerType] = useState<AutomationRule['triggerType']>('schedule');
  const [triggerSummary, setTriggerSummary] = useState('Daily at 09:00');
  const [actionType, setActionType] = useState<AutomationRule['actionType']>('health_check');
  const [requiresAuthorization, setRequiresAuthorization] = useState(true);

  if (isLoadingData) {
    return <LoadingState label="Loading automations..." />;
  }

  const handleCreateRule = async (e: FormEvent) => {
    e.preventDefault();
    if (!accessToken) {
      addToast({ title: 'Authentication required', type: 'error' });
      return;
    }
    if (!name.trim()) {
      addToast({ title: 'Rule name is required', type: 'error' });
      return;
    }

    try {
      await apiClient.post(
        '/automations',
        {
          name: name.trim(),
          description: description.trim() || 'Authorized workflow rule.',
          trigger_type: triggerType,
          trigger_config: { summary: triggerSummary },
          action_type: actionType,
          action_config: {},
          requires_authorization: requiresAuthorization,
        },
        accessToken,
      );
      await refreshBackendState();
      setModalOpen(false);
      setName('');
      setDescription('');
      addToast({ title: 'Automation rule saved', type: 'success' });
    } catch (err) {
      addToast({
        title: 'Failed to create rule',
        description: err instanceof Error ? err.message : 'Backend error',
        type: 'error',
      });
    }
  };

  const handleRunAttempt = async (rule: AutomationRule) => {
    if (!accessToken) return;
    if (rule.requiresAuthorization && !rule.isAuthorized) {
      addToast({
        title: 'Explicit Authorization Required',
        description: 'Authorize this rule before running or enabling it.',
        type: 'error',
      });
      return;
    }

    try {
      const res = await apiClient.post<{
        id: string;
        automation_id: string;
        status: AutomationLog['status'];
        started_at: string;
        summary: string;
        error_details?: string;
      }>(`/automations/${rule.id}/run`, {}, accessToken);
      setAutomationLogs((prev) => [
        {
          id: res.id,
          automationId: res.automation_id,
          automationName: rule.name,
          status: res.status,
          startedAt: res.started_at,
          summary: res.summary,
          errorDetails: res.error_details,
        },
        ...prev,
      ]);
      await refreshBackendState();
      addToast({ title: 'Automation executed', description: res.summary, type: 'success' });
    } catch (err) {
      addToast({
        title: 'Automation run failed',
        description: err instanceof Error ? err.message : 'Backend error',
        type: 'error',
      });
    }
  };

  const logColumns: TableColumn<AutomationLog>[] = [
    {
      key: 'name',
      header: 'Automation',
      render: (row) => <span className="font-medium text-[var(--text-primary)]">{row.automationName}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => (
        <Badge
          variant={
            row.status === 'success'
              ? 'success'
              : row.status === 'failed'
                ? 'danger'
                : 'warning'
          }
        >
          {row.status}
        </Badge>
      ),
    },
    {
      key: 'summary',
      header: 'Summary / Failure Details',
      render: (row) => (
        <span className="text-xs text-[var(--text-secondary)]">
          {row.summary} {row.errorDetails ?? ''}
        </span>
      ),
    },
    {
      key: 'retry',
      header: 'Safe Retry',
      render: (row) => (
        <Button
          size="sm"
          variant="ghost"
          icon={<RefreshCw className="h-3.5 w-3.5" />}
          onClick={() => {
            const target = automations.find((a) => a.id === row.automationId);
            if (target) void handleRunAttempt(target);
          }}
        >
          Retry
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
          <ShieldCheck className="h-4 w-4 text-emerald-400" />
          <span>Sensitive actions require explicit user authorization before activation.</span>
        </div>
        <Button icon={<Plus className="h-4 w-4" />} onClick={() => setModalOpen(true)}>
          Create Automation Rule
        </Button>
      </div>

      {automations.length === 0 ? (
        <EmptyState
          title="No Automation Rules Yet"
          description="Create safe, explicitly authorized workflow rules for health checks, task summaries, or reports."
          action={<Button onClick={() => setModalOpen(true)}>Create Automation Rule</Button>}
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {automations.map((rule) => (
            <Card key={rule.id}>
              <CardHeader
                title={rule.name}
                subtitle={rule.description}
                icon={<Workflow className="h-4 w-4" />}
                action={
                  <Switch
                    checked={rule.isEnabled}
                    disabled={rule.requiresAuthorization && !rule.isAuthorized}
                    onChange={async (enabled) => {
                      if (!accessToken) return;
                      await apiClient.patch(`/automations/${rule.id}`, { is_enabled: enabled }, accessToken);
                      await refreshBackendState();
                    }}
                  />
                }
              />
              <CardBody className="space-y-3 text-xs">
                <div className="space-y-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/45 p-3">
                  <div>
                    <span className="text-[var(--text-muted)]">Trigger:</span> {rule.triggerSummary}
                  </div>
                  <div>
                    <span className="text-[var(--text-muted)]">Action:</span> {rule.actionSummary}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {rule.requiresAuthorization ? (
                      <Badge variant={rule.isAuthorized ? 'success' : 'warning'}>
                        {rule.isAuthorized ? 'User Authorized' : 'Authorization Required'}
                      </Badge>
                    ) : (
                      <Badge variant="default">Standard Safe Rule</Badge>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    {rule.requiresAuthorization && (
                      <Button
                        size="sm"
                        variant="secondary"
                        icon={<ShieldAlert className="h-3.5 w-3.5" />}
                        onClick={async () => {
                          if (!accessToken) return;
                          await apiClient.patch(
                            `/automations/${rule.id}`,
                            { is_authorized: !rule.isAuthorized },
                            accessToken,
                          );
                          await refreshBackendState();
                        }}
                      >
                        {rule.isAuthorized ? 'Revoke Auth' : 'Authorize'}
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="outline"
                      icon={<Play className="h-3.5 w-3.5" />}
                      onClick={() => handleRunAttempt(rule)}
                    >
                      Run Now
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label="Delete automation"
                      onClick={async () => {
                        if (!accessToken) return;
                        await apiClient.del(`/automations/${rule.id}`, accessToken);
                        await refreshBackendState();
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-rose-400" />
                    </Button>
                  </div>
                </div>
              </CardBody>
            </Card>
          ))}
        </div>
      )}

      <Card>
        <CardHeader title="Execution History" subtitle="Automation run status, failures, and safe retries" />
        <DataTable columns={logColumns} data={automationLogs} rowKey={(r) => r.id} />
      </Card>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Create Automation Rule">
        <form onSubmit={handleCreateRule} className="space-y-4">
          <Input
            id="auto-name"
            label="Rule Name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Daily Provider Check"
          />
          <Textarea
            id="auto-desc"
            label="Description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={2}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <Select
              id="auto-trigger"
              label="Trigger"
              value={triggerType}
              onChange={(e) => setTriggerType(e.target.value as AutomationRule['triggerType'])}
            >
              <option value="schedule">Schedule</option>
              <option value="provider_error">Provider Error Event</option>
              <option value="task_due">Task Due</option>
              <option value="manual">Manual Trigger</option>
            </Select>
            <Select
              id="auto-action"
              label="Authorized Action"
              value={actionType}
              onChange={(e) => setActionType(e.target.value as AutomationRule['actionType'])}
            >
              <option value="health_check">Provider Health Check</option>
              <option value="notify">Send Notification</option>
              <option value="summarize_tasks">Summarize Pending Tasks</option>
              <option value="export_report">Prepare Safe Report</option>
            </Select>
          </div>
          <Input
            id="auto-sched"
            label="Schedule / Trigger Condition"
            value={triggerSummary}
            onChange={(e) => setTriggerSummary(e.target.value)}
          />
          <Switch
            checked={requiresAuthorization}
            onChange={setRequiresAuthorization}
            label="Require Explicit User Authorization"
            description="Prevents execution until explicitly authorized by account owner."
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Create Rule</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
