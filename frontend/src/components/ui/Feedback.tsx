import { AlertTriangle, Loader2, ServerCrash } from 'lucide-react';
import type { ReactNode } from 'react';
import emptyStateArt from '../../assets/images/empty_state.jpg';

interface BackendStatusBannerProps {
  online: boolean;
  supabaseConfigured?: boolean;
  databaseMode?: string;
}

export function BackendStatusBanner({
  online,
  supabaseConfigured,
  databaseMode,
}: BackendStatusBannerProps) {
  if (online && supabaseConfigured) return null;

  if (!online) {
    return (
      <div className="flex flex-wrap items-start gap-3 rounded-2xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs text-[var(--text-secondary)]">
        <ServerCrash className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
        <div className="min-w-0 flex-1">
          <span className="font-semibold text-rose-300">FastAPI Backend Offline: </span>
          <span>
            Start uvicorn on <code>http://127.0.0.1:8000</code> to load and persist real database records.
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-start gap-3 rounded-2xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs text-[var(--text-secondary)]">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
      <div className="min-w-0 flex-1">
        <span className="font-semibold text-amber-300">
          Database Mode: {databaseMode ?? 'local_sqlite_fallback'} —{' '}
        </span>
        <span>
          Replace <code>[YOUR-DATABASE-PASSWORD]</code> in <code>backend/.env</code> to connect live Supabase PostgreSQL.
        </span>
      </div>
    </div>
  );
}

interface EmptyStateProps {
  title: string;
  description: string;
  action?: ReactNode;
  icon?: ReactNode;
}

export function EmptyState({ title, description, action, icon }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--border-subtle)] px-6 py-10 text-center">
      {icon ? (
        <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent-neon)]">
          {icon}
        </div>
      ) : (
        <img
          src={emptyStateArt}
          alt=""
          aria-hidden="true"
          className="mb-3 h-20 w-20 rounded-2xl border border-[var(--border-subtle)] object-cover shadow-[0_8px_24px_-8px_rgba(139,92,246,0.45)]"
        />
      )}
      <h4 className="text-sm font-semibold text-[var(--text-primary)]">{title}</h4>
      <p className="mt-1 max-w-md text-xs text-[var(--text-muted)]">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

interface ErrorBannerProps {
  title: string;
  message: string;
  action?: ReactNode;
}

export function ErrorBanner({ title, message, action }: ErrorBannerProps) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs">
      <div className="flex items-start gap-2.5">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
        <div>
          <p className="font-semibold text-rose-300">{title}</p>
          <p className="mt-0.5 text-[var(--text-secondary)]">{message}</p>
        </div>
      </div>
      {action}
    </div>
  );
}

export function LoadingState({ label = 'Loading data from backend...' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2.5 py-12 text-sm text-[var(--text-muted)]">
      <Loader2 className="h-4 w-4 animate-spin text-[var(--accent-neon)]" />
      <span>{label}</span>
    </div>
  );
}
