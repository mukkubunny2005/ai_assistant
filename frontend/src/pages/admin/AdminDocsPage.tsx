import { BookOpen, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Badge, Button, Card, CardBody, CardHeader, ErrorBanner, Input, LoadingState, Select, Switch, Textarea } from '../../components/ui';
import { useAppState } from '../../contexts/appStateStore';
import { useToast } from '../../contexts/toastStore';
import { apiClient } from '../../services/apiClient';

interface DocRow { id: string; slug: string; category: string; title: string; content_markdown: string; is_public_faq: boolean; version: number; updated_at: string; }

export function AdminDocsPage() {
  const { accessToken } = useAppState();
  const { addToast } = useToast();
  const [docs, setDocs] = useState<DocRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [slug, setSlug] = useState('');
  const [category, setCategory] = useState('runbook');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [isFaq, setIsFaq] = useState(false);

  const load = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    try {
      setDocs(await apiClient.get<DocRow[]>('/admin/docs', accessToken));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load documentation.');
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => { load(); }, [load]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!accessToken || !slug.trim() || !title.trim() || !content.trim()) return;
    await apiClient.post('/admin/docs', { slug, category, title, content_markdown: content, is_public_faq: isFaq }, accessToken);
    setSlug(''); setTitle(''); setContent(''); setIsFaq(false);
    addToast({ title: 'Article published', type: 'success' });
    load();
  };

  if (loading) return <LoadingState label="Loading runbooks & documentation..." />;
  if (error) return <ErrorBanner title="Docs Error" message={error} />;

  return (
    <div className="animate-fade-in space-y-6">
      <div className="hero-gradient flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--accent-neon)]"><BookOpen className="h-4 w-4" />Help &amp; Documentation</div>
          <h2 className="text-xl font-bold">Operational Runbooks, API Notes &amp; Public Mobile FAQs</h2>
          <p className="text-xs text-[var(--text-secondary)]">Articles marked Public FAQ automatically sync to the Flutter app Help &amp; Troubleshooting screen.</p>
        </div>
        <Button size="sm" variant="secondary" icon={<RefreshCw className="h-3.5 w-3.5" />} onClick={load}>Refresh</Button>
      </div>

      <Card>
        <CardHeader title="Publish Runbook or FAQ Article" subtitle="Markdown supported" />
        <CardBody>
          <form onSubmit={handleCreate} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-3">
              <Input id="doc-slug" label="Slug" value={slug} onChange={(e) => setSlug(e.target.value)} placeholder="runbook-backup-restore" />
              <Select id="doc-cat" label="Category" value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="runbook">Runbook</option>
                <option value="api_note">API Note</option>
                <option value="release_note">Release Note</option>
                <option value="troubleshooting">Troubleshooting</option>
                <option value="faq">FAQ</option>
              </Select>
              <Input id="doc-title" label="Title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Database Restore Guide" />
            </div>
            <Textarea id="doc-body" label="Content" rows={3} value={content} onChange={(e) => setContent(e.target.value)} placeholder="Step-by-step instructions..." />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Switch checked={isFaq} onChange={setIsFaq} label="Expose as Public FAQ in Flutter Mobile App" />
              <Button type="submit" icon={<Plus className="h-4 w-4" />}>Publish Article</Button>
            </div>
          </form>
        </CardBody>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        {docs.map((d) => (
          <Card key={d.id}>
            <CardBody className="space-y-2 p-5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="violet">{d.category}</Badge>
                  {d.is_public_faq && <Badge variant="success">Mobile FAQ</Badge>}
                </div>
                <Button size="sm" variant="secondary" icon={<Trash2 className="h-3.5 w-3.5" />} onClick={async () => { if (!accessToken) return; await apiClient.del(`/admin/docs/${d.id}`, accessToken); load(); }}>Delete</Button>
              </div>
              <h3 className="text-sm font-bold">{d.title}</h3>
              <pre className="whitespace-pre-wrap rounded-xl bg-[var(--bg-elevated)] p-3 font-sans text-xs text-[var(--text-secondary)]">{d.content_markdown}</pre>
            </CardBody>
          </Card>
        ))}
      </div>
    </div>
  );
}
