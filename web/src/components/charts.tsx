import { useMemo, useRef, useState } from "react";
import { SKILLS } from "../../../shared/skills";
import type { SkillRating } from "../../../shared/types";

interface Point {
  x: string; // ISO date
  y: number;
  label?: string;
}

/**
 * Single-series trend line with a hover crosshair + tooltip. One measure per
 * chart (small multiples) — never two y-scales on one plot.
 */
export function TrendChart({
  points,
  title,
  unit = "",
  domain,
  target,
  height = 150,
  lowerIsBetter,
  neutral,
}: {
  points: Point[];
  title: string;
  unit?: string;
  domain?: [number, number];
  target?: { value: number; label: string };
  height?: number;
  lowerIsBetter?: boolean;
  /** Change is neither good nor bad (e.g. pace): don't colour it. */
  neutral?: boolean;
}) {
  const ref = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const W = 560;
  const H = height;
  const pad = { l: 34, r: 12, t: 12, b: 22 };
  const [min, max] = useMemo(() => {
    if (domain) return domain;
    const ys = points.map((p) => p.y).concat(target ? [target.value] : []);
    const lo = Math.min(...ys);
    const hi = Math.max(...ys);
    const span = hi - lo || Math.max(1, hi * 0.2);
    return [Math.max(0, Math.floor(lo - span * 0.15)), Math.ceil(hi + span * 0.15)];
  }, [points, domain, target]);

  if (points.length === 0)
    return (
      <div className="card p-5">
        <div className="font-display text-[16px] font-semibold tracking-[-0.4px] text-ink">{title}</div>
        <div className="h-24 flex items-center justify-center text-[12px] text-muted">Not enough data yet</div>
      </div>
    );

  const x = (i: number) => pad.l + (points.length === 1 ? (W - pad.l - pad.r) / 2 : (i / (points.length - 1)) * (W - pad.l - pad.r));
  const y = (v: number) => pad.t + (1 - (v - min) / (max - min || 1)) * (H - pad.t - pad.b);
  const path = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.y).toFixed(1)}`).join(" ");
  const ticks = [min, (min + max) / 2, max];
  const last = points[points.length - 1];
  const first = points[0];
  const change = points.length > 1 ? last.y - first.y : null;
  const better = change === null ? null : lowerIsBetter ? change < 0 : change > 0;

  const onMove = (e: React.PointerEvent) => {
    const rect = ref.current!.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * W;
    let best = 0;
    for (let i = 1; i < points.length; i++) if (Math.abs(x(i) - px) < Math.abs(x(best) - px)) best = i;
    setHover(best);
  };
  const hp = hover === null ? null : points[hover];

  return (
    <div className="card p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <div className="font-display text-[16px] font-semibold tracking-[-0.4px] text-ink">{title}</div>
        <div className="text-[12px] text-muted tabular-nums">
          latest <span className="text-ink font-medium">{fmt(last.y)}{unit}</span>
          {change !== null && Math.abs(change) >= 0.05 && (
            <span className={`ml-2 ${neutral ? "text-ink-2" : better ? "text-good-ink" : "text-bad"}`}>
              {change > 0 ? "+" : ""}
              {fmt(change)}
              {unit} since first
            </span>
          )}
        </div>
      </div>
      <div className="relative mt-2">
        <svg ref={ref} viewBox={`0 0 ${W} ${H}`} className="w-full h-auto touch-none" onPointerMove={onMove} onPointerLeave={() => setHover(null)} role="img" aria-label={`${title} trend`}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="var(--grid)" strokeWidth={1} />
              <text x={pad.l - 6} y={y(t) + 3} textAnchor="end" fontSize={10} fill="var(--muted)">
                {fmt(t)}
              </text>
            </g>
          ))}
          {target && target.value >= min && target.value <= max && (
            <g>
              <line x1={pad.l} x2={W - pad.r} y1={y(target.value)} y2={y(target.value)} stroke="var(--muted)" strokeDasharray="3 4" strokeWidth={1} />
              <text x={W - pad.r} y={y(target.value) - 4} textAnchor="end" fontSize={10} fill="var(--muted)">
                {target.label}
              </text>
            </g>
          )}
          <path d={path} fill="none" stroke="var(--chart-1)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          {points.map((p, i) => (
            <circle key={i} cx={x(i)} cy={y(p.y)} r={hover === i ? 5 : points.length > 30 ? 0 : 3} fill="var(--chart-1)" stroke="var(--surface)" strokeWidth={2} />
          ))}
          {hp && <line x1={x(hover!)} x2={x(hover!)} y1={pad.t} y2={H - pad.b} stroke="var(--muted)" strokeWidth={1} opacity={0.5} />}
          <text x={pad.l} y={H - 6} fontSize={10} fill="var(--muted)">
            {shortDate(first.x)}
          </text>
          {points.length > 1 && (
            <text x={W - pad.r} y={H - 6} fontSize={10} fill="var(--muted)" textAnchor="end">
              {shortDate(last.x)}
            </text>
          )}
        </svg>
        {hp && (
          <div
            className="pointer-events-none absolute -top-2 z-10 -translate-x-1/2 -translate-y-full rounded-[10px] bg-ink px-3 py-2 text-[12px] text-white"
            style={{ left: `${(x(hover!) / W) * 100}%` }}
          >
            <div className="font-semibold tabular-nums">
              {fmt(hp.y)}
              {unit}
            </div>
            <div className="text-white/60">{hp.label ?? shortDate(hp.x)}</div>
          </div>
        )}
      </div>
    </div>
  );
}

const fmt = (n: number) => (Math.abs(n) >= 20 ? Math.round(n).toString() : (Math.round(n * 10) / 10).toString());
const shortDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });

/** Skill ratings as horizontal bars (magnitude, one hue), grouped by skill family. */
export function SkillBars({ ratings, compact }: { ratings: SkillRating[]; compact?: boolean }) {
  const byId = Object.fromEntries(ratings.map((r) => [r.skill, r]));
  const groups = [...new Set(SKILLS.map((s) => s.group))];
  return (
    <div className={compact ? "space-y-2" : "space-y-4"}>
      {groups.map((g) => (
        <div key={g}>
          {!compact && <div className="eyebrow mb-1.5">{g}</div>}
          <div className="space-y-1.5">
            {SKILLS.filter((s) => s.group === g).map((s) => {
              const r = byId[s.id];
              const val = r?.rating ?? null;
              return (
                <div key={s.id} className="group flex items-center gap-3" title={`${s.label}: ${s.blurb}${r?.reps ? ` — ${r.reps} scored reps` : ""}`}>
                  <div className={`${compact ? "w-40" : "w-48"} shrink-0 truncate text-[12px] text-ink-2`}>{s.label}</div>
                  <div className="relative h-1.5 flex-1 rounded-full bg-bg">
                    {val !== null && <div className="absolute inset-y-0 left-0 rounded-full bg-[var(--chart-1)] transition-all duration-700" style={{ width: `${Math.max(3, val)}%` }} />}
                    <div className="absolute inset-y-[-4px] left-[70%] w-px bg-black/25" title="7 out of 10 = solid professional" />
                  </div>
                  <div className="w-16 shrink-0 text-right text-[12px] tabular-nums">
                    {val === null ? (
                      <span className="text-muted">—</span>
                    ) : (
                      <>
                        {/* Shown out of 10, like every other score in the app. */}
                        <span className="text-ink font-medium">{(val / 10).toFixed(1)}</span>
                        {r.delta !== null && Math.abs(r.delta) >= 1 && (
                          <span className={`ml-1 ${r.delta > 0 ? "text-good-ink" : "text-bad"}`}>
                            {r.delta > 0 ? "▲" : "▼"}
                            {(Math.abs(r.delta) / 10).toFixed(1)}
                          </span>
                        )}
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
