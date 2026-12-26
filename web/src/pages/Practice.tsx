import { useState } from "react";
import { AudioLines, BookOpen, Crosshair, Hammer, Loader2, MessageSquare, Zap } from "lucide-react";
import { Link, useNavigate } from "react-router";
import { api } from "../lib/api";
import { useLoad } from "../lib/hooks";
import { useStartSession } from "../lib/start";
import { Select } from "../components/Select";
import { ArrowButton, ErrorBox, LevelBadge, PageTitle, Section, Spinner } from "../components/ui";
import { CATEGORIES, DIFFICULTY, DRILL_TIMING, DRILL_TYPES, SCENARIOS, scenarioById, type Level, type Scenario } from "../../../shared/scenarios";
import { personaById } from "../../../shared/personas";
import { FRAMEWORKS, skillById } from "../../../shared/skills";

export default function Practice() {
  const [tab, setTab] = useState<"scenarios" | "drills">("scenarios");
  const [override, setOverride] = useState<Level | 0>(0);
  const [picked, setCategory] = useState<string | null>(null);
  const { data, error, loading } = useLoad(() => api.dashboard());
  const { start, pending, error: startError } = useStartSession();
  const levels = data?.levels ?? {};
  const levelOf = (key: string) => (override || levels[key] || 2) as Level;
  const persona = data?.profile.persona ? personaById[data.profile.persona] : null;
  const forYou = persona?.scenarioIds.length ? persona : null;
  const category = picked ?? (forYou ? "foryou" : "all");
  const { data: planView } = useLoad(() => api.plan());
  const target = planView?.plan?.status === "active" ? planView.plan.targets.find((t) => t.status === "active") : undefined;

  const grid = (list: Scenario[], perCardLevel: boolean) => (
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
            {pending === s.id ? <Loader2 className="size-4 shrink-0 animate-spin" /> : perCardLevel ? <LevelBadge level={levelOf(s.category)} compact /> : null}
          </div>
          <p className="mt-2 flex-1 text-pretty text-ink-2">{s.summary}</p>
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
  );

  return (
    <div className="fade-up space-y-8">
      <PageTitle
        title="Free practice"
        sub={
          target
            ? `Anything you do here also counts toward your current target: ${target.title}.`
            : "Practise whatever you need. Conversations build thinking under pressure; drills train one skill in a minute."
        }
      >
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

      <QuickPractice pending={pending} start={start} />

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
            {[...(forYou ? [{ id: "foryou", label: `For you · ${forYou.label}` }] : []), { id: "all", label: "All" }, ...CATEGORIES].map((c) => (
              <button key={c.id} aria-pressed={category === c.id} onClick={() => setCategory(c.id)} className={`chip ${category === c.id ? "" : "!bg-white hover:!bg-panel"}`}>
                {c.label}
              </button>
            ))}
          </div>
          {category === "foryou" && forYou ? (
            <Section title={`Built for ${forYou.label}`} action={<p className="max-w-[402px] text-ink-2">{forYou.tagline}</p>}>
              {grid(forYou.scenarioIds.map((id) => scenarioById[id]).filter(Boolean), true)}
            </Section>
          ) : (
            CATEGORIES.filter((c) => category === "all" || c.id === category).map((c) => (
              <Section key={c.id} title={c.label} action={<LevelBadge level={levelOf(c.id)} />}>
                {grid(
                  SCENARIOS.filter((s) => s.category === c.id),
                  false,
                )}
              </Section>
            ))
          )}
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
                <p className="mt-2 flex-1 text-pretty text-ink-2">{d.blurb}</p>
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

/** Short, optional practice: everything that isn't the plan's one focus. */
function QuickPractice({ pending, start }: { pending: string | null; start: ReturnType<typeof useStartSession>["start"] }) {
  const navigate = useNavigate();
  const [rehearsal, setRehearsal] = useState("");
  const quickRep = () => {
    const types = ["impromptu", "explain", "opinion", "answer", "objection", "pitch", "summarize"] as const;
    start({ kind: "drill", drillType: types[Math.floor(Math.random() * types.length)] }, "quick");
  };
  const tile = "group flex flex-col p-6 text-left transition-colors duration-300 hover:bg-bg disabled:opacity-60";
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_420px]">
      <div className="hairline-grid overflow-hidden rounded-[20px] border-x border-line sm:grid-cols-2">
        <button className={tile} disabled={!!pending} onClick={quickRep}>
          <span className="icon-btn">{pending === "quick" ? <Loader2 className="size-4 animate-spin" /> : <Zap className="size-4" />}</span>
          <span className="t-h6 mt-4 font-display font-semibold text-ink">Quick rep</span>
          <span className="mt-1 text-pretty text-ink-2">A random one-minute drill. Think on your feet.</span>
        </button>
        <button className={tile} onClick={() => navigate("/workshop")}>
          <span className="icon-btn">
            <Hammer className="size-4" />
          </span>
          <span className="t-h6 mt-4 font-display font-semibold text-ink">Sentence workshop</span>
          <span className="mt-1 text-pretty text-ink-2">Rebuild one of your old answers into short, strong sentences.</span>
        </button>
        <button className={tile} disabled={!!pending} onClick={() => start({ kind: "targeted" }, "targeted")}>
          <span className="icon-btn">{pending === "targeted" ? <Loader2 className="size-4 animate-spin" /> : <Crosshair className="size-4" />}</span>
          <span className="t-h6 mt-4 font-display font-semibold text-ink">A conversation for your weak spots</span>
          <span className="mt-1 text-pretty text-ink-2">A new conversation built around what you find hardest.</span>
        </button>
        <button className={tile} onClick={() => navigate("/voice")}>
          <span className="icon-btn">
            <AudioLines className="size-4" />
          </span>
          <span className="t-h6 mt-4 font-display font-semibold text-ink">Voice gym</span>
          <span className="mt-1 text-pretty text-ink-2">Melody, endings that land, and one breath per idea, with your pitch line live as you speak.</span>
        </button>
        <Link to="/phrases" className="col-span-full flex items-center gap-2 px-6 py-4 text-ink-2 transition-colors duration-300 hover:bg-bg">
          <BookOpen className="size-4" /> Your phrasebook: phrases you saved from feedback
        </Link>
      </div>
      <div className="card flex flex-col p-6">
        <div className="flex items-center gap-3">
          <span className="icon-btn">
            <MessageSquare className="size-4" />
          </span>
          <span className="t-h6 font-display font-semibold text-ink">Rehearse a real conversation</span>
        </div>
        <p className="mt-2 text-pretty text-ink-2">Got a meeting, pitch or difficult conversation coming up? Practise it before it happens.</p>
        <textarea
          className="input mt-4 min-h-24 flex-1"
          aria-label="Describe the conversation you want to rehearse"
          placeholder="e.g. Tomorrow I'm presenting our migration plan to the CTO. She's worried about downtime and cost."
          value={rehearsal}
          onChange={(e) => setRehearsal(e.target.value)}
        />
        <div className="mt-4 flex justify-end">
          <button className="btn" disabled={!rehearsal.trim() || !!pending} onClick={() => start({ kind: "rehearsal", description: rehearsal }, "rehearsal")}>
            {pending === "rehearsal" ? (
              <>
                <Loader2 className="size-4 animate-spin" /> Building the scene…
              </>
            ) : (
              "Rehearse it"
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
