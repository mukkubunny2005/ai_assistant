import { CheckCircle2, Download, FileSpreadsheet, ShieldAlert, Upload } from 'lucide-react';
import { useState, type ChangeEvent } from 'react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  ErrorBanner,
} from '../components/ui';
import { useAppState } from '../contexts/appStateStore';
import { useToast } from '../contexts/toastStore';
import { apiClient } from '../services/apiClient';

interface ImportValidationResult {
  fileName: string;
  fileSizeKb: number;
  errors: string[];
  readyToConfirm: boolean;
  confirmationToken: string | null;
  previewSummary: string;
}

export function ExcelPage() {
  const { tasks, conversations, accessToken, refreshBackendState } = useAppState();
  const { addToast } = useToast();
  const [importResult, setImportResult] = useState<ImportValidationResult | null>(null);

  const handleExportRequest = async (datasetKey: string, title: string) => {
    if (!accessToken) {
      addToast({ title: 'Authentication required', type: 'error' });
      return;
    }
    try {
      const blob = await apiClient.downloadBlob(`/excel/export/${datasetKey}`, accessToken);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ai_controller_${datasetKey}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
      addToast({ title: `Exported ${title} (.xlsx)`, type: 'success' });
    } catch (err) {
      addToast({
        title: 'Excel export failed',
        description: err instanceof Error ? err.message : 'Backend error',
        type: 'error',
      });
    }
  };

  const handleFileSelect = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!accessToken) {
      addToast({ title: 'Authentication required', type: 'error' });
      return;
    }

    if (!file.name.toLowerCase().endsWith('.xlsx')) {
      setImportResult({
        fileName: file.name,
        fileSizeKb: Math.max(1, Math.round(file.size / 1024)),
        errors: ['Only .xlsx OpenPyXL workbooks are accepted.'],
        readyToConfirm: false,
        confirmationToken: null,
        previewSummary: '',
      });
      return;
    }

    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await apiClient.post<{
        valid: boolean;
        errors: string[];
        preview: { tasks_count: number; settings_keys: string[] };
        confirmation_token: string | null;
      }>('/excel/import/validate', formData, accessToken);

      setImportResult({
        fileName: file.name,
        fileSizeKb: Math.max(1, Math.round(file.size / 1024)),
        errors: res.errors,
        readyToConfirm: res.valid && Boolean(res.confirmation_token),
        confirmationToken: res.confirmation_token,
        previewSummary: `${res.preview.tasks_count} tasks, ${res.preview.settings_keys.length} safe settings`,
      });
    } catch (err) {
      addToast({
        title: 'Validation request failed',
        description: err instanceof Error ? err.message : 'Upload error',
        type: 'error',
      });
    }
  };

  const handleConfirmImport = async () => {
    if (!accessToken || !importResult?.readyToConfirm || !importResult.confirmationToken) return;
    try {
      const res = await apiClient.post<{ tasks_imported: number; settings_updated: number }>(
        '/excel/import/confirm',
        { token: importResult.confirmationToken },
        accessToken,
      );
      await refreshBackendState();
      addToast({
        title: 'Workbook imported successfully',
        description: `Imported ${res.tasks_imported} tasks and updated ${res.settings_updated} settings.`,
        type: 'success',
      });
      setImportResult(null);
    } catch (err) {
      addToast({
        title: 'Import confirmation failed',
        description: err instanceof Error ? err.message : 'Server error',
        type: 'error',
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
        <div>
          <span className="font-semibold text-emerald-300">Strict Secret Exclusion Policy: </span>
          <span className="text-[var(--text-secondary)]">
            Excel exports and imports NEVER include API keys, passwords, authentication tokens, AES encryption keys, or database credentials.
          </span>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {[
          {
            key: 'tasks',
            title: 'Export Task Records',
            desc: `${tasks.length} tasks (pending, scheduled, finished) without secrets.`,
          },
          {
            key: 'conversations',
            title: 'Export Permitted Conversations',
            desc: `${conversations.length} conversations exported per privacy retention rules.`,
          },
          {
            key: 'reports',
            title: 'Export Usage & Health Reports',
            desc: 'Conversation counts, task metrics, provider test history, and latency.',
          },
          {
            key: 'settings',
            title: 'Export Safe Configuration',
            desc: 'Non-secret AI defaults, theme, language, and retention preferences.',
          },
        ].map((item) => (
          <Card key={item.key}>
            <CardHeader
              title={item.title}
              subtitle={item.desc}
              icon={<FileSpreadsheet className="h-4 w-4" />}
              action={<Badge variant="violet">.xlsx</Badge>}
            />
            <CardBody className="flex justify-end pt-3">
              <Button
                variant="secondary"
                icon={<Download className="h-4 w-4" />}
                onClick={() => handleExportRequest(item.key, item.title)}
              >
                Export Workbook
              </Button>
            </CardBody>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader
          title="Import Configuration Workbook (.xlsx)"
          subtitle="Validates workbook sheets and columns and requires explicit confirmation before saving"
          icon={<Upload className="h-4 w-4" />}
        />
        <CardBody className="space-y-4 text-xs">
          <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-elevated)]/40 px-6 py-8 text-center transition hover:bg-[var(--accent-soft)]/30">
            <Upload className="mb-2 h-6 w-6 text-[var(--accent-neon)]" />
            <span className="text-sm font-medium text-[var(--text-primary)]">
              Select `.xlsx` configuration workbook to validate
            </span>
            <span className="mt-1 text-[var(--text-muted)]">
              Allowed sheets: `settings`, `tasks` (no credential columns permitted)
            </span>
            <input type="file" accept=".xlsx" onChange={handleFileSelect} className="hidden" />
          </label>

          {importResult && (
            <div className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/55 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-medium text-[var(--text-primary)]">
                  {importResult.fileName} ({importResult.fileSizeKb} KB)
                  {importResult.previewSummary ? ` · ${importResult.previewSummary}` : ''}
                </div>
                <Badge variant={importResult.errors.length === 0 ? 'success' : 'danger'}>
                  {importResult.errors.length === 0 ? 'Validation Passed' : 'Validation Errors'}
                </Badge>
              </div>

              {importResult.errors.length > 0 ? (
                <ErrorBanner
                  title="Import Validation Failed"
                  message={importResult.errors.join(' ')}
                />
              ) : (
                <div className="flex items-center gap-2 text-emerald-400">
                  <CheckCircle2 className="h-4 w-4" />
                  <span>Workbook structure verified. Confirm below to apply changes.</span>
                </div>
              )}

              <div className="flex justify-end gap-2">
                <Button variant="secondary" size="sm" onClick={() => setImportResult(null)}>
                  Cancel
                </Button>
                <Button
                  size="sm"
                  disabled={!importResult.readyToConfirm}
                  onClick={handleConfirmImport}
                >
                  Confirm Import
                </Button>
              </div>
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
