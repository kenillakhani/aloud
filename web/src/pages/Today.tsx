import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { Check, Flame, Timer } from "lucide-react";
import { api } from "../lib/api";
import { useLoad } from "../lib/hooks";
import { useStartSession } from "../lib/start";
import { ListenBackCard } from "../components/ListenBack";
import { ArrowButton, ErrorBox, LevelBadge, Spinner } from "../components/ui";
import { drillById, scenarioById } from "../../../shared/scenarios";
import { AREA_LABEL } from "../../../shared/plan";
import type { PlanView, WorkoutItem } from "../../../shared/types";

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

const kindLabel = (item: WorkoutItem) => (item.kind === "scenario" ? "Conversation" : drillById[item.drillType!]?.label);
const summaryOf = (item: WorkoutItem) => (item.kind === "scenario" && item.scenarioId ? scenarioById[item.scenarioId]?.summary : item.reason);

/** What the one button on Today does, from the state of the plan. */
function nextStep(view: PlanView | null): { label: string; title: string; body: string; cta: string; to: string; progress: number | null } {
  const plan = view?.plan;
  const active = plan?.targets.find((t) => t.status === "active");
  if (!plan)
    return {
      label: "Your plan",
      title: "Fix one thing at a time",
      body: "Your coach reads every session you've done and builds a short plan of targets from your own sentences. You work on one until it's automatic.",
      cta: "Build my plan",
      to: "/plan",
      progress: null,
    };
  if (plan.status === "benchmark")
    return { label: "Step 1 of your plan", title: "Record your benchmark", body: "One 90-second answer, so you can compare yourself at the end.", cta: "Go to the benchmark", to: "/plan", progress: null };
  if (plan.status === "complete")
    return { label: "Plan complete", title: "See your before and after", body: "Every target, scored before and after, and both recordings.", cta: "See the results", to: "/plan", progress: null };
  if (plan.status === "retest" || !active)
    return { label: "Your plan", title: "Time for the retest", body: "Answer the benchmark question again and hear what changed.", cta: "Go to the retest", to: "/plan", progress: null };
  const reps = Object.values(view!.today).reduce((a, b) => a + (b ?? 0), 0);
  return {
    label: `Today's one focus · ${AREA_LABEL[active.area]}`,
    title: active.title,
    body: active.goal,
    cta: reps ? "Keep practising" : "Start focus session",
    to: "/train",
    progress: view!.mastery[active.id]?.percent ?? 0,
  };
}

/**
 * Today does one thing: it points at the next step. Everything optional lives
 * on Practice, so there is never more than one "focus" on this page.
 */
export default function Today() {
  const { data, error, loading, reload } = useLoad(() => api.dashboard());
  const { data: planView } = useLoad(() => api.plan());
  const { start, pending, error: startError } = useStartSession();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);

  if ((loading && !data) || !planView) return <Spinner label="Loading…" />;
  if (error || !data) return <ErrorBox message={error ?? "Failed to load"} onRetry={reload} />;

  const { profile, workout } = data;
  const calibrating = workout.calibration && workout.items.some((i) => !i.done);
  const next = workout.items.find((i) => !i.done);
  const startItem = (item: WorkoutItem) =>
    start({ kind: "drill", drillType: item.drillType, difficulty: item.difficulty, workoutItem: `${workout.date}:${item.id}` }, item.id);
  const step = nextStep(planView);

  return (
    <div className="fade-up mx-auto max-w-[960px] space-y-10">
      <section className="band overflow-hidden rounded-[30px] px-6 py-8 md:px-10 md:py-12">
        <div className="flex flex-wrap items-center gap-2 text-[12px]">
          <span className="text-white/60">{new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}</span>
          <span className="ml-auto flex items-center gap-1.5 rounded-[30px] px-3 py-1.5" style={{ background: "rgb(255 255 255 / 0.12)" }}>
            <Flame className="size-3.5" /> <span className="tabular-nums">{data.streak}</span> day streak
          </span>
          <span className="flex items-center gap-1.5 rounded-[30px] px-3 py-1.5" style={{ background: "rgb(255 255 255 / 0.12)" }}>
            <Timer className="size-3.5" /> <span className="tabular-nums">{data.practiceMinutesThisWeek}</span> min spoken this week
          </span>
        </div>
        <h1 className="t-h3 mt-6 text-white">
          {greeting()}
          {profile.name ? `, ${profile.name}` : ""}.
        </h1>

        {calibrating && next ? (
          <div className="mt-8 flex flex-wrap items-end justify-between gap-6">
            <div className="max-w-[560px]">
              <div className="text-[12px] text-white/60">First, three short reps to find your starting point</div>
              <div className="t-h5 mt-1 font-display font-semibold text-white">{next.label}</div>
              <p className="mt-1 text-white/70">{summaryOf(next)}</p>
            </div>
            <ArrowButton light onClick={() => startItem(next)} disabled={!!pending} busy={pending === next.id}>
              Start · about {next.minutes} min
            </ArrowButton>
          </div>
        ) : (
          <div className="mt-8 flex flex-wrap items-end justify-between gap-6">
            <div className="max-w-[560px]">
              <div className="text-[12px] text-white/60">{step.label}</div>
              <div className="t-h4 mt-1 text-balance font-display font-semibold text-white">{step.title}</div>
              <p className="mt-2 text-pretty text-[16px] text-white/75">{step.body}</p>
              {step.progress !== null && (
                <div className="mt-4 flex items-center gap-3 text-[12px] text-white/60">
                  <div className="h-1.5 w-48 overflow-hidden rounded-full" style={{ background: "rgb(255 255 255 / 0.18)" }}>
                    <div className="h-full rounded-full bg-white" style={{ width: `${step.progress}%` }} />
                  </div>
                  <span className="tabular-nums">{step.progress}% mastered</span>
                </div>
              )}
            </div>
            <ArrowButton
              light
              busy={busy}
              onClick={() => {
                setBusy(true);
                navigate(step.to);
              }}
            >
              {step.cta}
            </ArrowButton>
          </div>
        )}
      </section>

      {startError && <ErrorBox message={startError} />}

      {calibrating && (
        <div className="card divide-y divide-line overflow-hidden">
          {workout.items.map((item, i) => (
            <div key={item.id} className="flex items-center gap-4 px-5 py-4 md:px-6">
              <div
                className={`flex size-9 shrink-0 items-center justify-center rounded-full font-display text-[14px] font-semibold ${
                  item.done ? "bg-good-soft text-good-ink" : item === next ? "bg-ink text-white" : "bg-bg text-muted"
                }`}
              >
                {item.done ? <Check className="size-4" /> : i + 1}
              </div>
              <div className={`min-w-0 flex-1 ${item.done ? "opacity-60" : ""}`}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-display text-[16px] font-semibold tracking-[-0.4px] text-ink">{item.label}</span>
                  <LevelBadge level={item.difficulty} compact />
                </div>
                <div className="text-[12px] text-muted">
                  {kindLabel(item)} · about {item.minutes} min
                </div>
              </div>
              {item.done && (
                <Link to={`/review/${item.sessionId}`} className="btn btn-ghost btn-sm">
                  Review
                </Link>
              )}
            </div>
          ))}
        </div>
      )}

      <ListenBackCard />

      <p className="text-center text-muted">
        Want to practise something else?{" "}
        <Link to="/practice" className="font-medium text-ink underline decoration-ink/30 underline-offset-4 hover:decoration-ink">
          Free practice
        </Link>
      </p>
    </div>
  );
}
