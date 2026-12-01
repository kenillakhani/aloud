import { Check } from "lucide-react";
import type { Mastery } from "../../../shared/plan";

/** The mastery checklist for one target: concrete, countable, nothing vague. */
export function MasteryChecklist({ mastery, compact }: { mastery: Mastery; compact?: boolean }) {
  return (
    <div>
      <div className="flex items-center justify-between">
        <span className="eyebrow">Mastery</span>
        <span className="font-display text-[16px] font-semibold tabular-nums text-ink">{mastery.percent}%</span>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-ink/10">
        <div className="h-full rounded-full bg-ink transition-[width] duration-500" style={{ width: `${mastery.percent}%` }} />
      </div>
      {!compact && (
        <ul className="mt-4 space-y-2">
          {mastery.checks.map((c) => (
            <li key={c.key} className="flex items-center gap-3">
              <span className={`flex size-5 shrink-0 items-center justify-center rounded-full ${c.done ? "bg-good-soft text-good-ink" : "border border-ink/20 text-muted"}`}>
                {c.done ? <Check className="size-3" /> : null}
              </span>
              <span className={c.done ? "text-ink-2" : "text-ink"}>{c.label}</span>
              <span className="ml-auto text-[12px] tabular-nums text-muted">
                {c.have} / {c.need}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
