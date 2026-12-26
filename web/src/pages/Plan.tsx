import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { ArrowRight, Check, ChevronDown, Loader2, Mic, RefreshCw, Target } from "lucide-react";
import { api } from "../lib/api";
import { useLoad } from "../lib/hooks";
import { ArrowButton, ErrorBox, PageTitle, Section, Spinner } from "../components/ui";
import { MasteryChecklist } from "../components/Mastery";
import { AudioClip } from "../components/AudioClip";
import Progress from "./Progress";
import { AREA_LABEL, LEVELS, type Plan, type PlanTarget } from "../../../shared/plan";
import type { PlanView, Session } from "../../../shared/types";

export default function PlanPage() {
  const { data, error, loading, setData, reload } = useLoad(() => api.plan());
  const { data: profile } = useLoad(() => api.profile());
  const notes = profile?.coachNotes;
  // /progress redirects to /plan#numbers: scroll there once the page has rendered.
  useEffect(() => {
    if (data && location.hash === "#numbers") document.getElementById("numbers")?.scrollIntoView();
  }, [data]);
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const navigate = useNavigate();

  const act = async (key: string, fn: () => Promise<PlanView | Session>) => {
    setBusy(key);
    setActionError(null);
    try {
      const out = await fn();
      if ("plan" in out && "mastery" in out) setData(out);
      else navigate(`/session/${(out as Session).id}`);
    } catch (e) {
      setActionError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  if (loading && !data) return <Spinner label="Loading your plan…" />;
  if (error || !data) return <ErrorBox message={error ?? "Failed to load"} onRetry={reload} />;
  const { plan, mastery, today, level } = data;
  const levelInfo = LEVELS.find((l) => l.id === level);

  if (!plan)
    return (
      <div className="fade-up space-y-8">
        <PageTitle title="Your plan" sub="One thing at a time, until it's automatic. Then the next." />
        <section className="band rounded-[30px] px-6 py-8 md:px-10 md:py-12">
          <h2 className="t-h4 max-w-[760px] text-white">Stop reading feedback. Start fixing one thing.</h2>
          <div className="mt-6 grid max-w-[900px] gap-4 text-white/75 md:grid-cols-3">
            <p>
              <strong className="text-white">1. Diagnose.</strong> Your coach reads every session you've done and picks 4–6 narrow targets, with your own sentences as
              examples.
            </p>
            <p>
              <strong className="text-white">2. One at a time.</strong> Practise a single target: say it right, fix it yourself, short answers, then a drill and a
              conversation. Only that target is judged.
            </p>
            <p>
              <strong className="text-white">3. Prove it.</strong> Record a benchmark now. When the targets are mastered, record it again, and hear the difference.
            </p>
          </div>
          <div className="mt-8">
            <ArrowButton light busy={busy === "build"} disabled={!!busy} onClick={() => act("build", api.buildPlan)}>
              {busy === "build" ? "Reading your sessions…" : "Build my plan"}
            </ArrowButton>
            {busy === "build" && <p className="mt-3 text-white/60">This takes about a minute. Your coach is going through everything you've said.</p>}
          </div>
        </section>
        {actionError && <ErrorBox message={actionError} />}
      </div>
    );

  const active = plan.targets.find((t) => t.status === "active");
  const masteredCount = plan.targets.filter((t) => t.status === "mastered").length;

  return (
    <div className="fade-up space-y-10">
      <PageTitle title="Your plan" sub={plan.summary}>
        {levelInfo && (
          <span className="rounded-[30px] bg-white px-4 py-2 text-ink" title={levelInfo.blurb}>
            Level: <strong>{levelInfo.label}</strong>
          </span>
        )}
      </PageTitle>
      {actionError && <ErrorBox message={actionError} />}

      {plan.status === "benchmark" && (
        <section className="band rounded-[30px] px-6 py-8 md:px-10 md:py-10">
          <div className="text-[12px] text-white/60">Step 1 of your plan</div>
          <h2 className="t-h4 mt-2 max-w-[760px] text-white">Record your benchmark</h2>
          <p className="mt-3 max-w-[640px] text-white/75">
            One 90-second answer to one question. You'll answer the same question again at the end, and compare. Don't prepare. Just talk the way you normally would.
          </p>
          <p className="mt-4 max-w-[640px] font-display text-[20px] font-semibold text-white">“{plan.benchmark.prompt}”</p>
          <div className="mt-8">
            <ArrowButton light busy={busy === "benchmark"} disabled={!!busy} onClick={() => act("benchmark", () => api.planSession("benchmark"))}>
              Record benchmark
            </ArrowButton>
          </div>
        </section>
      )}

      {active && plan.status !== "benchmark" && (
        <section className="sheet p-6 md:p-10">
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex items-center gap-2 font-semibold text-ink">
              <span className="size-1.5 rounded-full bg-signal" aria-hidden /> Your one focus
            </span>
            <span className="rounded-[6px] bg-bg px-2.5 py-1 text-[12px] text-ink">{AREA_LABEL[active.area]}</span>
            <span className="ml-auto text-[12px] text-muted">
              Target {plan.targets.indexOf(active) + 1} of {plan.targets.length}
            </span>
          </div>
          <h2 className="t-h3 mt-4 text-ink">{active.title}</h2>
          <p className="mt-2 text-[18px] text-ink">{active.goal}</p>
          <p className="mt-3 max-w-[70ch] text-pretty text-ink-2">{active.why}</p>
          <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_380px]">
            <div>
              <ArrowButton onClick={() => navigate("/train")}>Start today's focus session</ArrowButton>
              <p className="mt-3 text-muted">
                About 10 minutes: a quick refresher, say it right, fix it yourself, short answers. Then a drill or a conversation.
                {Object.keys(today).length > 0 && ` Today so far: ${Object.values(today).reduce((a, b) => a + (b ?? 0), 0)} reps.`}
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <button className="btn btn-ghost btn-sm" disabled={!!busy} onClick={() => act("drill", () => api.planSession("drill", active.id))}>
                  {busy === "drill" ? <Loader2 className="size-4 animate-spin" /> : null} Just a drill
                </button>
                <button className="btn btn-ghost btn-sm" disabled={!!busy} onClick={() => act("conversation", () => api.planSession("conversation", active.id))}>
                  {busy === "conversation" ? <Loader2 className="size-4 animate-spin" /> : null} Just a conversation
                </button>
                {active.area === "voice" && (
                  <button className="btn btn-ghost btn-sm" onClick={() => navigate("/voice")}>
                    Voice gym
                  </button>
                )}
                {active.area === "thinking" && (
                  <button className="btn btn-ghost btn-sm" onClick={() => navigate("/workshop")}>
                    Sentence workshop
                  </button>
                )}
              </div>
            </div>
            <div className="rounded-[20px] bg-bg p-5">
              {mastery[active.id] && <MasteryChecklist mastery={mastery[active.id]} />}
              {mastery[active.id]?.mastered ? (
                <button className="btn mt-5 w-full" disabled={!!busy} onClick={() => act("master", () => api.masterTarget(active.id))}>
                  <Check className="size-4" /> Mastered. Move to the next target
                </button>
              ) : (
                <button className="dot-link mt-5" disabled={!!busy} onClick={() => confirm("Mark this target as mastered and move on?") && act("master", () => api.masterTarget(active.id))}>
                  <span>I've got this already. Move on</span>
                </button>
              )}
            </div>
          </div>
        </section>
      )}

      {(plan.status === "retest" || (plan.status === "active" && masteredCount > 0)) && (
        <section className={`${plan.status === "retest" ? "band" : "card"} flex flex-wrap items-center justify-between gap-6 rounded-[30px] px-6 py-8 md:px-10`}>
          <div className="max-w-[620px]">
            <div className={`t-h5 font-display font-semibold ${plan.status === "retest" ? "text-white" : "text-ink"}`}>
              {plan.status === "retest" ? "Every target mastered. Time for the retest." : "Want to see where you are?"}
            </div>
            <p className={`mt-1 ${plan.status === "retest" ? "text-white/70" : "text-ink-2"}`}>
              Answer the benchmark question again: “{plan.benchmark.prompt}” Then compare, target by target, and listen to both.
            </p>
          </div>
          <ArrowButton light={plan.status === "retest"} busy={busy === "retest"} disabled={!!busy} onClick={() => act("retest", () => api.planSession("retest"))}>
            Record the retest
          </ArrowButton>
        </section>
      )}

      {plan.status === "complete" && <Comparison plan={plan} />}

      <Section eyebrow="The path" title="Your targets, in order">
        <div className="card divide-y divide-line overflow-hidden">
          {plan.targets.map((t, i) => (
            <TargetRow
              key={t.id}
              n={i + 1}
              target={t}
              percent={mastery[t.id]?.percent ?? 0}
              canSwitch={plan.status === "active" && t.status === "todo"}
              busy={busy === `select-${t.id}`}
              onSwitch={() => act(`select-${t.id}`, () => api.selectTarget(t.id))}
            />
          ))}
        </div>
      </Section>

      {plan.benchmarkSessionId && plan.status !== "complete" && (
        <Section eyebrow="Your starting point" title="Benchmark">
          <div className="card p-6">
            {plan.baselineNote && <p className="max-w-[70ch] text-ink-2">{plan.baselineNote}</p>}
            <BenchmarkAudio sessionId={plan.benchmarkSessionId} label="Play your benchmark" />
          </div>
        </Section>
      )}

      <section id="numbers" className="scroll-mt-28 space-y-5">
        <h2 className="t-h5 text-ink">Your numbers over time</h2>
        <Progress embedded />
      </section>

      {notes && (
        <details className="card group p-6">
          <summary className="flex cursor-pointer list-none items-center gap-2 font-display text-[16px] font-semibold tracking-[-0.4px] text-ink">
            What your coach remembers about you
            <ChevronDown className="ml-auto size-4 text-muted transition-transform group-open:rotate-180" />
          </summary>
          <p className="mt-3 max-w-[70ch] whitespace-pre-line leading-relaxed text-ink-2">{notes}</p>
        </details>
      )}

      <div className="flex justify-end border-t border-line pt-6">
        <button
          className="dot-link"
          disabled={!!busy}
          onClick={() => confirm("Build a new plan from your latest sessions? Your current progress stays in history.") && act("build", api.buildPlan)}
        >
          <span className="flex items-center gap-2">
            {busy === "build" ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />} Rebuild my plan from my latest sessions
          </span>
        </button>
      </div>
    </div>
  );
}

function TargetRow({ n, target, percent, canSwitch, busy, onSwitch }: { n: number; target: PlanTarget; percent: number; canSwitch: boolean; busy: boolean; onSwitch: () => void }) {
  const status = target.status;
  return (
    <div className="flex flex-wrap items-center gap-4 px-5 py-5 md:px-6">
      <div
        className={`flex size-10 shrink-0 items-center justify-center rounded-full font-display text-[16px] font-semibold ${
          status === "mastered" ? "bg-good-soft text-good-ink" : status === "active" ? "bg-ink text-white" : "bg-bg text-muted"
        }`}
      >
        {status === "mastered" ? <Check className="size-4" /> : status === "active" ? <Target className="size-4" /> : n}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-display text-[16px] font-semibold tracking-[-0.4px] text-ink">{target.title}</span>
          <span className="rounded-[6px] bg-bg px-2 py-0.5 text-[12px] text-ink-2">{AREA_LABEL[target.area]}</span>
          {status === "active" && <span className="rounded-[6px] bg-ink px-2 py-0.5 text-[12px] text-white">Now · {percent}%</span>}
        </div>
        <div className="mt-0.5 text-ink-2">{target.goal}</div>
      </div>
      <div className="flex items-center gap-4 text-[12px] text-muted">
        {target.baseline && (
          <span title={target.baseline.note}>
            Benchmark <strong className="text-ink">{target.baseline.score}/10</strong>
            {target.retest && (
              <>
                {" "}
                <ArrowRight className="inline size-3" /> <strong className="text-ink">{target.retest.score}/10</strong>
              </>
            )}
          </span>
        )}
        {canSwitch && (
          <button className="dot-link" disabled={busy} onClick={onSwitch}>
            <span className="flex items-center gap-1.5">{busy ? <Loader2 className="size-3.5 animate-spin" /> : null} Switch to this</span>
          </button>
        )}
      </div>
    </div>
  );
}

function BenchmarkAudio({ sessionId, label }: { sessionId: string; label: string }) {
  const { data } = useLoad(() => api.session(sessionId), [sessionId]);
  const turn = data?.turns.find((t) => t.role === "user" && t.audio);
  if (!data) return null;
  if (!turn) return <p className="mt-3 text-[12px] text-muted">No recording was kept for this one.</p>;
  return (
    <div className="mt-4 flex flex-wrap items-center gap-3">
      <span className="flex items-center gap-2 text-[12px] font-semibold text-ink">
        <Mic className="size-3.5" /> {label}
      </span>
      <AudioClip className="w-full max-w-[380px] !bg-bg" src={api.audioUrl(sessionId, turn.idx)} fallbackSeconds={turn.metrics?.speakingSeconds} />
    </div>
  );
}

function Comparison({ plan }: { plan: Plan }) {
  return (
    <section className="sheet p-6 md:p-10">
      <div className="eyebrow">Before and after</div>
      <h2 className="t-h4 mt-2 text-ink">Did it all add up?</h2>
      {plan.retestNote && <p className="mt-3 max-w-[70ch] text-[16px] text-ink-2">{plan.retestNote}</p>}
      <div className="mt-6 divide-y divide-line">
        {plan.targets.map((t) => {
          const delta = t.baseline && t.retest ? Math.round((t.retest.score - t.baseline.score) * 10) / 10 : null;
          return (
            <div key={t.id} className="flex flex-wrap items-center gap-4 py-4">
              <span className="min-w-[220px] flex-1 font-medium text-ink">{t.title}</span>
              <span className="tabular-nums text-ink-2">
                {t.baseline?.score ?? "–"} <ArrowRight className="inline size-3" /> <strong className="text-ink">{t.retest?.score ?? "–"}</strong>
              </span>
              {delta !== null && (
                <span className={`w-14 text-right text-[12px] font-semibold tabular-nums ${delta > 0 ? "text-good" : delta < 0 ? "text-bad" : "text-muted"}`}>
                  {delta > 0 ? `+${delta}` : delta}
                </span>
              )}
              {t.retest?.note && <p className="w-full text-[12px] text-muted">{t.retest.note}</p>}
            </div>
          );
        })}
      </div>
      <div className="mt-6 grid gap-4 md:grid-cols-2">
        {plan.benchmarkSessionId && (
          <div className="rounded-[20px] bg-bg p-5">
            <div className="eyebrow">Before</div>
            <BenchmarkAudio sessionId={plan.benchmarkSessionId} label="Benchmark" />
          </div>
        )}
        {plan.retestSessionId && (
          <div className="rounded-[20px] bg-bg p-5">
            <div className="eyebrow">After</div>
            <BenchmarkAudio sessionId={plan.retestSessionId} label="Retest" />
          </div>
        )}
      </div>
    </section>
  );
}
