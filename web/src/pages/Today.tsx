import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { Check, Crosshair, Flame, Loader2, MessageSquare, Timer, Zap } from "lucide-react";
import { api } from "../lib/api";
import { useLoad } from "../lib/hooks";
import { useStartSession } from "../lib/start";
import { relativeDate } from "../lib/format";
import { SkillBars } from "../components/charts";
import { ArrowButton, DotLink, ErrorBox, LevelBadge, Section, Spinner, Trend } from "../components/ui";
import { drillById, scenarioById } from "../../../shared/scenarios";
import { skillById } from "../../../shared/skills";
import type { WorkoutItem } from "../../../shared/types";

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

const kindLabel = (item: WorkoutItem) => (item.kind === "scenario" ? "Conversation" : drillById[item.drillType!]?.label);
const summaryOf = (item: WorkoutItem) => (item.kind === "scenario" && item.scenarioId ? scenarioById[item.scenarioId]?.summary : item.reason);

export default function Today() {
  const { data, error, loading, reload } = useLoad(() => api.dashboard());
  const { start, pending, error: startError } = useStartSession();
  const navigate = useNavigate();
  const [rehearsal, setRehearsal] = useState("");

  if (loading && !data) return <Spinner label="Loading your plan…" />;
  if (error || !data) return <ErrorBox message={error ?? "Failed to load"} onRetry={reload} />;

  const { profile, workout } = data;
  const next = workout.items.find((i) => !i.done);
  const allDone = workout.items.every((i) => i.done);
  const startItem = (item: WorkoutItem) =>
    start(
      item.kind === "scenario"
        ? { kind: "scenario", scenarioId: item.scenarioId, difficulty: item.difficulty, workoutItem: `${workout.date}:${item.id}` }
        : { kind: "drill", drillType: item.drillType, difficulty: item.difficulty, workoutItem: `${workout.date}:${item.id}` },
      item.id,
    );
  const quickRep = () => {
    const types = ["impromptu", "explain", "opinion", "answer", "objection", "pitch", "summarize"] as const;
    start({ kind: "drill", drillType: types[Math.floor(Math.random() * types.length)] }, "quick");
  };
  const focus = profile.focusSkill ? skillById[profile.focusSkill] : null;
  const hasData = data.totalSessions > 0;

  return (
    <div className="fade-up space-y-10">
      {/* Editorial band: greeting + the next thing to do */}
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
        <h1 className="t-h3 mt-6 max-w-[900px] text-white">
          {greeting()}
          {profile.name ? `, ${profile.name}` : ""}.
        </h1>
        <div className="mt-8 flex flex-wrap items-end justify-between gap-6">
          {next ? (
            <>
              <div className="max-w-[520px]">
                <div className="text-[12px] text-white/60">{workout.calibration ? "Calibration · up next" : "Up next"}</div>
                <div className="t-h6 mt-1 font-display font-semibold text-white">{next.label}</div>
                <p className="mt-1 text-white/70">{summaryOf(next)}</p>
              </div>
              <ArrowButton light onClick={() => startItem(next)} disabled={!!pending} busy={pending === next.id}>
                Start · ~{next.minutes} min
              </ArrowButton>
            </>
          ) : (
            <>
              <p className="max-w-[520px] text-[16px] text-white/80">Today's workout is done. Keep the streak warm with a quick rep, or rehearse something real.</p>
              <ArrowButton light onClick={quickRep} disabled={!!pending} busy={pending === "quick"}>
                Quick rep
              </ArrowButton>
            </>
          )}
        </div>
      </section>

      {startError && <ErrorBox message={startError} />}

      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-10">
          {/* Today's workout */}
          <Section
            eyebrow={workout.calibration ? "Calibration" : "Today's workout"}
            title={workout.calibration ? "Let's find your baseline" : "Your session for today"}
            action={
              workout.calibration ? (
                <p className="max-w-[402px] text-ink-2">Three short reps. Talk naturally — the coach learns how you speak, then builds your plan around it.</p>
              ) : undefined
            }
          >
            <div className="card divide-y divide-line overflow-hidden">
              {workout.items.map((item, i) => {
                const isNext = item === next;
                return (
                  <div key={item.id} className="flex items-center gap-4 px-5 py-5 md:px-6">
                    <div
                      className={`flex size-10 shrink-0 items-center justify-center rounded-full font-display text-[16px] font-semibold ${
                        item.done ? "bg-good-soft text-good-ink" : isNext ? "bg-ink text-white" : "bg-bg text-muted"
                      }`}
                    >
                      {item.done ? <Check className="size-4" /> : i + 1}
                    </div>
                    <div className={`min-w-0 flex-1 ${item.done ? "opacity-60" : ""}`}>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-display text-[16px] font-semibold tracking-[-0.4px] text-ink">{item.label}</span>
                        <LevelBadge level={item.difficulty} compact />
                      </div>
                      <div className="mt-0.5 text-[12px] text-muted">
                        {kindLabel(item)} · ~{item.minutes} min
                      </div>
                      <div className="mt-1 text-ink-2">{summaryOf(item)}</div>
                    </div>
                    {item.done ? (
                      <Link to={`/review/${item.sessionId}`} className="btn btn-ghost btn-sm">
                        Review
                      </Link>
                    ) : (
                      <button className={`btn btn-sm ${isNext ? "" : "btn-ghost"}`} disabled={!!pending} onClick={() => startItem(item)}>
                        {pending === item.id ? <Loader2 className="size-4 animate-spin" /> : "Start"}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
            {allDone && (
              <div className="rounded-[15px] bg-good-soft p-4 text-good-ink">
                <strong>Workout complete.</strong> Keep going with a quick rep below, or rehearse something real you have coming up.
              </div>
            )}
          </Section>

          {/* Extra reps */}
          <Section eyebrow="Extra reps" title="Train on your own terms">
            <div className="hairline-grid overflow-hidden rounded-[20px] border-x border-line sm:grid-cols-2">
              <button className="group p-6 text-left transition-colors duration-300 hover:bg-bg disabled:opacity-60" disabled={!!pending} onClick={quickRep}>
                <span className="icon-btn">{pending === "quick" ? <Loader2 className="size-4 animate-spin" /> : <Zap className="size-4" />}</span>
                <div className="t-h6 mt-4 font-display font-semibold text-ink">Quick rep</div>
                <p className="mt-1 text-ink-2">A random one-minute drill. Think on your feet.</p>
              </button>
              <button className="group p-6 text-left transition-colors duration-300 hover:bg-bg disabled:opacity-60" disabled={!!pending} onClick={() => start({ kind: "targeted" }, "targeted")}>
                <span className="icon-btn">{pending === "targeted" ? <Loader2 className="size-4 animate-spin" /> : <Crosshair className="size-4" />}</span>
                <div className="t-h6 mt-4 font-display font-semibold text-ink">Target my weak spot</div>
                <p className="mt-1 text-ink-2">A fresh conversation built around {focus ? focus.label.toLowerCase() : "your weaknesses"}.</p>
              </button>
            </div>
            <div className="card p-6">
              <div className="flex items-center gap-3">
                <span className="icon-btn">
                  <MessageSquare className="size-4" />
                </span>
                <div>
                  <div className="t-h6 font-display font-semibold text-ink">Rehearse a real conversation</div>
                  <p className="text-ink-2">Got a meeting, pitch or tough talk coming up? Practise it before it happens.</p>
                </div>
              </div>
              <textarea
                className="input mt-5 min-h-24"
                placeholder="e.g. Tomorrow I'm presenting our migration plan to the CTO. She's worried about downtime and cost, and thinks the team is too small."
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
          </Section>
        </div>

        <aside className="min-w-0 space-y-5">
          {/* Focus */}
          <div className="card p-6">
            <div className="eyebrow">Current focus</div>
            {focus ? (
              <>
                <div className="t-h5 mt-2 font-display font-semibold text-ink">{focus.label}</div>
                <p className="mt-2 text-ink-2">{profile.focusReason || focus.blurb}</p>
              </>
            ) : (
              <p className="mt-2 text-ink-2">Complete the calibration and your coach will pick what to work on first.</p>
            )}
            {profile.coachNotes && (
              <details className="group mt-4 border-t border-line pt-4">
                <summary className="dot-link cursor-pointer list-none">
                  <span>Coach's notes on you</span>
                </summary>
                <p className="mt-3 whitespace-pre-line leading-relaxed text-ink-2">{profile.coachNotes}</p>
              </details>
            )}
          </div>

          {/* Patterns */}
          {data.weaknesses.length > 0 && (
            <div className="card p-6">
              <div className="eyebrow">Recurring patterns</div>
              <div className="mt-3 divide-y divide-line">
                {data.weaknesses.slice(0, 4).map((w) => (
                  <div key={w.tag} className="py-3 first:pt-1 last:pb-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-ink">{w.label}</span>
                      <Trend trend={w.trend} />
                    </div>
                    <div className="text-[12px] text-muted">
                      {w.count} session{w.count === 1 ? "" : "s"} · {skillById[w.skill].label}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Skills */}
          <div className="card p-6">
            <div className="flex items-center justify-between">
              <div className="eyebrow">Skills</div>
              <DotLink onClick={() => navigate("/progress")}>Explore all</DotLink>
            </div>
            <div className="mt-4">{hasData ? <SkillBars ratings={data.ratings} compact /> : <p className="text-muted">Your ratings appear after your first session.</p>}</div>
          </div>

          {data.recent.length > 0 && (
            <div className="card p-6">
              <div className="flex items-center justify-between">
                <div className="eyebrow">Recent</div>
                <DotLink onClick={() => navigate("/history")}>History</DotLink>
              </div>
              <div className="mt-2 divide-y divide-line">
                {data.recent.slice(0, 4).map((s) => (
                  <Link key={s.id} to={s.status === "active" ? `/session/${s.id}` : `/review/${s.id}`} className="flex items-center justify-between gap-3 py-3 hover:opacity-70">
                    <span className="truncate text-ink">
                      {s.mode === "retry" && <span className="text-muted">Retry · </span>}
                      {s.title}
                    </span>
                    <span className="shrink-0 text-[12px] tabular-nums text-muted">
                      {s.overallScore !== null ? <strong className="text-ink">{s.overallScore.toFixed(1)}</strong> : s.status === "active" ? "in progress" : "–"} · {relativeDate(s.createdAt)}
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
