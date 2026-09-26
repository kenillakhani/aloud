import { useState } from "react";
import { Loader2, Sparkles } from "lucide-react";
import { api } from "../lib/api";
import { useLoad } from "../lib/hooks";
import { useStartSession } from "../lib/start";
import { ErrorBox, LevelBadge, Section, Spinner } from "../components/ui";
import { CATEGORIES, DIFFICULTY, DRILL_TIMING, DRILL_TYPES, SCENARIOS, type Level } from "../../../shared/scenarios";
import { FRAMEWORKS, skillById } from "../../../shared/skills";

export default function Practice() {
  const [tab, setTab] = useState<"scenarios" | "drills">("scenarios");
  const [override, setOverride] = useState<Level | 0>(0);
  const [category, setCategory] = useState<string>("all");
  const { data, error, loading } = useLoad(() => api.dashboard());
  const { start, pending, error: startError } = useStartSession();
  const levels = data?.levels ?? {};
  const levelOf = (key: string) => (override || levels[key] || 2) as Level;

  return (
    <div className="space-y-6 fade-up">
      <header>
        <h1 className="font-display text-3xl text-ink">Practice</h1>
        <p className="mt-1 text-ink-2">Conversations build real-time thinking under pressure. Drills isolate one skill in a single minute.</p>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-line p-1">
          {(["scenarios", "drills"] as const).map((t) => (
            <button key={t} onClick={() => setTab(t)} className={`rounded-lg px-4 py-1.5 text-sm capitalize ${tab === t ? "bg-accent text-accent-fg" : "text-ink-2 hover:text-ink"}`}>
              {t === "scenarios" ? "Conversations" : "Drills"}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-2 text-sm text-ink-2">
          Difficulty
          <select className="input !w-auto !py-1.5" value={override} onChange={(e) => setOverride(Number(e.target.value) as Level | 0)}>
            <option value={0}>Adaptive (your level)</option>
            {([1, 2, 3, 4, 5] as Level[]).map((l) => (
              <option key={l} value={l}>
                L{l} · {DIFFICULTY[l].name}
              </option>
            ))}
          </select>
        </label>
      </div>

      {startError && <ErrorBox message={startError} />}
      {error && <ErrorBox message={error} />}
      {loading && !data && <Spinner />}

      {tab === "scenarios" ? (
        <>
          <div className="flex flex-wrap gap-2">
            {[{ id: "all", label: "All" }, ...CATEGORIES].map((c) => (
              <button
                key={c.id}
                onClick={() => setCategory(c.id)}
                className={`rounded-full border px-3 py-1 text-sm ${category === c.id ? "border-accent bg-accent-soft text-ink" : "border-line text-ink-2 hover:bg-surface-2"}`}
              >
                {c.label}
              </button>
            ))}
          </div>
          {CATEGORIES.filter((c) => category === "all" || c.id === category).map((c) => {
            const list = SCENARIOS.filter((s) => s.category === c.id);
            return (
              <Section key={c.id} title={c.label} action={<LevelBadge level={levelOf(c.id)} />}>
                <div className="grid md:grid-cols-2 gap-3">
                  {list.map((s) => (
                    <button
                      key={s.id}
                      disabled={!!pending}
                      onClick={() => start({ kind: "scenario", scenarioId: s.id, difficulty: override || undefined }, s.id)}
                      className="card group p-4 text-left transition-colors hover:border-accent/50 disabled:opacity-60"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="font-medium text-ink">{s.title}</div>
                        {pending === s.id && <Loader2 className="size-4 animate-spin text-accent" />}
                      </div>
                      <p className="mt-1 text-sm text-ink-2">{s.summary}</p>
                      <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                        <span>
                          with {s.counterpart.name}, {s.counterpart.role}
                        </span>
                        <span>·</span>
                        {s.targetSkills.slice(0, 3).map((k) => (
                          <span key={k} className="rounded-full bg-surface-2 px-2 py-0.5">
                            {skillById[k].label}
                          </span>
                        ))}
                      </div>
                    </button>
                  ))}
                </div>
              </Section>
            );
          })}
          <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
            <div>
              <div className="font-medium text-ink">Want something new?</div>
              <p className="text-sm text-ink-2">Generate a fresh conversation built around your current weaknesses.</p>
            </div>
            <button className="btn btn-primary" disabled={!!pending} onClick={() => start({ kind: "targeted", difficulty: override || undefined }, "targeted")}>
              {pending === "targeted" ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} Generate targeted scenario
            </button>
          </div>
        </>
      ) : (
        <div className="grid md:grid-cols-2 gap-3">
          {DRILL_TYPES.map((d) => {
            const level = levelOf(`drill:${d.id}`);
            const t = DRILL_TIMING[level];
            return (
              <button
                key={d.id}
                disabled={!!pending}
                onClick={() => start({ kind: "drill", drillType: d.id, difficulty: override || undefined }, d.id)}
                className="card p-4 text-left transition-colors hover:border-accent/50 disabled:opacity-60"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="font-medium text-ink">{d.label}</div>
                  {pending === d.id ? <Loader2 className="size-4 animate-spin text-accent" /> : <LevelBadge level={level} compact />}
                </div>
                <p className="mt-1 text-sm text-ink-2">{d.blurb}</p>
                <div className="mt-3 text-xs text-muted">
                  {t.prepSeconds}s prep · ~{t.speakSeconds}s answer{t.followUps ? ` · ${t.followUps} follow-up${t.followUps > 1 ? "s" : ""}` : ""} · structure: {FRAMEWORKS[d.framework].name}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
