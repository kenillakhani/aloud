import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { ArrowRight, BookmarkPlus, Check, ChevronDown, Lightbulb, Loader2, Quote, RotateCcw, Sparkles, Target, ThumbsUp, TrendingDown, TrendingUp } from "lucide-react";
import { api } from "../lib/api";
import { levelKeyLabel, scoreTone } from "../lib/format";
import { useStartSession } from "../lib/start";
import { TranscriptView } from "../components/Transcript";
import { ErrorBox, LevelBadge, MetricStrip, ScoreRing, Section, Spinner } from "../components/ui";
import { skillById, tagById } from "../../../shared/skills";
import type { Analysis, Session } from "../../../shared/types";
import type { SpeechMetrics } from "../../../shared/metrics";

export default function Review() {
  const { id = "" } = useParams();
  const [session, setSession] = useState<Session | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let stop = false;
    const load = () =>
      api
        .session(id)
        .then((s) => {
          if (stop) return;
          setSession(s);
          if (s.status === "analyzing") setTimeout(load, 2000);
        })
        .catch((e) => setError(e.message));
    void load();
    return () => {
      stop = true;
    };
  }, [id]);

  if (error) return <ErrorBox message={error} />;
  if (!session) return <Spinner label="Loading…" />;
  if (session.status === "analyzing") return <Spinner label="Your coach is reviewing the session — usually 30–90 seconds…" />;
  if (session.status === "active")
    return (
      <div className="card p-6">
        <p className="text-ink-2">This session isn't finished yet.</p>
        <Link to={`/session/${session.id}`} className="btn btn-primary mt-4">
          Continue session
        </Link>
      </div>
    );
  if (session.mode === "retry") return <RetryReview session={session} />;
  if (!session.analysis) return <ErrorBox message="No feedback was recorded for this session." />;
  return <AnalysisView session={session} analysis={session.analysis} />;
}

function useRetry() {
  const navigate = useNavigate();
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const retry = async (sessionId: string, turnIndex?: number, key = "main") => {
    setPending(key);
    try {
      const s = await api.retry(sessionId, turnIndex);
      navigate(`/session/${s.id}`);
    } catch (e) {
      setError((e as Error).message);
      setPending(null);
    }
  };
  return { retry, pending, error };
}

