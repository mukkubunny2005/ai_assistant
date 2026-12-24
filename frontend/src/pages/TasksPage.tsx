import { Calendar, CheckCircle2, Clock, Edit3, Plus, ShieldCheck, Trash2, XCircle } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  Input,
  LoadingState,
  Modal,
  Select,
  Textarea,
} from '../components/ui';
import { useAppState } from '../contexts/appStateStore';
import { useToast } from '../contexts/toastStore';
import { apiClient } from '../services/apiClient';
import type { TaskItem, TaskPriority, TaskStatus } from '../types/domain';

export function TasksPage() {
  const { tasks, userSettings, setUserSettings, isLoadingData, accessToken, refreshBackendState } =
    useAppState();
  const { addToast } = useToast();

  const [activeTab, setActiveTab] = useState<'pending' | 'finished'>('pending');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);
  const [detailTask, setDetailTask] = useState<TaskItem | null>(null);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [status, setStatus] = useState<TaskStatus>('pending');
  const [dueAt, setDueAt] = useState('');
  const [scheduledFor, setScheduledFor] = useState('');

  if (isLoadingData) {
    return <LoadingState label="Loading tasks..." />;
  }

  const pendingTasks = tasks.filter((t) => t.status !== 'completed' && t.status !== 'cancelled');
  const finishedTasks = tasks.filter((t) => t.status === 'completed' || t.status === 'cancelled');
  const currentList = (activeTab === 'pending' ? pendingTasks : finishedTasks).filter(
    (t) => statusFilter === 'all' || t.status === statusFilter,
  );

  const openCreate = () => {
    setEditingTask(null);
    setTitle('');
    setDescription('');
    setPriority('medium');
    setStatus('pending');
    setDueAt('');
    setScheduledFor('');
    setModalOpen(true);
  };

  const openEdit = (task: TaskItem) => {
    setEditingTask(task);
    setTitle(task.title);
    setDescription(task.description);
    setPriority(task.priority);
    setStatus(task.status);
    setDueAt(task.dueAt ? task.dueAt.slice(0, 16) : '');
    setScheduledFor(task.scheduledFor ? task.scheduledFor.slice(0, 16) : '');
    setModalOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!accessToken) {
      addToast({ title: 'Authentication required', type: 'error' });
      return;
    }
    if (!title.trim()) {
      addToast({ title: 'Task title is required', type: 'error' });
      return;
    }

    const nextStatus: TaskStatus = scheduledFor && status === 'pending' ? 'scheduled' : status;

    try {
      const body = {
        title: title.trim(),
        description: description.trim(),
        priority,
        status: nextStatus,
        due_at: dueAt ? new Date(dueAt).toISOString() : null,
        scheduled_for: scheduledFor ? new Date(scheduledFor).toISOString() : null,
      };
      if (editingTask) {
        await apiClient.patch(`/tasks/${editingTask.id}`, body, accessToken);
      } else {
        await apiClient.post('/tasks', body, accessToken);
      }
      await refreshBackendState();
      setModalOpen(false);
      addToast({ title: editingTask ? 'Task updated' : 'Task created', type: 'success' });
    } catch (err) {
      addToast({
        title: 'Failed to save task',
        description: err instanceof Error ? err.message : 'Backend error',
        type: 'error',
      });
    }
  };

  const updateTaskStatus = async (id: string, nextStatus: TaskStatus) => {
    if (!accessToken) return;
    const endpoint =
      nextStatus === 'completed'
        ? `/tasks/${id}/complete`
        : nextStatus === 'cancelled'
          ? `/tasks/${id}/cancel`
          : `/tasks/${id}`;
    if (endpoint.endsWith('/complete') || endpoint.endsWith('/cancel')) {
      await apiClient.post(endpoint, {}, accessToken);
    } else {
      await apiClient.patch(endpoint, { status: nextStatus }, accessToken);
    }
    await refreshBackendState();
    addToast({ title: `Task marked ${nextStatus}`, type: 'success' });
  };

  const deleteTask = async (id: string) => {
    if (!accessToken) return;
    await apiClient.del(`/tasks/${id}`, accessToken);
    await refreshBackendState();
    addToast({ title: 'Task deleted', type: 'warning' });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant={activeTab === 'pending' ? 'primary' : 'secondary'}
            size="sm"
            onClick={() => {
              setActiveTab('pending');
              setStatusFilter('all');
            }}
          >
            Pending Tasks ({pendingTasks.length})
          </Button>
          <Button
            variant={activeTab === 'finished' ? 'primary' : 'secondary'}
            size="sm"
            onClick={() => {
              setActiveTab('finished');
              setStatusFilter('all');
            }}
          >
            Finished & History ({finishedTasks.length})
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select
            aria-label="Filter tasks by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-auto py-1.5 text-xs"
          >
            <option value="all">All Statuses</option>
            {activeTab === 'pending' ? (
              <>
                <option value="pending">Pending</option>
                <option value="in_progress">In Progress</option>
                <option value="scheduled">Scheduled</option>
              </>
            ) : (
              <>
                <option value="completed">Completed</option>
                <option value="cancelled">Cancelled</option>
              </>
            )}
          </Select>
          <Button icon={<Plus className="h-4 w-4" />} onClick={openCreate}>
            Create Task
          </Button>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardBody className="flex flex-wrap items-center justify-between gap-3 py-3.5 text-xs">
            <div>
              <div className="font-medium text-[var(--text-primary)]">Finished-Task Retention</div>
              <div className="text-[var(--text-muted)]">
                Auto-archive finished tasks after configured days
              </div>
            </div>
            <Select
              aria-label="Finished task retention"
              value={String(userSettings.finishedTaskRetentionDays)}
              onChange={async (e) => {
                const days = Number(e.target.value);
                setUserSettings((prev) => ({ ...prev, finishedTaskRetentionDays: days }));
                if (accessToken) {
                  await apiClient.patch('/settings', { finished_task_retention_days: days }, accessToken);
                }
              }}
              className="w-auto py-1.5 text-xs"
            >
              <option value="7">7 days</option>
              <option value="30">30 days</option>
              <option value="90">90 days</option>
              <option value="365">365 days</option>
            </Select>
          </CardBody>
        </Card>

        <Card>
          <CardBody className="flex items-center gap-3 py-3.5 text-xs">
            <ShieldCheck className="h-5 w-5 shrink-0 text-emerald-400" />
            <div>
              <div className="font-medium text-[var(--text-primary)]">Safe Execution Policy</div>
              <div className="text-[var(--text-muted)]">
                Tasks manage AI Controller workflows only — unsafe or unauthorized system commands are blocked.
              </div>
            </div>
          </CardBody>
        </Card>
      </div>

      {currentList.length === 0 ? (
        <EmptyState
          title={`No ${activeTab} tasks`}
          description={
            activeTab === 'pending'
              ? 'Create or schedule a new task to track upcoming work.'
              : 'Completed and cancelled tasks appear here.'
          }
          action={
            activeTab === 'pending' ? (
              <Button onClick={openCreate}>Create Task</Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-3">
          {currentList.map((task) => (
            <Card key={task.id}>
              <CardHeader
                title={task.title}
                subtitle={task.description || 'No description'}
                action={
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge
                      variant={
                        task.priority === 'high'
                          ? 'danger'
                          : task.priority === 'medium'
                            ? 'warning'
                            : 'default'
                      }
                    >
                      {task.priority}
                    </Badge>
                    <Badge
                      variant={
                        task.status === 'completed'
                          ? 'success'
                          : task.status === 'cancelled'
                            ? 'danger'
                            : task.status === 'scheduled'
                              ? 'info'
                              : 'violet'
                      }
                    >
                      {task.status}
                    </Badge>
                  </div>
                }
              />
              <CardBody className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs">
                <div className="flex flex-wrap items-center gap-4 text-[var(--text-muted)]">
                  {task.dueAt && (
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="h-3.5 w-3.5" /> Due: {new Date(task.dueAt).toLocaleString()}
                    </span>
                  )}
                  {task.scheduledFor && (
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" /> Scheduled:{' '}
                      {new Date(task.scheduledFor).toLocaleString()}
                    </span>
                  )}
                  {task.completedAt && (
                    <span>Finished: {new Date(task.completedAt).toLocaleString()}</span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <Button size="sm" variant="ghost" onClick={() => setDetailTask(task)}>
                    Details
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<Edit3 className="h-3.5 w-3.5" />}
                    onClick={() => openEdit(task)}
                  >
                    Edit
                  </Button>
                  {activeTab === 'pending' && (
                    <>
                      <Button
                        size="sm"
                        variant="secondary"
                        icon={<CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />}
                        onClick={() => updateTaskStatus(task.id, 'completed')}
                      >
                        Complete
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        icon={<XCircle className="h-3.5 w-3.5 text-amber-400" />}
                        onClick={() => updateTaskStatus(task.id, 'cancelled')}
                      >
                        Cancel
                      </Button>
                    </>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label="Delete task"
                    onClick={() => deleteTask(task.id)}
                  >
                    <Trash2 className="h-3.5 w-3.5 text-rose-400" />
                  </Button>
                </div>
              </CardBody>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingTask ? 'Edit Task' : 'Create / Schedule Task'}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <Input
            id="task-title"
            label="Task Title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Describe task..."
          />
          <Textarea
            id="task-desc"
            label="Description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={3}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <Select
              id="task-prio"
              label="Priority"
              value={priority}
              onChange={(e) => setPriority(e.target.value as TaskPriority)}
            >
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
            </Select>
            <Select
              id="task-status"
              label="Status"
              value={status}
              onChange={(e) => setStatus(e.target.value as TaskStatus)}
            >
              <option value="pending">Pending</option>
              <option value="in_progress">In Progress</option>
              <option value="scheduled">Scheduled</option>
              <option value="completed">Completed</option>
              <option value="cancelled">Cancelled</option>
            </Select>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              id="task-due"
              type="datetime-local"
              label="Due Date"
              value={dueAt}
              onChange={(e) => setDueAt(e.target.value)}
            />
            <Input
              id="task-sched"
              type="datetime-local"
              label="Schedule Execution"
              value={scheduledFor}
              onChange={(e) => setScheduledFor(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">{editingTask ? 'Save Task' : 'Create Task'}</Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(detailTask)}
        onClose={() => setDetailTask(null)}
        title={detailTask?.title ?? 'Task Details'}
      >
        {detailTask && (
          <div className="space-y-2 text-xs">
            <p className="text-[var(--text-secondary)]">{detailTask.description || 'No description.'}</p>
            <div className="space-y-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/50 p-3">
              <div>Status: {detailTask.status}</div>
              <div>Priority: {detailTask.priority}</div>
              <div>Created: {new Date(detailTask.createdAt).toLocaleString()}</div>
              <div>Due: {detailTask.dueAt ?? 'Not set'}</div>
              <div>Scheduled: {detailTask.scheduledFor ?? 'Not scheduled'}</div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
