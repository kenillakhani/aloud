import type { ReactNode } from "react";
import { AlertTriangle, ArrowUpRight, CheckCircle2, CircleDot, Loader2 } from "lucide-react";
import { DIFFICULTY, type Level } from "../../../shared/scenarios";
import { rateMetric, type SpeechMetrics } from "../../../shared/metrics";
import { scoreTone } from "../lib/format";

export function Spinner({ label, className = "" }: { label?: string; className?: string }) {
  return (
    <div className={`flex items-center gap-2 text-muted ${className}`}>
      <Loader2 className="size-4 animate-spin" /> {label}
    </div>
  );
}

/** Form-error style: error rust on its pale tint. */
export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex items-start gap-3 rounded-[15px] bg-bad-soft p-4 text-rust">
      <AlertTriangle className="mt-0.5 size-4 shrink-0" />
      <div className="flex-1">{message}</div>
      {onRetry && (
        <button className="btn btn-ghost btn-sm" onClick={onRetry}>
          Retry
        </button>
      )}
    </div>
  );
}

/** Neutral notice on white, used for setup hints. */
export function Notice({ children }: { children: ReactNode }) {
  return <div className="rounded-[15px] bg-bad-soft p-4 text-rust">{children}</div>;
}

/** Signature text link: accent dot, label, underline on hover. */
export function DotLink({ children, onClick, className = "" }: { children: ReactNode; onClick?: () => void; className?: string }) {
  return (
    <button type="button" className={`dot-link ${className}`} onClick={onClick}>
      <span>{children}</span>
    </button>
  );
}

/** Arrow pill: the editorial CTA. */
export function ArrowButton({
  children,
  onClick,
  disabled,
  light,
  busy,
}: {
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  light?: boolean;
  busy?: boolean;
}) {
  return (
    <button type="button" className={`btn-arrow ${light ? "btn-arrow-light" : ""}`} onClick={onClick} disabled={disabled}>
      {children}
      <span className="badge">{busy ? <Loader2 className="size-4 animate-spin" /> : <ArrowUpRight className="size-[18px]" />}</span>
    </button>
  );
}

export function LevelBadge({ level, compact, onDark }: { level: Level; compact?: boolean; onDark?: boolean }) {
  return (
    <span
      className={`inline-flex h-[26px] items-center gap-1.5 rounded-[6px] px-2.5 text-[12px] ${onDark ? "bg-white/15 text-white" : "bg-bg text-ink"}`}
      title={DIFFICULTY[level].behaviour}
    >
      <span className="flex gap-0.5" aria-hidden>
        {[1, 2, 3, 4, 5].map((i) => (
          <span key={i} className={`h-2.5 w-1 rounded-full ${i <= level ? (onDark ? "bg-white" : "bg-ink") : onDark ? "bg-white/25" : "bg-black/15"}`} />
        ))}
      </span>
      {compact ? `L${level}` : `L${level} · ${DIFFICULTY[level].name}`}
    </span>
  );
}

const TONE_STROKE = { good: "var(--good)", warn: "var(--text)", bad: "var(--bad)", none: "var(--muted)" } as const;

