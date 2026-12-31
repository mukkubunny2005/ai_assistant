import {
  FileSearch,
  FileText,
  Image as ImageIcon,
  Send,
  Sparkles,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { MarkdownRenderer } from '../components/chat/MarkdownRenderer';
import fileAnalysisArt from '../assets/images/file_analysis.jpg';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  Input,
  LoadingState,
  Select,
  Textarea,
} from '../components/ui';
import { useAppState } from '../contexts/appStateStore';
import { useToast } from '../contexts/toastStore';
import { API_BASE_URL, apiClient } from '../services/apiClient';

interface UploadedFileSummary {
  id: string;
  filename: string;
  file_ext: string;
  mime_type: string;
  size_bytes: number;
  sha256_hash: string;
  summary_preview: string | null;
  extracted_char_count: number;
  extracted_text?: string | null;
  has_image_preview: boolean;
  image_data_url?: string | null;
  metadata?: Record<string, unknown>;
  retention_days: number;
  created_at: string;
}

interface FileAnalysisItem {
  id: string;
  file_id: string;
  provider_id: string | null;
  model_identifier: string | null;
  prompt: string;
  response: string;
  status: 'completed' | 'error';
  latency_ms: number | null;
  usage_metadata: Record<string, unknown> | null;
  created_at: string;
}

interface UploadedFileDetail extends UploadedFileSummary {
  analyses: FileAnalysisItem[];
}

