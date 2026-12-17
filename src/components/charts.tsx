import { useMemo } from 'react';

export interface SeriesPoint {
  label: string;
  value: number;
}

const PALETTE = ['#8b5cf6', '#3b82f6', '#22d3ee', '#2dd4bf', '#22c55e', '#f97316', '#ec4899'];

function path(points: { x: number; y: number }[]): string {
  return points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
}

export function LineChart({ data, color = '#22d3ee', height = 180, suffix = '' }: {
  data: SeriesPoint[]; color?: string; height?: number; suffix?: string;
}) {
  const { line, area, max } = useMemo(() => {
    if (!data.length) return { line: '', area: '', max: 1 };
    const values = data.map((d) => d.value);
    const max = Math.max(...values, 1);
    const pts = data.map((d, i) => ({
      x: (i / Math.max(1, data.length - 1)) * 100,
      y: 100 - (d.value / max) * 92 - 4,
    }));
    return { line: path(pts), area: `${path(pts)} L100,100 L0,100 Z`, max };
  }, [data]);

  return (
    <div>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" style={{ height, width: '100%' }}>
        <defs>
          <linearGradient id={`grad-${color.slice(1)}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.35" />
            <stop offset="100%" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        {[25, 50, 75].map((y) => (
          <line key={y} x1="0" y1={y} x2="100" y2={y} stroke="#1e293b" strokeWidth="0.3" />
        ))}
        {area && <path d={area} fill={`url(#grad-${color.slice(1)})`} />}
        {line && <path d={line} fill="none" stroke={color} strokeWidth="1.5" vectorEffect="non-scaling-stroke" />}
      </svg>
      <div className="mt-1 flex justify-between text-[10px] text-slate-500">
        <span>{data[0]?.label}</span>
        <span>peak {max.toLocaleString()}{suffix}</span>
        <span>{data[data.length - 1]?.label}</span>
      </div>
    </div>
  );
}

export function AreaChart({ data, color = '#8b5cf6', height = 180 }: {
  data: SeriesPoint[]; color?: string; height?: number;
}) {
  return <LineChart data={data} color={color} height={height} />;
}

export function BarChart({ data, colors = PALETTE, height = 180, formatValue }: {
  data: SeriesPoint[]; colors?: string[]; height?: number; formatValue?: (v: number) => string;
}) {
  const max = Math.max(...data.map((d) => d.value), 1);
  return (
    <div>
      <div className="flex items-end gap-2" style={{ height }}>
        {data.map((d, i) => (
          <div key={d.label + i} className="group relative flex-1">
            <div
              className="w-full rounded-t-lg transition-all duration-300 group-hover:brightness-125"
              style={{
                height: `${Math.max(4, (d.value / max) * (height - 8))}px`,
                background: `linear-gradient(180deg, ${colors[i % colors.length]}, ${colors[i % colors.length]}55)`,
              }}
            />
            <span className="pointer-events-none absolute -top-7 left-1/2 hidden -translate-x-1/2 whitespace-nowrap rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5 text-[10px] text-slate-200 shadow-lg group-hover:block">
              {formatValue ? formatValue(d.value) : d.value.toLocaleString()}
            </span>
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex justify-between gap-2 text-[10px] text-slate-500">
        {data.map((d, i) => (
          <span key={i} className="flex-1 truncate text-center">{d.label}</span>
        ))}
      </div>
    </div>
  );
}

export function DonutChart({ data, size = 140 }: {
  data: { label: string; value: number; color: string }[]; size?: number;
}) {
  const total = data.reduce((s, d) => s + d.value, 0);
  let acc = 0;
  const R = 42;
  const C = 2 * Math.PI * R;

  return (
    <div className="flex items-center gap-5">
      <svg width={size} height={size} viewBox="0 0 100 100" className="-rotate-90">
        <circle cx="50" cy="50" r={R} fill="none" stroke="#1e293b" strokeWidth="12" />
        {total > 0 && data.map((d) => {
          const frac = d.value / total;
          const dash = `${frac * C} ${C}`;
          const offset = -acc * C;
          acc += frac;
          return (
            <circle key={d.label} cx="50" cy="50" r={R} fill="none" stroke={d.color}
              strokeWidth="12" strokeDasharray={dash} strokeDashoffset={offset} strokeLinecap="butt" />
          );
        })}
      </svg>
      <div className="space-y-1.5">
        {data.map((d) => (
          <div key={d.label} className="flex items-center gap-2 text-xs">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: d.color }} />
            <span className="text-slate-300">{d.label}</span>
            <span className="font-semibold text-white">{d.value.toLocaleString()}</span>
          </div>
        ))}
        {!data.length && <p className="text-xs text-slate-500">No data yet</p>}
      </div>
    </div>
  );
}

export function Heatmap({ data }: { data: { day: string; hour: number; count: number }[] }) {
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const max = Math.max(...data.map((d) => d.count), 1);
  const count = (day: string, hour: number) =>
    data.find((d) => d.day === day && d.hour === hour)?.count ?? 0;

  return (
    <div className="space-y-1">
      {days.map((day) => (
        <div key={day} className="flex items-center gap-1.5">
          <span className="w-8 shrink-0 text-[10px] text-slate-500">{day}</span>
          <div className="flex flex-1 gap-1">
            {Array.from({ length: 12 }, (_, i) => i * 2).map((hour) => {
              const c = count(day, hour);
              const intensity = c / max;
              return (
                <div key={hour} title={`${day} ${hour}:00 — ${c} event(s)`}
                  className="h-4 flex-1 rounded-[3px] transition-transform hover:scale-110"
                  style={{
                    background: intensity === 0 ? '#151b2e'
                      : `rgba(139, 92, 246, ${0.2 + intensity * 0.8})`,
                  }}
                />
              );
            })}
          </div>
        </div>
      ))}
      <div className="flex items-center gap-1.5 pt-1 text-[10px] text-slate-500">
        <span className="w-8" /> <span>0h</span>
        <span className="flex-1 text-center">12h</span> <span>24h</span>
      </div>
    </div>
  );
}

export { PALETTE };