function AnalysisView({ session, analysis }: { session: Session; analysis: Analysis }) {
  const { retry, pending, error } = useRetry();
  const { start, pending: startPending } = useStartSession();
  const [top, ...rest] = analysis.priorities;
  const userTurns = session.turns.filter((t) => t.role === "user");
  const strongerSource = session.turns.find((t) => t.idx === analysis.stronger_version.turn_index) ?? userTurns.at(-1);
  const evidence = analysis.priorities.map((p, i) => ({ quote: p.evidence, n: i + 1, turn: p.turn_index }));
  const sttSource = userTurns[0]?.sttSource;
  const objective = { yes: { t: "Objective met", c: "bg-good-soft text-good" }, partly: { t: "Partly met", c: "bg-warn-soft text-warn" }, no: { t: "Objective not met", c: "bg-bad-soft text-bad" } }[analysis.objective_met];
  const again = session.scenarioId
    ? () => start({ kind: "scenario", scenarioId: session.scenarioId! }, "again")
    : session.drillType
      ? () => start({ kind: "drill", drillType: session.drillType! }, "again")
      : null;

  return (
    <div className="space-y-8 fade-up">
      {/* Verdict */}
      <div className="card p-6">
        <div className="flex flex-wrap items-center gap-6">
          <ScoreRing score={analysis.overall_score} size={104} label="overall" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="eyebrow">{session.mode === "drill" ? "Drill" : "Conversation"} · {session.title}</span>
              <LevelBadge level={session.difficulty} compact />
              <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${objective.c}`}>{objective.t}</span>
            </div>
            <p className="mt-2 font-display text-2xl leading-snug text-ink">{analysis.headline}</p>
            {analysis.progress_note && <p className="mt-2 text-sm text-ink-2">{analysis.progress_note}</p>}
          </div>
        </div>
        {session.levelChange && (
          <div className={`mt-5 flex items-center gap-2 rounded-xl p-3 text-sm ${session.levelChange.to > session.levelChange.from ? "bg-good-soft text-ink" : "bg-warn-soft text-ink"}`}>
            {session.levelChange.to > session.levelChange.from ? <TrendingUp className="size-4 text-good" /> : <TrendingDown className="size-4 text-warn" />}
            <span>
              <strong>{levelKeyLabel(session.levelChange.key)}</strong>{" "}
              {session.levelChange.to > session.levelChange.from
                ? `levelled up to L${session.levelChange.to}. Your counterparts get tougher from here.`
                : `eased to L${session.levelChange.to} so you can consolidate before pushing again.`}
            </span>
          </div>
        )}
      </div>

      {error && <ErrorBox message={error} />}

      {/* The one thing */}
      {top && (
        <section className="card overflow-hidden border-accent/50">
          <div className="bg-accent-soft px-6 py-3 flex items-center gap-2 text-sm font-semibold text-accent">
            <Target className="size-4" /> Fix this first
            <span className="ml-auto text-xs font-normal text-muted">{skillById[top.skill]?.label}</span>
          </div>
          <div className="space-y-4 p-6">
            <h2 className="text-xl font-semibold text-ink">{top.title}</h2>
            <p className="text-ink-2">{top.diagnosis}</p>
            <blockquote className="flex gap-2 rounded-xl bg-bad-soft p-3 text-sm text-ink">
              <Quote className="size-4 shrink-0 text-bad" />
              <span className="italic">{top.evidence}</span>
            </blockquote>
            <div className="grid gap-3 md:grid-cols-2">
              <div className="rounded-xl bg-surface-2 p-4">
                <div className="eyebrow flex items-center gap-1.5">
                  <Lightbulb className="size-3.5" /> Try this
                </div>
                <p className="mt-1 text-sm text-ink">{top.fix}</p>
              </div>
              <div className="rounded-xl bg-good-soft p-4">
                <div className="eyebrow">It could sound like</div>
                <p className="mt-1 text-sm text-ink">“{top.example}”</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button className="btn btn-primary" disabled={!!pending} onClick={() => retry(session.id)}>
                {pending === "main" ? <Loader2 className="size-4 animate-spin" /> : <RotateCcw className="size-4" />} Retry this moment now
              </button>
              <span className="text-sm text-muted">Focus: {analysis.retry.instruction}</span>
            </div>
          </div>
        </section>
      )}

      {analysis.what_worked.length > 0 && (
        <div className="card p-5">
          <div className="eyebrow flex items-center gap-1.5 text-good">
            <ThumbsUp className="size-3.5" /> Keep doing this
          </div>
          <ul className="mt-2 space-y-1.5 text-sm text-ink">
            {analysis.what_worked.map((w) => (
              <li key={w} className="flex gap-2">
                <Check className="mt-0.5 size-4 shrink-0 text-good" /> {w}
              </li>
            ))}
          </ul>
        </div>
      )}

      {session.metrics && (
        <Section eyebrow="Delivery" title="How it sounded">
          <MetricStrip m={session.metrics} sttSource={sttSource} />
          {Object.keys(session.metrics.fillers).length > 0 && (
            <p className="text-xs text-muted">
              Fillers used:{" "}
              {Object.entries(session.metrics.fillers)
                .sort((a, b) => b[1] - a[1])
                .map(([k, v]) => `“${k}” ×${v}`)
                .join(", ")}
            </p>
          )}
        </Section>
      )}

      {rest.length > 0 && (
        <Section eyebrow="Also worth working on">
          <div className="space-y-2">
            {rest.map((p, i) => (
              <details key={p.title} className="card group p-4">
                <summary className="flex cursor-pointer list-none items-center gap-3">
                  <span className="flex size-6 items-center justify-center rounded-full bg-surface-2 text-xs font-semibold text-muted">{i + 2}</span>
                  <span className="flex-1 font-medium text-ink">{p.title}</span>
                  <span className="text-xs text-muted">{skillById[p.skill]?.label}</span>
                  <ChevronDown className="size-4 text-muted transition-transform group-open:rotate-180" />
                </summary>
                <div className="mt-3 space-y-3 pl-9 text-sm">
                  <p className="text-ink-2">{p.diagnosis}</p>
                  <p className="italic text-ink">“{p.evidence}”</p>
                  <p>
                    <span className="font-medium text-ink">Try this: </span>
                    <span className="text-ink-2">{p.fix}</span>
                  </p>
                  <p>
                    <span className="font-medium text-ink">Could sound like: </span>
                    <span className="text-ink-2">“{p.example}”</span>
                  </p>
                  <button className="btn btn-ghost text-xs" disabled={!!pending} onClick={() => retry(session.id, p.turn_index, p.title)}>
                    {pending === p.title ? <Loader2 className="size-3.5 animate-spin" /> : <RotateCcw className="size-3.5" />} Retry with this focus
                  </button>
                </div>
              </details>
            ))}
          </div>
        </Section>
      )}

      {strongerSource && analysis.stronger_version.text && (
        <Section eyebrow="Level up your answer" title="Same ideas, stronger delivery">
          <div className="grid gap-3 md:grid-cols-2">
            <div className="card p-4">
              <div className="eyebrow">What you said</div>
              <p className="mt-2 text-sm leading-relaxed text-ink-2">{strongerSource.text}</p>
            </div>
            <div className="card border-good/40 p-4">
              <div className="eyebrow flex items-center gap-1.5 text-good">
                <Sparkles className="size-3.5" /> Stronger version
              </div>
              <p className="mt-2 text-sm leading-relaxed text-ink">{analysis.stronger_version.text}</p>
              <p className="mt-3 text-xs text-muted">Read it out loud twice. Notice the first sentence.</p>
            </div>
          </div>
        </Section>
      )}

      <div className="grid gap-6 md:grid-cols-2">
        {analysis.language_fixes.length > 0 && (
          <Section eyebrow="Language" title="Worth fixing">
            <div className="space-y-2">
              {analysis.language_fixes.map((f) => (
                <div key={f.original} className="card p-4 text-sm">
                  <div className="text-bad line-through decoration-bad/40">{f.original}</div>
                  <div className="mt-1 font-medium text-good">{f.better}</div>
                  <div className="mt-1 text-xs text-muted">{f.why}</div>
                </div>
              ))}
            </div>
          </Section>
        )}
        {analysis.phrases.length > 0 && (
          <Section eyebrow="Phrasebook" title="Expressions to borrow">
            <div className="space-y-2">
              {analysis.phrases.map((p) => (
                <PhraseCard key={p.phrase} phrase={p.phrase} useWhen={p.use_when} sessionId={session.id} />
              ))}
            </div>
          </Section>
        )}
      </div>

      {analysis.scores.length > 0 && (
        <Section eyebrow="Scores" title="This session by skill">
          <div className="card divide-y divide-line">
            {[...analysis.scores]
              .sort((a, b) => b.score - a.score)
              .map((s) => (
                <div key={s.skill} className="flex items-center gap-4 px-4 py-2.5 text-sm">
                  <span className="w-48 shrink-0 text-ink">{skillById[s.skill]?.label ?? s.skill}</span>
                  <span className={`w-10 shrink-0 font-semibold tabular-nums ${{ good: "text-good", warn: "text-warn", bad: "text-bad", none: "text-muted" }[scoreTone(s.score)]}`}>{s.score}</span>
                  <span className="text-ink-2">{s.note}</span>
                </div>
              ))}
          </div>
        </Section>
      )}

      <Section
        eyebrow="Transcript"
        title="What was said"
        action={
          <div className="flex flex-wrap gap-3 text-xs text-muted">
            <span>
              <span className="mark-filler">filler</span>
            </span>
            <span className="mark-hedge">hedge</span>
            <span>
              <span className="mark-evidence">
                <sup className="font-semibold text-bad">1</sup>cited
              </span>
            </span>
          </div>
        }
      >
        <div className="card p-5">
          <TranscriptView turns={session.turns} counterpartName={session.brief.counterpart.name} evidence={evidence} />
        </div>
      </Section>

      <div className="flex flex-wrap gap-3 border-t border-line pt-6">
        <button className="btn btn-primary" disabled={!!pending} onClick={() => retry(session.id)}>
          <RotateCcw className="size-4" /> Retry the key moment
        </button>
        {again && (
          <button className="btn btn-ghost" disabled={!!startPending} onClick={again}>
            {startPending ? <Loader2 className="size-4 animate-spin" /> : null} Run it again from the top
          </button>
        )}
        <Link to="/" className="btn btn-ghost">
          Back to today <ArrowRight className="size-4" />
        </Link>
      </div>
    </div>
  );
}

function PhraseCard({ phrase, useWhen, sessionId }: { phrase: string; useWhen: string; sessionId: string }) {
  const [saved, setSaved] = useState(false);
  return (
    <div className="card flex items-start gap-3 p-4 text-sm">
      <div className="flex-1">
        <div className="font-medium text-ink">“{phrase}”</div>
        <div className="mt-0.5 text-xs text-muted">{useWhen}</div>
      </div>
      <button
        className="btn btn-ghost !px-2 !py-1 text-xs"
        disabled={saved}
        onClick={() =>
          api
            .savePhrase(phrase, useWhen, sessionId)
            .then(() => setSaved(true))
            .catch(() => {})
        }
      >
        {saved ? <Check className="size-3.5 text-good" /> : <BookmarkPlus className="size-3.5" />} {saved ? "Saved" : "Save"}
      </button>
    </div>
  );
}

function RetryReview({ session }: { session: Session }) {
  const ev = session.retryEvaluation!;
  const r = session.brief.retry!;
  const { retry, pending, error } = useRetry();
  const attempt = session.turns.filter((t) => t.role === "user").at(-1);
  const status = {
    yes: { t: "Fixed", c: "bg-good-soft text-good", icon: Check },
    partly: { t: "Getting there", c: "bg-warn-soft text-warn", icon: TrendingUp },
    no: { t: "Not yet", c: "bg-bad-soft text-bad", icon: RotateCcw },
  }[ev.fixed];
  return (
    <div className="space-y-6 fade-up">
      <div className="card p-6">
        <div className="flex flex-wrap items-center gap-2">
          <span className="eyebrow">
            Retry #{r.attempt} · {session.title}
          </span>
          <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${status.c}`}>
            <status.icon className="size-3" /> {status.t}
          </span>
        </div>
        <div className="mt-2 text-sm text-muted">Focus: {r.instruction}</div>
        <div className="mt-5 flex items-center gap-6">
          <ScoreRing score={ev.score_before} size={78} label="before" />
          <ArrowRight className="size-5 text-muted" />
          <ScoreRing score={ev.score_after} size={96} label="after" />
          <p className="flex-1 font-display text-xl leading-snug text-ink">{ev.what_changed}</p>
        </div>
      </div>

      {ev.still_to_fix && (
        <div className="card p-5">
          <div className="eyebrow">Still to fix</div>
          <p className="mt-1 text-ink">{ev.still_to_fix}</p>
        </div>
      )}

      <Section eyebrow="Side by side">
        <div className="grid gap-3 md:grid-cols-2">
          <div className="card p-4">
            <div className="eyebrow">Before</div>
            <p className="mt-2 text-sm text-ink-2">{r.previousResponse}</p>
          </div>
          <div className="card border-accent/40 p-4">
            <div className="eyebrow">This attempt</div>
            <p className="mt-2 text-sm text-ink">{attempt?.text}</p>
          </div>
        </div>
        {r.previousMetrics && attempt?.metrics && <MetricCompare before={r.previousMetrics} after={attempt.metrics} />}
      </Section>

      {tagById[r.focusTag] && (
        <div className="card p-4 text-sm text-ink-2">
          <span className="font-medium text-ink">{tagById[r.focusTag].label}: </span>
          {tagById[r.focusTag].tip}
        </div>
      )}

      {error && <ErrorBox message={error} />}
      <div className="flex flex-wrap gap-3">
        <button className="btn btn-primary" disabled={!!pending} onClick={() => retry(session.id)}>
          {pending ? <Loader2 className="size-4 animate-spin" /> : <RotateCcw className="size-4" />} {ev.next_instruction ? "Try once more" : "One more for good measure"}
        </button>
        <Link to={`/review/${r.rootSessionId}`} className="btn btn-ghost">
          Back to the full feedback
        </Link>
        <Link to="/" className="btn btn-ghost">
          Continue today's workout <ArrowRight className="size-4" />
        </Link>
      </div>
      {ev.next_instruction && <p className="text-sm text-muted">Next attempt focus: {ev.next_instruction}</p>}
    </div>
  );
}

