import { Link } from "react-router";
import { LineChart, RotateCcw } from "lucide-react";
import { api } from "../lib/api";
import { useLoad } from "../lib/hooks";
import { levelKeyLabel } from "../lib/format";
import { SkillBars, TrendChart } from "../components/charts";
import { EmptyState, ErrorBox, LevelBadge, PageTitle, Section, Spinner, Trend } from "../components/ui";
import { CATEGORIES, DRILL_TYPES, type Level } from "../../../shared/scenarios";
import { skillById } from "../../../shared/skills";

/** Trends over time. Shown inside the Plan page ("Your numbers over time"); /progress redirects there. */
export default function Progress({ embedded }: { embedded?: boolean }) {
  const { data, error, loading, reload } = useLoad(() => api.progress());
  if (loading && !data) return <Spinner label="Loading progress…" />;
  if (error || !data) return <ErrorBox message={error ?? "Failed"} onRetry={reload} />;
  if (!data.sessions.length)
    return <EmptyState icon={LineChart} title="No sessions yet" body="Complete your calibration workout and your progress will start showing up here." action={<Link to="/" className="btn">Go to today</Link>} />;

  const main = data.sessions.filter((s) => s.mode !== "retry");
  const pts = (key: "score" | "fillersPerMin" | "latency" | "wpm" | "prep") =>
    main.filter((s) => s[key] !== null).map((s) => ({ x: s.date, y: s[key] as number, label: `${s.title} · ${new Date(s.date).toLocaleDateString()}` }));
  const levelKeys = [...CATEGORIES.map((c) => c.id as string), ...DRILL_TYPES.map((d) => `drill:${d.id}`)].filter((k) => data.levels[k]);

  return (
    <div className="fade-up space-y-10">
      {embedded ? (
        <p className="text-muted">
          {main.length} sessions · {data.retryStats.attempts} retries ({data.retryStats.fixed} fixed on the spot)
        </p>
      ) : (
        <PageTitle
          title="Progress"
          sub={
            <>
              {main.length} sessions · {data.retryStats.attempts} retries ({data.retryStats.fixed} fixed on the spot)
            </>
          }
        />
      )}

      <Section eyebrow="Trends" title="Is it getting better?">
        <div className="grid gap-4 md:grid-cols-2">
          <TrendChart title="Overall score" points={pts("score")} domain={[0, 10]} target={{ value: 7, label: "solid professional" }} />
          <TrendChart title="Fillers per minute" points={pts("fillersPerMin")} unit="/min" target={{ value: 2, label: "polished" }} lowerIsBetter />
          <TrendChart title="Time to first word" points={pts("latency")} unit="s" target={{ value: 2, label: "confident start" }} lowerIsBetter />
          <TrendChart title="Speaking pace" points={pts("wpm")} unit=" words/min" target={{ value: 140, label: "conversational" }} neutral />
          {pts("prep").length > 0 && (
            <TrendChart title="Prep time before speaking (self-paced drills)" points={pts("prep")} unit="s" target={{ value: 20, label: "timed target" }} lowerIsBetter />
          )}
        </div>
      </Section>

      <div className="grid gap-6 lg:grid-cols-2">
        <Section eyebrow="Skills" title="Current ratings">
          <div className="card p-6">
            <SkillBars ratings={data.ratings} />
            <p className="mt-5 text-[12px] text-muted">0–100. The tick at 70 marks a solid professional. Arrows compare your last three scores with the three before.</p>
          </div>
        </Section>

        <div className="space-y-6">
          <Section eyebrow="Patterns" title="Recurring weaknesses">
            {data.weaknesses.length ? (
              <div className="card divide-y divide-line overflow-hidden">
                {data.weaknesses.slice(0, 10).map((w) => (
                  <div key={w.tag} className="px-6 py-4">
                    <div className="flex items-center justify-between gap-3">
                      <span className="font-display text-[16px] font-semibold tracking-[-0.4px] text-ink">{w.label}</span>
                      <Trend trend={w.trend} />
                    </div>
                    <div className="mt-0.5 flex justify-between gap-3 text-[12px] text-muted">
                      <span>{skillById[w.skill].label}</span>
                      <span>
                        {w.recentCount} of last 5 sessions · {w.count} total
                      </span>
                    </div>
                    <p className="mt-2 text-ink-2">{w.tip}</p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-muted">Nothing recurring yet.</p>
            )}
          </Section>

          <Section eyebrow="Difficulty" title="Your levels">
            <div className="card divide-y divide-line overflow-hidden">
              {levelKeys.length ? (
                levelKeys.map((k) => (
                  <div key={k} className="flex items-center justify-between px-6 py-3">
                    <span className="text-ink-2">{levelKeyLabel(k)}</span>
                    <LevelBadge level={data.levels[k] as Level} />
                  </div>
                ))
              ) : (
                <p className="p-6 text-muted">Everything starts at L2. Three strong sessions in a row levels you up.</p>
              )}
            </div>
          </Section>

          <div className="band flex items-center gap-4 rounded-[20px] p-6">
            <span className="icon-btn on-dark">
              <RotateCcw className="size-4" />
            </span>
            <div>
              <div className="font-display text-[16px] font-semibold">Retry loop</div>
              <div className="text-white/70">
                {data.retryStats.attempts
                  ? `${Math.round(((data.retryStats.fixed + data.retryStats.partly * 0.5) / data.retryStats.attempts) * 100)}% success on retries. Retrying straight after feedback is where habits change.`
                  : "You haven't used retries yet — they're the fastest way to change a habit."}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
