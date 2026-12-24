import type { ReactNode } from 'react';

export type BadgeVariant =
  | 'default'
  | 'violet'
  | 'success'
  | 'warning'
  | 'danger'
  | 'info'
  | 'demo';

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  default: 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border-subtle)]',
  violet: 'bg-[var(--accent-soft)] text-[var(--accent-neon)] border-[var(--border-strong)]',
  success: 'bg-emerald-500/12 text-emerald-500 border-emerald-500/30',
  warning: 'bg-amber-500/12 text-amber-500 border-amber-500/30',
  danger: 'bg-rose-500/12 text-rose-500 border-rose-500/30',
  info: 'bg-sky-500/12 text-sky-500 border-sky-500/30',
  demo: 'bg-fuchsia-500/12 text-fuchsia-400 border-fuchsia-500/35',
};

interface BadgeProps {
  children: ReactNode;
  variant?: BadgeVariant;
  className?: string;
}

export function Badge({ children, variant = 'default', className = '' }: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium tracking-tight ${VARIANT_CLASSES[variant]} ${className}`}
    >
      {children}
    </span>
  );
}
