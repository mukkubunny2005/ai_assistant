/** Crisp dependency-free SVG Neon Purple charts for Admin Dashboard & Analytics. */

export interface DonutSegment {
  label: string;
  value: number;
  color: string;
}

export function PlanDonutChart({
  segments,
  centerValue,
  centerLabel,
}: {
  segments: DonutSegment[];
  centerValue: string | number;
  centerLabel: string;
}) {
  const total = segments.reduce((acc, s) => acc + Math.max(0, s.value), 0);
  const radius = 56;
  const stroke = 14;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <div className="flex flex-wrap items-center justify-center gap-6">
      <div className="relative h-36 w-36 shrink-0">
        <svg viewBox="0 0 144 144" className="h-full w-full -rotate-90">
          <circle
            cx="72"
            cy="72"
            r={radius}
            fill="none"
            stroke="var(--bg-elevated)"
            strokeWidth={stroke}
          />
          {total > 0 &&
            segments.map((seg) => {
              const frac = Math.max(0, seg.value) / total;
              const dash = frac * circumference;
              const dashOffset = -offset;
              offset += dash;
              return (
                <circle
                  key={seg.label}
                  cx="72"
                  cy="72"
                  r={radius}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth={stroke}
                  strokeLinecap="round"
                  strokeDasharray={`${dash} ${circumference}`}
                  strokeDashoffset={dashOffset}
                  className="transition-all duration-500"
                />
              );
            })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="tabular-nums text-2xl font-bold text-[var(--text-primary)]">
            {centerValue}
          </span>
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            {centerLabel}
          </span>
        </div>
      </div>

      <div className="min-w-[140px] space-y-2.5">
        {segments.map((seg) => (
          <div key={seg.label} className="flex items-center justify-between gap-4 text-xs">
            <span className="flex items-center gap-2 text-[var(--text-secondary)]">
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: seg.color }}
              />
              {seg.label}
            </span>
            <span className="tabular-nums font-semibold text-[var(--text-primary)]">
              {seg.value}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function GlowProgressBars({
  items,
  unit = '',
}: {
  items: { label: string; value: number; color?: string }[];
  unit?: string;
}) {
  const max = Math.max(1, ...items.map((i) => i.value));
  if (items.length === 0) {
    return (
      <p className="py-6 text-center text-xs text-[var(--text-muted)]">
        No aggregate telemetry recorded yet.
      </p>
    );
  }
  return (
    <div className="space-y-3">
      {items.map((item) => (
        <div key={item.label} className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="truncate font-medium text-[var(--text-secondary)]">{item.label}</span>
            <span className="tabular-nums font-semibold text-[var(--text-primary)]">
              {item.value}
              {unit}
            </span>
          </div>
          <div className="h-2.5 overflow-hidden rounded-full bg-[var(--bg-elevated)]">
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{
                width: `${Math.max(4, (item.value / max) * 100)}%`,
                background:
                  item.color ?? 'linear-gradient(90deg, #7c3aed 0%, #a855f7 55%, #38bdf8 100%)',
              }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
