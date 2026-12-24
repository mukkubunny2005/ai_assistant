import { Brain, Edit3, Plus, Shield, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  ErrorBanner,
  Input,
  LoadingState,
  Modal,
  Select,
  Textarea,
} from '../components/ui';
import { useAppState } from '../contexts/appStateStore';
import { useToast } from '../contexts/toastStore';
import { apiClient, ApiClientError } from '../services/apiClient';

interface UserMemoryItem {
  id: string;
  memory_key: string;
  content: string;
  category: string;
  importance: number;
  created_at?: string;
  updated_at?: string;
}

export function MemoryPage() {
  const { accessToken, entitlements } = useAppState();
  const { addToast } = useToast();
  const [items, setItems] = useState<UserMemoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [memoryKey, setMemoryKey] = useState('');
  const [content, setContent] = useState('');
  const [category, setCategory] = useState('preference');
  const [importance, setImportance] = useState(3);
  const [saving, setSaving] = useState(false);

  const [editing, setEditing] = useState<UserMemoryItem | null>(null);
  const [editContent, setEditContent] = useState('');
  const [editCategory, setEditCategory] = useState('general');
  const [editImportance, setEditImportance] = useState(3);

  const loadMemories = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.get<UserMemoryItem[]>('/memory', accessToken);
      setItems(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load memories.');
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    if (!accessToken) return;
    let active = true;
    apiClient
      .get<UserMemoryItem[]>('/memory', accessToken)
      .then((res) => {
        if (!active) return;
        setItems(res);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load memories.');
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [accessToken]);

  const maxMemories = entitlements?.limits.max_memories ?? 50;
  const featureAllowed = entitlements?.effective_features.personal_memory ?? true;

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!accessToken || !memoryKey.trim() || !content.trim()) return;
    setSaving(true);
    try {
      await apiClient.post(
        '/memory',
        {
          memory_key: memoryKey.trim(),
          content: content.trim(),
          category,
          importance,
        },
        accessToken,
      );
      setMemoryKey('');
      setContent('');
      addToast({ title: 'Memory saved', description: 'Your private AI memory record was stored.', type: 'success' });
      await loadMemories();
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Could not save memory.';
      addToast({ title: 'Save failed', description: msg, type: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const handleUpdate = async () => {
    if (!accessToken || !editing) return;
    try {
      await apiClient.patch(
        `/memory/${editing.id}`,
        { content: editContent.trim(), category: editCategory, importance: editImportance },
        accessToken,
      );
      setEditing(null);
      addToast({ title: 'Memory updated', type: 'success' });
      await loadMemories();
    } catch (err) {
      addToast({
        title: 'Update failed',
        description: err instanceof Error ? err.message : 'Failed to update memory.',
        type: 'error',
      });
    }
  };

  const handleDelete = async (id: string) => {
    if (!accessToken) return;
    try {
      await apiClient.del(`/memory/${id}`, accessToken);
      addToast({ title: 'Memory deleted', type: 'info' });
      await loadMemories();
    } catch (err) {
      addToast({
        title: 'Delete failed',
        description: err instanceof Error ? err.message : 'Could not delete memory.',
        type: 'error',
      });
    }
  };

  if (loading && items.length === 0) {
    return <LoadingState label="Loading isolated personal memories..." />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[var(--text-primary)]">Personal AI Memory</h2>
          <p className="text-xs text-[var(--text-muted)]">
            Private context facts injected strictly into your own AI chat sessions.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="violet">
            {items.length} / {maxMemories} Slots
          </Badge>
          <Badge variant={featureAllowed ? 'success' : 'warning'}>
            {featureAllowed ? 'Active' : 'Disabled on Plan'}
          </Badge>
        </div>
      </div>

      <div className="flex items-start gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--accent-soft)]/30 px-4 py-3 text-xs text-[var(--text-secondary)]">
        <Shield className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-neon)]" />
        <span>
          Strict Data Isolation: Personal memories belong exclusively to your user ID and are enforced via FastAPI
          ownership checks and Supabase Row Level Security. Administrators cannot view private memory contents.
        </span>
      </div>

      {error && <ErrorBanner title="Failed to load personal memories" message={error} />}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader
            title="Add or Update Memory"
            subtitle="Upsert by unique memory key"
            icon={<Plus className="h-4 w-4" />}
          />
          <CardBody>
            <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
              <Input
                label="Memory Key"
                placeholder="e.g. preferred_language"
                value={memoryKey}
                onChange={(e) => setMemoryKey(e.target.value)}
                required
              />
              <Select
                label="Category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                <option value="preference">Preference</option>
                <option value="context">Work Context</option>
                <option value="goal">Personal Goal</option>
                <option value="general">General</option>
              </Select>
              <Select
                label="Importance (1-5)"
                value={String(importance)}
                onChange={(e) => setImportance(Number(e.target.value))}
              >
                <option value="5">5 - Critical</option>
                <option value="4">4 - High</option>
                <option value="3">3 - Normal</option>
                <option value="2">2 - Low</option>
                <option value="1">1 - Minor</option>
              </Select>
              <Textarea
                label="Memory Content"
                placeholder="e.g. Always provide TypeScript examples with strict types."
                value={content}
                onChange={(e) => setContent(e.target.value)}
                required
              />
              <Button type="submit" className="w-full" loading={saving} disabled={!featureAllowed}>
                Save Personal Memory
              </Button>
            </form>
          </CardBody>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader
            title="Stored Memories"
            subtitle="Ordered by importance and recency"
            icon={<Brain className="h-4 w-4" />}
          />
          <CardBody>
            {items.length === 0 ? (
              <EmptyState
                title="No personal memories yet"
                description="Add preferences or context on the left so the AI assistant remembers your workflow."
              />
            ) : (
              <div className="space-y-3">
                {items.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-col justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 p-4 sm:flex-row sm:items-start"
                  >
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-[var(--accent-neon)]">
                          {item.memory_key}
                        </span>
                        <Badge variant="default">{item.category}</Badge>
                        <Badge variant="info">Priority {item.importance}</Badge>
                      </div>
                      <p className="text-sm text-[var(--text-primary)]">{item.content}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        icon={<Edit3 className="h-3.5 w-3.5" />}
                        onClick={() => {
                          setEditing(item);
                          setEditContent(item.content);
                          setEditCategory(item.category);
                          setEditImportance(item.importance);
                        }}
                      >
                        Edit
                      </Button>
                      <Button
                        variant="danger"
                        size="sm"
                        icon={<Trash2 className="h-3.5 w-3.5" />}
                        onClick={() => void handleDelete(item.id)}
                      >
                        Delete
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>
      </div>

      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={`Edit Memory: ${editing?.memory_key ?? ''}`}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button onClick={() => void handleUpdate()}>Save Changes</Button>
          </div>
        }
      >
        <div className="space-y-4">
          <Select label="Category" value={editCategory} onChange={(e) => setEditCategory(e.target.value)}>
            <option value="preference">Preference</option>
            <option value="context">Work Context</option>
            <option value="goal">Personal Goal</option>
            <option value="general">General</option>
          </Select>
          <Select
            label="Importance"
            value={String(editImportance)}
            onChange={(e) => setEditImportance(Number(e.target.value))}
          >
            <option value="5">5 - Critical</option>
            <option value="4">4 - High</option>
            <option value="3">3 - Normal</option>
            <option value="2">2 - Low</option>
            <option value="1">1 - Minor</option>
          </Select>
          <Textarea label="Content" value={editContent} onChange={(e) => setEditContent(e.target.value)} />
        </div>
      </Modal>
    </div>
  );
}
