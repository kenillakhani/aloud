import type { ReactNode } from "react";
import { AlertTriangle, CheckCircle2, CircleDot, Loader2 } from "lucide-react";
import { DIFFICULTY, type Level } from "../../../shared/scenarios";
import { rateMetric, type SpeechMetrics } from "../../../shared/metrics";
import { scoreTone } from "../lib/format";

export function Spinner({ label, className = "" }: { label?: string; className?: string }) {
  return (
    <div className={`flex items-center gap-2 text-muted text-sm ${className}`}>
      <Loader2 className="size-4 animate-spin" /> {label}
    </div>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="card border-bad/40 bg-bad-soft p-4 text-sm flex items-start gap-3">
      <AlertTriangle className="size-4 text-bad mt-0.5 shrink-0" />
      <div className="flex-1 text-ink">{message}</div>
      {onRetry && (
        <button className="btn btn-ghost !py-1 !px-2 text-xs" onClick={onRetry}>
          Retry
        </button>
      )}
    </div>
  );
}

export function LevelBadge({ level, compact }: { level: Level; compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-line px-2 py-0.5 text-xs text-ink-2" title={DIFFICULTY[level].behaviour}>
      <span className="flex gap-0.5" aria-hidden>
        {[1, 2, 3, 4, 5].map((i) => (
          <span key={i} className={`h-2.5 w-1 rounded-full ${i <= level ? "bg-accent" : "bg-line"}`} />
        ))}
      </span>
      {compact ? `L${level}` : `L${level} · ${DIFFICULTY[level].name}`}
    </span>
  );
}

const TONE_CLASSES = {
  good: "text-good",
  warn: "text-warn",
  bad: "text-bad",
  none: "text-muted",
} as const;

export function ScoreRing({ score, size = 96, label }: { score: number | null; size?: number; label?: string }) {
  const tone = scoreTone(score);
  const r = size / 2 - 7;
  const c = 2 * Math.PI * r;
  const pct = score === null ? 0 : Math.max(0, Math.min(1, score / 10));
  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--border)" strokeWidth={6} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth={6}
          strokeLinecap="round"
          strokeDasharray={`${c * pct} ${c}`}
          className={`${TONE_CLASSES[tone]} transition-all duration-700`}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-semibold tabular-nums text-ink" style={{ fontSize: size / 3.4 }}>
          {score === null ? "–" : score.toFixed(1)}
        </span>
        {label && <span className="text-[10px] text-muted uppercase tracking-wider">{label}</span>}
      </div>
    </div>
  );
}

const RATING_UI = {
  good: { icon: CheckCircle2, cls: "text-good", text: "on target" },
  ok: { icon: CircleDot, cls: "text-warn", text: "okay" },
  work: { icon: AlertTriangle, cls: "text-bad", text: "work on it" },
} as const;

function MetricTile({ label, value, unit, rating, hint }: { label: string; value: string; unit?: string; rating: "good" | "ok" | "work" | null; hint: string }) {
  const r = rating ? RATING_UI[rating] : null;
  return (
    <div className="rounded-xl bg-surface-2 px-3 py-2.5 min-w-0" title={hint}>
      <div className="text-[11px] text-muted">{label}</div>
      <div className="flex items-baseline gap-1 mt-0.5">
        <span className="text-lg font-semibold tabular-nums text-ink">{value}</span>
        {unit && <span className="text-xs text-muted">{unit}</span>}
      </div>
      {r && (
        <div className={`mt-0.5 flex items-center gap-1 text-[11px] ${r.cls}`}>
          <r.icon className="size-3" /> {r.text}
        </div>
      )}
    </div>
  );
}

export function MetricStrip({ m, sttSource }: { m: SpeechMetrics; sttSource?: string | null }) {
  const fillerNote = sttSource === "browser" ? " (browser recognition drops some 'um/uh', so this may undercount)" : "";
  return (
    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
      <MetricTile label="Pace" value={m.wpm === null ? "–" : String(m.wpm)} unit="wpm" rating={rateMetric("wpm", m.wpm)} hint="Words per minute. Conversational sweet spot is roughly 120–160." />
      <MetricTile
        label="Fillers"
        value={m.fillersPerMin === null ? String(m.fillerCount) : String(m.fillersPerMin)}
        unit={m.fillersPerMin === null ? "total" : "/min"}
        rating={rateMetric("fillersPerMin", m.fillersPerMin)}
        hint={`um, uh, you know, basically… Under 2 per minute sounds polished.${fillerNote}`}
      />
      <MetricTile label="Time to start" value={m.latencySeconds === null ? "–" : String(m.latencySeconds)} unit="s" rating={rateMetric("latencySeconds", m.latencySeconds)} hint="How long before your first word. Under 2s feels confident; use a bridge phrase to buy time." />
      <MetricTile label="Long pauses" value={String(m.longPauseCount)} unit="≥2s" rating={m.timingSource === "none" ? null : rateMetric("longPauseCount", m.longPauseCount)} hint="Silences of 2 seconds or more in the middle of your answer." />
      <MetricTile label="Hedges" value={String(m.hedgeCount)} rating={rateMetric("hedgeCount", m.hedgeCount)} hint="I think, maybe, kind of, sort of, I guess… Fine occasionally; costly in recommendations." />
    </div>
  );
}

export function Section({ title, eyebrow, children, action }: { title?: string; eyebrow?: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="space-y-3">
      {(title || eyebrow) && (
        <div className="flex items-end justify-between gap-4">
          <div>
            {eyebrow && <div className="eyebrow">{eyebrow}</div>}
            {title && <h2 className="text-lg font-semibold text-ink">{title}</h2>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function EmptyState({ icon: Icon, title, body, action }: { icon: typeof CircleDot; title: string; body: string; action?: ReactNode }) {
  return (
    <div className="card p-8 text-center">
      <Icon className="size-8 text-muted mx-auto" />
      <div className="mt-3 font-medium text-ink">{title}</div>
      <p className="mt-1 text-sm text-muted max-w-sm mx-auto">{body}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Trend({ trend }: { trend: "improving" | "worsening" | "stable" | "new" }) {
  const map = {
    improving: { t: "↓ improving", c: "text-good" },
    worsening: { t: "↑ more often", c: "text-bad" },
    stable: { t: "→ steady", c: "text-muted" },
    new: { t: "• recent", c: "text-warn" },
  } as const;
  return <span className={`text-xs ${map[trend].c}`}>{map[trend].t}</span>;
}
