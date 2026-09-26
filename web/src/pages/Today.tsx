import { useState } from "react";
import { Link } from "react-router";
import { ArrowRight, Check, Crosshair, Flame, Loader2, MessageSquare, Sparkles, Timer, Zap } from "lucide-react";
import { api } from "../lib/api";
import { useLoad } from "../lib/hooks";
import { useStartSession } from "../lib/start";
import { relativeDate } from "../lib/format";
import { SkillBars } from "../components/charts";
import { ErrorBox, LevelBadge, Section, Spinner, Trend } from "../components/ui";
import { drillById, scenarioById } from "../../../shared/scenarios";
import { skillById } from "../../../shared/skills";
import type { WorkoutItem } from "../../../shared/types";

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

export default function Today() {
  const { data, error, loading, reload } = useLoad(() => api.dashboard());
  const { start, pending, error: startError } = useStartSession();
  const [rehearsal, setRehearsal] = useState("");

  if (loading && !data) return <Spinner label="Loading your plan…" />;
  if (error || !data) return <ErrorBox message={error ?? "Failed to load"} onRetry={reload} />;

  const { profile, workout } = data;
  const next = workout.items.find((i) => !i.done);
  const startItem = (item: WorkoutItem) =>
    start(
      item.kind === "scenario"
        ? { kind: "scenario", scenarioId: item.scenarioId, difficulty: item.difficulty, workoutItem: `${workout.date}:${item.id}` }
        : { kind: "drill", drillType: item.drillType, difficulty: item.difficulty, workoutItem: `${workout.date}:${item.id}` },
      item.id,
    );
  const focus = profile.focusSkill ? skillById[profile.focusSkill] : null;
  const hasData = data.totalSessions > 0;

  return (
    <div className="space-y-8 fade-up">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="eyebrow">{new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}</div>
          <h1 className="mt-1 font-display text-3xl text-ink">
            {greeting()}
            {profile.name ? `, ${profile.name}` : ""}.
          </h1>
        </div>
        <div className="flex gap-2 text-sm">
          <div className="card flex items-center gap-2 px-3 py-2">
            <Flame className={`size-4 ${data.streak ? "text-warn" : "text-muted"}`} />
            <span className="tabular-nums font-medium text-ink">{data.streak}</span>
            <span className="text-muted">day streak</span>
          </div>
          <div className="card flex items-center gap-2 px-3 py-2">
            <Timer className="size-4 text-muted" />
            <span className="tabular-nums font-medium text-ink">{data.practiceMinutesThisWeek}</span>
            <span className="text-muted">min spoken this week</span>
          </div>
        </div>
      </header>

      {startError && <ErrorBox message={startError} />}

      <div className="grid lg:grid-cols-5 gap-6">
        <div className="lg:col-span-3 space-y-6">
          {/* Today's workout */}
          <Section eyebrow={workout.calibration ? "Calibration" : "Today's workout"} title={workout.calibration ? "Let's find your baseline" : "Your session for today"}>
            {workout.calibration && (
              <p className="text-sm text-ink-2 -mt-1">
                Three short reps. Just talk naturally — the coach uses these to learn how you speak, then builds your training plan around it.
              </p>
            )}
            <div className="space-y-2">
              {workout.items.map((item, i) => {
                const isNext = item === next;
                return (
                  <div key={item.id} className={`card flex items-center gap-4 p-4 transition-colors ${isNext ? "border-accent/60" : ""} ${item.done ? "opacity-70" : ""}`}>
                    <div
                      className={`flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${
                        item.done ? "bg-good-soft text-good" : isNext ? "bg-accent text-accent-fg" : "bg-surface-2 text-muted"
                      }`}
                    >
                      {item.done ? <Check className="size-4" /> : i + 1}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-ink">{item.label}</span>
                        <span className="text-xs text-muted">
                          {item.kind === "scenario" ? "Conversation" : drillById[item.drillType!]?.label} · ~{item.minutes} min
                        </span>
                        <LevelBadge level={item.difficulty} compact />
                      </div>
                      <div className="mt-0.5 text-sm text-ink-2">{item.kind === "scenario" && item.scenarioId ? scenarioById[item.scenarioId]?.summary : item.reason}</div>
                    </div>
                    {item.done ? (
                      <Link to={`/review/${item.sessionId}`} className="btn btn-ghost text-xs">
                        Review
                      </Link>
                    ) : (
                      <button className={`btn ${isNext ? "btn-primary" : "btn-ghost"}`} disabled={!!pending} onClick={() => startItem(item)}>
                        {pending === item.id ? <Loader2 className="size-4 animate-spin" /> : <>Start <ArrowRight className="size-4" /></>}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
            {workout.items.every((i) => i.done) && (
              <div className="card bg-good-soft border-good/30 p-4 text-sm text-ink">
                <strong>Workout complete.</strong> Keep going with a quick rep below, or rehearse something real you have coming up.
              </div>
            )}
          </Section>

          {/* Quick actions */}
          <Section eyebrow="Extra reps">
            <div className="grid sm:grid-cols-2 gap-3">
              <button
                className="card p-4 text-left hover:border-accent/50 transition-colors disabled:opacity-60"
                disabled={!!pending}
                onClick={() => {
                  const types = ["impromptu", "explain", "opinion", "answer", "objection", "pitch", "summarize"] as const;
                  start({ kind: "drill", drillType: types[Math.floor(Math.random() * types.length)] }, "quick");
                }}
              >
                <div className="flex items-center gap-2 font-medium text-ink">
                  {pending === "quick" ? <Loader2 className="size-4 animate-spin" /> : <Zap className="size-4 text-accent" />} Quick rep
                </div>
                <p className="mt-1 text-sm text-ink-2">A random one-minute drill. Think on your feet.</p>
              </button>
              <button className="card p-4 text-left hover:border-accent/50 transition-colors disabled:opacity-60" disabled={!!pending} onClick={() => start({ kind: "targeted" }, "targeted")}>
                <div className="flex items-center gap-2 font-medium text-ink">
                  {pending === "targeted" ? <Loader2 className="size-4 animate-spin" /> : <Crosshair className="size-4 text-accent" />} Target my weak spot
                </div>
                <p className="mt-1 text-sm text-ink-2">A fresh conversation designed around {focus ? focus.label.toLowerCase() : "your weaknesses"}.</p>
              </button>
            </div>
            <div className="card p-4">
              <div className="flex items-center gap-2 font-medium text-ink">
                <MessageSquare className="size-4 text-accent" /> Rehearse a real conversation
              </div>
              <p className="mt-1 text-sm text-ink-2">Got a meeting, pitch or tough talk coming up? Describe it and practise it before it happens.</p>
              <textarea
                className="input mt-3 min-h-20 text-sm"
                placeholder="e.g. Tomorrow I'm presenting our migration plan to the CTO. She's worried about downtime and cost, and thinks the team is too small."
                value={rehearsal}
                onChange={(e) => setRehearsal(e.target.value)}
              />
              <div className="mt-2 flex justify-end">
                <button className="btn btn-primary" disabled={!rehearsal.trim() || !!pending} onClick={() => start({ kind: "rehearsal", description: rehearsal }, "rehearsal")}>
                  {pending === "rehearsal" ? (
                    <>
                      <Loader2 className="size-4 animate-spin" /> Building the scene…
                    </>
                  ) : (
                    <>
                      <Sparkles className="size-4" /> Rehearse it
                    </>
                  )}
                </button>
              </div>
            </div>
          </Section>
        </div>

        <div className="lg:col-span-2 space-y-6">
          {/* Focus */}
          <div className="card p-5">
            <div className="eyebrow">Current focus</div>
            {focus ? (
              <>
                <div className="mt-1 text-xl font-semibold text-ink">{focus.label}</div>
                <p className="mt-1 text-sm text-ink-2">{profile.focusReason || focus.blurb}</p>
              </>
            ) : (
              <p className="mt-1 text-sm text-ink-2">Complete the calibration and your coach will pick what to work on first.</p>
            )}
            {profile.coachNotes && (
              <details className="mt-3 group">
                <summary className="cursor-pointer text-xs text-muted hover:text-ink">Coach's notes on you</summary>
                <p className="mt-2 whitespace-pre-line text-sm text-ink-2 leading-relaxed">{profile.coachNotes}</p>
              </details>
            )}
          </div>

          {/* Patterns */}
          {data.weaknesses.length > 0 && (
            <div className="card p-5">
              <div className="eyebrow">Recurring patterns</div>
              <div className="mt-3 space-y-3">
                {data.weaknesses.slice(0, 4).map((w) => (
                  <div key={w.tag}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-ink">{w.label}</span>
                      <Trend trend={w.trend} />
                    </div>
                    <div className="text-xs text-muted">
                      {w.count} session{w.count === 1 ? "" : "s"} · {skillById[w.skill].label}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Skills */}
          <div className="card p-5">
            <div className="flex items-center justify-between">
              <div className="eyebrow">Skills</div>
              <Link to="/progress" className="text-xs text-muted hover:text-ink">
                Details →
              </Link>
            </div>
            <div className="mt-3">
              {hasData ? <SkillBars ratings={data.ratings} compact /> : <p className="text-sm text-muted">Your ratings appear after your first session.</p>}
            </div>
          </div>

          {data.recent.length > 0 && (
            <div className="card p-5">
              <div className="eyebrow mb-2">Recent</div>
              <div className="divide-y divide-line">
                {data.recent.slice(0, 4).map((s) => (
                  <Link key={s.id} to={s.status === "active" ? `/session/${s.id}` : `/review/${s.id}`} className="flex items-center justify-between gap-3 py-2 text-sm hover:text-ink">
                    <span className="truncate text-ink-2">
                      {s.mode === "retry" && <span className="text-muted">Retry · </span>}
                      {s.title}
                    </span>
                    <span className="shrink-0 text-xs text-muted tabular-nums">{s.overallScore !== null ? s.overallScore.toFixed(1) : s.status === "active" ? "in progress" : "–"} · {relativeDate(s.createdAt)}</span>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