export function ScoreRing({ score, size = 96, label, onDark }: { score: number | null; size?: number; label?: string; onDark?: boolean }) {
  const tone = scoreTone(score);
  const r = size / 2 - 6;
  const c = 2 * Math.PI * r;
  const pct = score === null ? 0 : Math.max(0, Math.min(1, score / 10));
  const stroke = onDark && tone === "warn" ? "#fff" : TONE_STROKE[tone];
  return (
    <div className="relative inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={onDark ? "rgb(255 255 255 / 0.18)" : "rgb(0 0 0 / 0.08)"} strokeWidth={5} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={stroke}
          strokeWidth={5}
          strokeLinecap="round"
          strokeDasharray={`${c * pct} ${c}`}
          style={{ transition: "stroke-dasharray .8s var(--ease)" }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className={`font-display font-semibold tabular-nums tracking-[-0.4px] ${onDark ? "text-white" : "text-ink"}`} style={{ fontSize: size / 3.2 }}>
          {score === null ? "–" : score.toFixed(1)}
        </span>
        {label && <span className={`text-[12px] ${onDark ? "text-white/70" : "text-muted"}`}>{label}</span>}
      </div>
    </div>
  );
}

const RATING_UI = {
  good: { icon: CheckCircle2, cls: "text-good", text: "on target" },
  ok: { icon: CircleDot, cls: "text-muted", text: "okay" },
  work: { icon: AlertTriangle, cls: "text-bad", text: "work on it" },
} as const;

function MetricTile({ label, value, unit, rating, hint }: { label: string; value: string; unit?: string; rating: "good" | "ok" | "work" | null; hint: string }) {
  const r = rating ? RATING_UI[rating] : null;
  return (
    <div className="min-w-0 bg-white px-5 py-4" title={hint}>
      <div className="text-[12px] text-muted">{label}</div>
      <div className="mt-1 flex items-baseline gap-1">
        <span className="font-display text-[30px] font-semibold leading-none tracking-[-0.4px] tabular-nums text-ink">{value}</span>
        {unit && <span className="text-[12px] text-muted">{unit}</span>}
      </div>
      {r && (
        <div className={`mt-2 flex items-center gap-1 text-[12px] ${r.cls}`}>
          <r.icon className="size-3" /> {r.text}
        </div>
      )}
    </div>
  );
}

/** Five delivery numbers in a hairline grid (cells touch, 1px lines). */
export function MetricStrip({ m, sttSource }: { m: SpeechMetrics; sttSource?: string | null }) {
  const fillerNote = sttSource === "browser" ? " (browser recognition drops some 'um/uh', so this may undercount)" : "";
  return (
    <div className="hairline-grid grid-cols-2 overflow-hidden rounded-[20px] border-x border-line sm:grid-cols-5">
      <MetricTile label="Pace" value={m.wpm === null ? "–" : String(m.wpm)} unit="words/min" rating={rateMetric("wpm", m.wpm)} hint="Words per minute. A comfortable speaking pace is roughly 120–160." />
      <MetricTile
        label="Fillers"
        value={m.fillersPerMin === null ? String(m.fillerCount) : String(m.fillersPerMin)}
        unit={m.fillersPerMin === null ? "total" : "/min"}
        rating={rateMetric("fillersPerMin", m.fillersPerMin)}
        hint={`um, uh, you know, basically… Under 2 per minute sounds polished.${fillerNote}`}
      />
      <MetricTile label="Time to start" value={m.latencySeconds === null ? "–" : String(m.latencySeconds)} unit="s" rating={rateMetric("latencySeconds", m.latencySeconds)} hint="How long before your first word. Under 2s feels confident; use a bridge phrase to buy time." />
      <MetricTile label="Long pauses" value={String(m.longPauseCount)} unit="≥2s" rating={m.timingSource === "none" ? null : rateMetric("longPauseCount", m.longPauseCount)} hint="Silences of 2 seconds or more in the middle of your answer." />
      <MetricTile label="Softening words" value={String(m.hedgeCount)} rating={rateMetric("hedgeCount", m.hedgeCount)} hint="I think, maybe, kind of, sort of, I guess… Fine sometimes; they weaken a recommendation." />
    </div>
  );
}

/** Section head: heading left, optional aside (paragraph or dot link) right, bottom-aligned. */
export function Section({ title, eyebrow, children, action }: { title?: string; eyebrow?: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="space-y-5">
      {(title || eyebrow) && (
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
          <div>
            {eyebrow && <div className="eyebrow mb-1">{eyebrow}</div>}
            {title && <h2 className="t-h5 text-ink">{title}</h2>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function PageTitle({ title, sub, children }: { title: ReactNode; sub?: ReactNode; children?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
      <div>
        <h1 className="t-h3 text-ink">{title}</h1>
        {sub && <p className="mt-3 max-w-[560px] text-[16px] text-ink-2">{sub}</p>}
      </div>
      {children}
    </header>
  );
}

export function EmptyState({ icon: Icon, title, body, action }: { icon: typeof CircleDot; title: string; body: string; action?: ReactNode }) {
  return (
    <div className="sheet px-6 py-14 text-center">
      <span className="icon-btn mx-auto !size-14">
        <Icon className="size-6" />
      </span>
      <div className="t-h6 mt-4 font-display font-semibold text-ink">{title}</div>
      <p className="mx-auto mt-2 max-w-sm text-ink-2">{body}</p>
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}

export function Trend({ trend }: { trend: "improving" | "worsening" | "stable" | "new" }) {
  const map = {
    improving: { t: "↓ improving", c: "text-good-ink" },
    worsening: { t: "↑ more often", c: "text-bad" },
    stable: { t: "→ steady", c: "text-muted" },
    new: { t: "recent", c: "text-ink-2" },
  } as const;
  return <span className={`text-[12px] ${map[trend].c}`}>{map[trend].t}</span>;
}

/** Toggle: black track when on. */
export function Switch({ value, onChange, label }: { value: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={value}
      aria-label={label}
      onClick={() => onChange(!value)}
      className={`relative inline-flex h-[26px] w-[46px] shrink-0 items-center rounded-[40px] p-[3px] transition-colors duration-300 ${value ? "bg-ink" : "bg-[#d4d4d8]"}`}
    >
      <span
        className="block h-[20px] w-[20px] rounded-full bg-white shadow-[0_1px_3px_rgb(0_0_0/0.25)]"
        style={{ transform: `translateX(${value ? 20 : 0}px)`, transition: "transform .5s var(--ease)" }}
      />
    </button>
  );
}