function MetricCompare({ before, after }: { before: SpeechMetrics; after: SpeechMetrics }) {
  const rows: { label: string; a: number | null; b: number | null; unit: string; lowerIsBetter: boolean | null }[] = [
    { label: "Length", a: before.speakingSeconds, b: after.speakingSeconds, unit: "s", lowerIsBetter: null },
    { label: "Fillers", a: before.fillerCount, b: after.fillerCount, unit: "", lowerIsBetter: true },
    { label: "Hedges", a: before.hedgeCount, b: after.hedgeCount, unit: "", lowerIsBetter: true },
    { label: "Time to start", a: before.latencySeconds, b: after.latencySeconds, unit: "s", lowerIsBetter: true },
    { label: "Pace", a: before.wpm, b: after.wpm, unit: " wpm", lowerIsBetter: null },
  ];
  return (
    <div className="card mt-3 grid grid-cols-2 gap-2 p-3 sm:grid-cols-5">
      {rows.map((r) => {
        const better = r.lowerIsBetter !== null && r.a !== null && r.b !== null && r.a !== r.b ? (r.lowerIsBetter ? r.b < r.a : r.b > r.a) : null;
        return (
          <div key={r.label} className="rounded-lg bg-surface-2 px-3 py-2">
            <div className="text-[11px] text-muted">{r.label}</div>
            <div className="mt-0.5 text-sm tabular-nums text-ink">
              {r.a ?? "–"}
              {r.unit} → <span className={better === null ? "" : better ? "text-good font-semibold" : "text-bad font-semibold"}>{r.b ?? "–"}{r.unit}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