export function FileAnalysisPage() {
  const { providers, models, aiConfig, accessToken, isLoadingData } = useAppState();
  const { addToast } = useToast();

  const [files, setFiles] = useState<UploadedFileSummary[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [selectedFileId, setSelectedFileId] = useState<string>('');
  const [fetchedDetail, setFetchedDetail] = useState<UploadedFileDetail | null>(null);
  const [retentionDays, setRetentionDays] = useState('30');
  const [prompt, setPrompt] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [modelOverrideId, setModelOverrideId] = useState<string>('');

  const detail = selectedFileId && fetchedDetail?.id === selectedFileId ? fetchedDetail : null;

  const enabledModels = models.filter((m) => {
    const prov = providers.find((p) => p.id === m.providerId);
    return m.isEnabled && prov?.isEnabled;
  });

  const loadFiles = useCallback(async () => {
    if (!accessToken) return;
    setLoadingFiles(true);
    try {
      const list = await apiClient.get<UploadedFileSummary[]>('/files', accessToken);
      if (Array.isArray(list)) {
        setFiles(list);
        setSelectedFileId((prev) => (prev && list.some((f) => f.id === prev) ? prev : list[0]?.id ?? ''));
      }
    } catch {
      // ignore initial offline error cleanly
    } finally {
      setLoadingFiles(false);
    }
  }, [accessToken]);

  useEffect(() => {
    if (!accessToken) return;
    let active = true;
    apiClient
      .get<UploadedFileSummary[]>('/files', accessToken)
      .then((list) => {
        if (!active || !Array.isArray(list)) return;
        setFiles(list);
        setSelectedFileId((prev) => (prev && list.some((f) => f.id === prev) ? prev : list[0]?.id ?? ''));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [accessToken]);

  useEffect(() => {
    if (!accessToken || !selectedFileId) return;
    let active = true;
    apiClient
      .get<UploadedFileDetail>(`/files/${selectedFileId}`, accessToken)
      .then((res) => {
        if (active) setFetchedDetail(res);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [accessToken, selectedFileId]);

  if (isLoadingData) {
    return <LoadingState label="Loading AI File Analysis Center..." />;
  }

  const handleUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !accessToken) return;

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('retention_days', retentionDays || '30');

      const res = await fetch(`${API_BASE_URL}/files/upload`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}` },
        body: formData,
      });
      const payload = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(payload?.error?.message ?? `Upload failed (HTTP ${res.status})`);
      }
      addToast({ title: `Uploaded ${payload.filename}`, type: 'success' });
      await loadFiles();
      setSelectedFileId(payload.id);
    } catch (err) {
      addToast({
        title: 'File upload failed',
        description: err instanceof Error ? err.message : 'Unable to upload file.',
        type: 'error',
      });
    } finally {
      setUploading(false);
    }
  };

  const runAnalysis = async (customPrompt?: string) => {
    const q = (customPrompt ?? prompt).trim();
    if (!q || !selectedFileId || !accessToken) return;

    const chosenModel =
      enabledModels.find((m) => m.id === (modelOverrideId || aiConfig.defaultModelId)) ??
      enabledModels[0];

    setAnalyzing(true);
    try {
      const res = await apiClient.post<FileAnalysisItem>(
        `/files/${selectedFileId}/analyze`,
        {
          prompt: q,
          provider_id: chosenModel?.providerId,
          model_id: chosenModel?.id,
        },
        accessToken,
      );
      setFetchedDetail((prev) => (prev ? { ...prev, analyses: [res, ...prev.analyses] } : prev));
      if (!customPrompt) setPrompt('');
      addToast({
        title: res.status === 'completed' ? 'File analysis complete' : 'Analysis returned upstream error',
        type: res.status === 'completed' ? 'success' : 'error',
      });
    } catch (err) {
      addToast({
        title: 'Analysis failed',
        description: err instanceof Error ? err.message : 'Backend error',
        type: 'error',
      });
    } finally {
      setAnalyzing(false);
    }
  };

  const handleAnalyzeSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await runAnalysis();
  };

  const handleDeleteFile = async (fileId: string) => {
    if (!accessToken) return;
    await apiClient.del(`/files/${fileId}`, accessToken);
    setFiles((prev) => prev.filter((f) => f.id !== fileId));
    if (selectedFileId === fileId) {
      setSelectedFileId('');
      setFetchedDetail(null);
    }
    addToast({ title: 'File & analysis history deleted', type: 'warning' });
  };

  const handlePurgeExpired = async () => {
    if (!accessToken) return;
    const res = await apiClient.post<{ deleted_count: number }>('/files/purge-expired', {}, accessToken);
    await loadFiles();
    addToast({
      title: `Purged ${res.deleted_count} expired file(s)`,
      type: 'info',
    });
  };

  return (
    <div className="animate-fade-in space-y-6">
      <div className="relative overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[#08051B] p-6 text-white">
        <img src={fileAnalysisArt} alt="Private File Analysis Core" className="absolute inset-0 h-full w-full object-cover opacity-35" />
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-violet-300">Scoped &amp; Private Processing</p>
            <h2 className="mt-1 text-xl font-bold">AI File Analysis Center</h2>
            <p className="mt-1 text-xs text-violet-100/80">Admin never receives filenames, paths, URLs, or file contents.</p>
          </div>
          <Badge variant="success">Zero Admin Exposure</Badge>
        </div>
      </div>
      <Card>
        <CardHeader
          title="AI File Analysis Center"
          subtitle="Private user-isolated uploads for PDF, DOCX, PPTX, XLSX, CSV, TXT, MD, JSON & Images (max 10 MB)"
          icon={<FileSearch className="h-4 w-4" />}
          action={
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="ghost" onClick={handlePurgeExpired}>
                Purge Expired
              </Button>
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-purple-600 px-3.5 py-2 text-xs font-medium text-white shadow-[0_0_16px_-4px_rgba(168,85,247,0.7)] hover:opacity-95">
                <UploadCloud className="h-4 w-4" />
                <span>{uploading ? 'Uploading...' : 'Upload File'}</span>
                <input
                  type="file"
                  className="hidden"
                  accept=".pdf,.docx,.pptx,.xlsx,.csv,.txt,.md,.json,.png,.jpg,.jpeg,.webp"
                  onChange={handleUpload}
                  disabled={uploading}
                />
              </label>
            </div>
          }
        />
        <CardBody className="flex flex-wrap items-end gap-4 text-xs">
          <div className="w-48">
            <Input
              label="Retention Days (1–365)"
              type="number"
              min={1}
              max={365}
              value={retentionDays}
              onChange={(e) => setRetentionDays(e.target.value)}
            />
          </div>
          <div className="min-w-[240px] flex-1">
            <Select
              label="Analysis AI Model"
              value={modelOverrideId}
              onChange={(e) => setModelOverrideId(e.target.value)}
            >
              <option value="">
                Saved Default ({enabledModels.find((m) => m.id === aiConfig.defaultModelId)?.displayName ?? 'Auto'})
              </option>
              {enabledModels.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.displayName} ({m.modelIdentifier})
                </option>
              ))}
            </Select>
          </div>
        </CardBody>
      </Card>

      <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
        <Card>
          <CardHeader title={`Your Private Files (${files.length})`} icon={<FileText className="h-4 w-4" />} />
          <CardBody className="space-y-2">
            {loadingFiles ? (
              <LoadingState label="Loading files..." />
            ) : files.length === 0 ? (
              <EmptyState
                title="No Uploaded Files Yet"
                description="Upload a PDF, DOCX, PPTX, XLSX, CSV, or image above to extract text and ask AI questions."
                icon={<UploadCloud className="h-5 w-5" />}
              />
            ) : (
              files.map((f) => {
                const active = f.id === selectedFileId;
                return (
                  <div
                    key={f.id}
                    className={`flex items-start justify-between gap-2 rounded-xl border p-3 text-xs transition ${
                      active
                        ? 'border-[var(--border-strong)] bg-[var(--accent-soft)]'
                        : 'border-[var(--border-subtle)] hover:bg-[var(--bg-elevated)]/60'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedFileId(f.id)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="flex items-center gap-1.5 font-medium text-[var(--text-primary)]">
                        {f.has_image_preview ? (
                          <ImageIcon className="h-3.5 w-3.5 shrink-0 text-[var(--accent-neon)]" />
                        ) : (
                          <FileText className="h-3.5 w-3.5 shrink-0 text-[var(--accent-neon)]" />
                        )}
                        <span className="truncate">{f.filename}</span>
                      </div>
                      <div className="mt-1 flex flex-wrap gap-1.5 text-[11px] text-[var(--text-muted)]">
                        <span>{(f.size_bytes / 1024).toFixed(1)} KB</span>
                        <span>· {f.retention_days}d retention</span>
                      </div>
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${f.filename}`}
                      onClick={() => void handleDeleteFile(f.id)}
                      className="rounded p-1 text-[var(--text-muted)] hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })
            )}
          </CardBody>
        </Card>

        <div className="space-y-6">
          {!detail ? (
            <Card>
              <CardBody>
                <EmptyState
                  title="Select or Upload a File"
                  description="Choose a document or image on the left to view extracted content and run AI Q&A."
                  icon={<FileSearch className="h-5 w-5" />}
                />
              </CardBody>
            </Card>
          ) : (
            <>
              <Card>
                <CardHeader
                  title={detail.filename}
                  subtitle={`${detail.mime_type} · ${detail.extracted_char_count.toLocaleString()} extracted characters · SHA-256 ${detail.sha256_hash.slice(0, 12)}`}
                  action={<Badge variant="violet">{detail.file_ext}</Badge>}
                />
                <CardBody className="space-y-4">
                  {detail.image_data_url && (
                    <img
                      src={detail.image_data_url}
                      alt={detail.filename}
                      className="max-h-56 rounded-xl border border-[var(--border-subtle)] object-contain"
                    />
                  )}
                  <pre className="max-h-48 overflow-y-auto whitespace-pre-wrap rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 p-3 font-mono text-[11px] text-[var(--text-secondary)]">
                    {detail.extracted_text || 'No textual content extracted.'}
                  </pre>

                  <form onSubmit={handleAnalyzeSubmit} className="space-y-3">
                    <Textarea
                      label="Ask a Question About This File"
                      value={prompt}
                      onChange={(e) => setPrompt(e.target.value)}
                      placeholder="Summarize key findings, extract action items, or inspect specific numbers..."
                      rows={3}
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="submit"
                        loading={analyzing}
                        disabled={!prompt.trim()}
                        icon={<Send className="h-4 w-4" />}
                      >
                        Analyze File
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={analyzing}
                        icon={<Sparkles className="h-3.5 w-3.5" />}
                        onClick={() => void runAnalysis('Provide a clear structured summary and key takeaways of this document.')}
                      >
                        Summarize Document
                      </Button>
                    </div>
                  </form>
                </CardBody>
              </Card>

              <Card>
                <CardHeader title={`Analysis History (${detail.analyses.length})`} />
                <CardBody className="space-y-3">
                  {detail.analyses.length === 0 ? (
                    <p className="text-xs text-[var(--text-muted)]">
                      No AI analyses run for this file yet.
                    </p>
                  ) : (
                    detail.analyses.map((a) => (
                      <div
                        key={a.id}
                        className="space-y-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/35 p-3.5 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-[var(--text-primary)]">{a.prompt}</span>
                          <div className="flex items-center gap-1.5">
                            {a.model_identifier && <Badge variant="violet">{a.model_identifier}</Badge>}
                            <Badge variant={a.status === 'completed' ? 'success' : 'danger'}>
                              {a.status}
                            </Badge>
                            {a.latency_ms !== null && (
                              <span className="font-mono text-[11px] text-[var(--text-muted)]">
                                {a.latency_ms} ms
                              </span>
                            )}
                          </div>
                        </div>
                        <MarkdownRenderer content={a.response} />
                      </div>
                    ))
                  )}
                </CardBody>
              </Card>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
