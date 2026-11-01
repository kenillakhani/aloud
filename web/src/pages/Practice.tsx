import { useState } from "react";
import { Loader2 } from "lucide-react";
import { api } from "../lib/api";
import { useLoad } from "../lib/hooks";
import { useStartSession } from "../lib/start";
import { Select } from "../components/Select";
import { ArrowButton, ErrorBox, LevelBadge, PageTitle, Section, Spinner } from "../components/ui";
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
    <div className="fade-up space-y-8">
      <PageTitle title="Practice" sub="Conversations build real-time thinking under pressure. Drills isolate one skill in a single minute.">
        <div className="flex items-center gap-3 text-ink-2">
          Difficulty
          <Select<Level | 0>
            className="w-[230px]"
            align="right"
            label="Difficulty"
            value={override}
            options={[{ value: 0, label: "Adaptive (your level)" }, ...([1, 2, 3, 4, 5] as Level[]).map((l) => ({ value: l, label: `L${l} · ${DIFFICULTY[l].name}` }))]}
            onChange={setOverride}
          />
        </div>
      </PageTitle>

      <div className="flex flex-wrap gap-2" role="tablist">
        {(["scenarios", "drills"] as const).map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className="tab-pill">
            {t === "scenarios" ? "Conversations" : "Drills"}
          </button>
        ))}
      </div>

      {startError && <ErrorBox message={startError} />}
      {error && <ErrorBox message={error} />}
      {loading && !data && <Spinner />}

      {tab === "scenarios" ? (
        <>
          <div className="flex flex-wrap gap-2">
            {[{ id: "all", label: "All" }, ...CATEGORIES].map((c) => (
              <button key={c.id} aria-pressed={category === c.id} onClick={() => setCategory(c.id)} className={`chip ${category === c.id ? "" : "!bg-white hover:!bg-panel"}`}>
                {c.label}
              </button>
            ))}
          </div>
          {CATEGORIES.filter((c) => category === "all" || c.id === category).map((c) => {
            const list = SCENARIOS.filter((s) => s.category === c.id);
            return (
              <Section key={c.id} title={c.label} action={<LevelBadge level={levelOf(c.id)} />}>
                <div className="hairline-grid -mx-[15px] grid-cols-1 md:mx-0 md:grid-cols-2 md:overflow-hidden md:rounded-[20px] md:border-x md:border-line xl:grid-cols-3">
                  {list.map((s) => (
                    <button
                      key={s.id}
                      disabled={!!pending}
                      onClick={() => start({ kind: "scenario", scenarioId: s.id, difficulty: override || undefined }, s.id)}
                      className="group flex flex-col p-5 text-left transition-colors duration-300 hover:bg-bg disabled:opacity-60 md:p-6"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="t-h6 font-display font-semibold text-ink">{s.title}</div>
                        {pending === s.id && <Loader2 className="size-4 shrink-0 animate-spin" />}
                      </div>
                      <p className="mt-2 flex-1 text-ink-2">{s.summary}</p>
                      <div className="mt-4 text-[12px] text-muted">
                        with {s.counterpart.name}, {s.counterpart.role}
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {s.targetSkills.slice(0, 3).map((k) => (
                          <span key={k} className="rounded-[6px] bg-bg px-2.5 py-1 text-[12px] text-ink transition-colors group-hover:bg-white">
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
          <section className="band flex flex-wrap items-center justify-between gap-6 rounded-[30px] px-6 py-8 md:px-10">
            <div>
              <div className="t-h5 font-display font-semibold">Want something new?</div>
              <p className="mt-1 text-white/70">Generate a fresh conversation built around your current weaknesses.</p>
            </div>
            <ArrowButton light disabled={!!pending} busy={pending === "targeted"} onClick={() => start({ kind: "targeted", difficulty: override || undefined }, "targeted")}>
              Generate targeted scenario
            </ArrowButton>
          </section>
        </>
      ) : (
        <div className="hairline-grid -mx-[15px] grid-cols-1 md:mx-0 md:grid-cols-2 md:overflow-hidden md:rounded-[20px] md:border-x md:border-line xl:grid-cols-4">
          {DRILL_TYPES.map((d) => {
            const level = levelOf(`drill:${d.id}`);
            const t = DRILL_TIMING[level];
            return (
              <button
                key={d.id}
                disabled={!!pending}
                onClick={() => start({ kind: "drill", drillType: d.id, difficulty: override || undefined }, d.id)}
                className="flex flex-col p-5 text-left transition-colors duration-300 hover:bg-bg disabled:opacity-60 md:p-6"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="t-h6 font-display font-semibold text-ink">{d.label}</div>
                  {pending === d.id ? <Loader2 className="size-4 shrink-0 animate-spin" /> : <LevelBadge level={level} compact />}
                </div>
                <p className="mt-2 flex-1 text-ink-2">{d.blurb}</p>
                <div className="mt-4 text-[12px] text-muted">
                  {t.prepSeconds}s prep · ~{t.speakSeconds}s answer
                  {t.followUps ? ` · ${t.followUps} follow-up${t.followUps > 1 ? "s" : ""}` : ""}
                </div>
                <div className="mt-1 text-[12px] text-ink">Structure: {FRAMEWORKS[d.framework].name}</div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
