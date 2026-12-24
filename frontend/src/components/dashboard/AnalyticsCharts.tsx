import { Card, CardBody, CardHeader } from '../ui';
import type { ReactNode } from 'react';

interface MiniBarChartProps {
  title: string;
  subtitle: string;
  icon: ReactNode;
  labels: string[];
  values: number[];
  colorClass?: string;
  formatValue?: (v: number) => string;
  emptyLabel?: string;
}

export function MiniBarChart({
  title,
  subtitle,
  icon,
  labels,
  values,
  colorClass = 'from-violet-600 to-purple-400',
  formatValue = (v) => String(v),
  emptyLabel = 'No activity recorded in selected window',
}: MiniBarChartProps) {
  const maxVal = Math.max(1, ...values);
  const total = values.reduce((acc, v) => acc + v, 0);

  return (
    <Card className="h-full">
      <CardHeader title={title} subtitle={subtitle} icon={icon} />
      <CardBody className="space-y-3">
        {values.length === 0 ? (
          <p className="py-8 text-center text-xs text-[var(--text-muted)]">{emptyLabel}</p>
        ) : (
          <>
            <div className="flex items-baseline justify-between">
              <span className="tabular-nums text-xl font-bold text-[var(--text-primary)]">
                {formatValue(total)}
              </span>
              <span className="text-[11px] text-[var(--text-muted)]">
                Peak bucket: {formatValue(Math.max(...values))}
              </span>
            </div>
            <div className="flex h-36 items-end gap-1.5 pt-2" role="img" aria-label={title}>
              {values.map((val, idx) => {
                const heightPct = val > 0 ? Math.max(8, Math.round((val / maxVal) * 100)) : 4;
                return (
                  <div
                    key={`${labels[idx] ?? idx}-${idx}`}
                    className="group relative flex flex-1 flex-col items-center justify-end gap-1"
                    title={`${labels[idx] ?? ''}: ${formatValue(val)}`}
                  >
                    <div
                      className={`w-full rounded-t-md bg-gradient-to-t transition-all ${
                        val > 0 ? colorClass : 'bg-[var(--bg-elevated)] opacity-45'
                      }`}
                      style={{ height: `${heightPct}%` }}
                    />
                  </div>
                );
              })}
            </div>
            <div className="flex items-center justify-between text-[10px] text-[var(--text-muted)]">
              <span>{labels[0] ?? ''}</span>
              <span>{labels[Math.floor(labels.length / 2)] ?? ''}</span>
              <span>{labels[labels.length - 1] ?? ''}</span>
            </div>
          </>
        )}
      </CardBody>
    </Card>
  );
}

interface HorizontalBreakdownItem {
  label: string;
  value: number;
  secondary?: string;
}

export function BreakdownChart({
  title,
  subtitle,
  icon,
  items,
  emptyLabel = 'No records in database',
}: {
  title: string;
  subtitle: string;
  icon: ReactNode;
  items: HorizontalBreakdownItem[];
  emptyLabel?: string;
}) {
  const max = Math.max(1, ...items.map((i) => i.value));

  return (
    <Card className="h-full">
      <CardHeader title={title} subtitle={subtitle} icon={icon} />
      <CardBody className="space-y-3">
        {items.length === 0 ? (
          <p className="py-8 text-center text-xs text-[var(--text-muted)]">{emptyLabel}</p>
        ) : (
          items.map((item) => {
            const pct = item.value > 0 ? Math.max(6, Math.round((item.value / max) * 100)) : 0;
            return (
              <div key={item.label} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="truncate font-medium text-[var(--text-primary)]">{item.label}</span>
                  <span className="tabular-nums text-[var(--text-muted)]">
                    {item.value}
                    {item.secondary ? ` (${item.secondary})` : ''}
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-violet-600 to-fuchsia-400"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })
        )}
      </CardBody>
    </Card>
  );
}
