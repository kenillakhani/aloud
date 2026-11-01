import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { ArrowRight, BookmarkPlus, Check, ChevronDown, Loader2, RotateCcw, TrendingDown, TrendingUp } from "lucide-react";
import { api } from "../lib/api";
import { levelKeyLabel, scoreTone } from "../lib/format";
import { useStartSession } from "../lib/start";
import { TranscriptView } from "../components/Transcript";
import { ArrowButton, DotLink, ErrorBox, LevelBadge, MetricStrip, ScoreRing, Section, Spinner } from "../components/ui";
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
      <div className="sheet p-8">
        <p className="text-ink-2">This session isn't finished yet.</p>
        <Link to={`/session/${session.id}`} className="btn mt-5">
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
  const navigate = useNavigate();
  const { retry, pending, error } = useRetry();
  const { start, pending: startPending } = useStartSession();
  const [top, ...rest] = analysis.priorities;
  const userTurns = session.turns.filter((t) => t.role === "user");
  const strongerSource = session.turns.find((t) => t.idx === analysis.stronger_version.turn_index) ?? userTurns.at(-1);
  const evidence = analysis.priorities.map((p, i) => ({ quote: p.evidence, n: i + 1, turn: p.turn_index }));
  const sttSource = userTurns[0]?.sttSource;
  const objective = { yes: { t: "Objective met", c: "bg-good-soft text-good-ink" }, partly: { t: "Partly met", c: "bg-white text-ink" }, no: { t: "Objective not met", c: "bg-bad-soft text-bad" } }[analysis.objective_met];
  const again = session.scenarioId
    ? () => start({ kind: "scenario", scenarioId: session.scenarioId! }, "again")
    : session.drillType
      ? () => start({ kind: "drill", drillType: session.drillType! }, "again")
      : null;

  return (
    <div className="fade-up space-y-10">
      {/* Verdict: editorial band */}
      <div className="band rounded-[30px] px-6 py-8 md:px-10 md:py-10">
        <div className="flex flex-wrap items-center gap-2 text-[12px]">
          <span className="text-white/60">
            {session.mode === "drill" ? "Drill" : "Conversation"} · {session.title}
          </span>
          <LevelBadge level={session.difficulty} compact onDark />
          <span className={`rounded-[6px] px-2.5 py-1 ${objective.c}`}>{objective.t}</span>
        </div>
        <div className="mt-6 flex flex-wrap items-center gap-8">
          <ScoreRing score={analysis.overall_score} size={120} label="overall" onDark />
          <div className="min-w-[260px] flex-1">
            <p className="t-h4 font-display font-semibold text-white">{analysis.headline}</p>
            {analysis.progress_note && <p className="mt-3 max-w-[760px] text-[16px] text-white/70">{analysis.progress_note}</p>}
          </div>
        </div>
        {session.levelChange && (
          <div className="mt-8 flex items-center gap-3 rounded-[15px] p-4" style={{ background: "rgb(255 255 255 / 0.1)" }}>
            {session.levelChange.to > session.levelChange.from ? <TrendingUp className="size-4" /> : <TrendingDown className="size-4" />}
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
        <section className="sheet p-6 md:p-10">
          <div className="flex flex-wrap items-center gap-3">
            <span className="flex items-center gap-2 font-semibold text-ink">
              <span className="size-1.5 rounded-full bg-signal" aria-hidden /> Fix this first
            </span>
            <span className="ml-auto rounded-[6px] bg-bg px-2.5 py-1 text-[12px] text-ink">{skillById[top.skill]?.label}</span>
          </div>
          <h2 className="t-h4 mt-4 text-ink">{top.title}</h2>
          <p className="mt-3 max-w-[820px] text-[16px] text-ink-2">{top.diagnosis}</p>
          <blockquote className="mt-6 rounded-[15px] bg-bad-soft px-5 py-4 text-[16px] italic text-ink" style={{ boxShadow: "inset 3px 0 0 var(--bad)" }}>
            “{top.evidence}”
          </blockquote>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <div className="rounded-[15px] bg-bg p-5">
              <div className="eyebrow">Try this</div>
              <p className="mt-2 text-[16px] text-ink">{top.fix}</p>
            </div>
            <div className="rounded-[15px] bg-good-soft p-5 text-good-ink">
              <div className="eyebrow !text-good-ink/70">It could sound like</div>
              <p className="mt-2 text-[16px]">“{top.example}”</p>
            </div>
          </div>
          <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-3">
            <ArrowButton disabled={!!pending} busy={pending === "main"} onClick={() => retry(session.id)}>
              Retry this moment now
            </ArrowButton>
            <span className="max-w-[520px] text-muted">Focus: {analysis.retry.instruction}</span>
          </div>
        </section>
      )}

      {analysis.what_worked.length > 0 && (
        <div className="card p-6">
          <div className="eyebrow">Keep doing this</div>
          <ul className="mt-3 space-y-2 text-ink">
            {analysis.what_worked.map((w) => (
              <li key={w} className="flex gap-3">
                <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-good-soft text-good-ink"><Check className="size-3" /></span> {w}
              </li>
            ))}
          </ul>
        </div>
      )}

      {session.metrics && (
        <Section eyebrow="Delivery" title="How it sounded">
          <MetricStrip m={session.metrics} sttSource={sttSource} />
          {Object.keys(session.metrics.fillers).length > 0 && (
            <p className="text-[12px] text-muted">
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
          <div className="card divide-y divide-line overflow-hidden">
            {rest.map((p, i) => (
              <details key={p.title} className="group px-6 py-5">
                <summary className="flex cursor-pointer list-none items-center gap-3">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-bg font-display text-[14px] font-semibold text-ink">{i + 2}</span>
                  <span className="flex-1 font-display text-[16px] font-semibold tracking-[-0.4px] text-ink">{p.title}</span>
                  <span className="hidden text-[12px] text-muted sm:inline">{skillById[p.skill]?.label}</span>
                  <ChevronDown className="size-4 text-muted transition-transform group-open:rotate-180" />
                </summary>
                <div className="mt-4 space-y-3 pl-11">
                  <p className="text-ink-2">{p.diagnosis}</p>
                  <p className="rounded-[10px] bg-bad-soft px-4 py-3 italic text-ink">“{p.evidence}”</p>
                  <p>
                    <span className="font-medium text-ink">Try this: </span>
                    <span className="text-ink-2">{p.fix}</span>
                  </p>
                  <p>
                    <span className="font-medium text-ink">Could sound like: </span>
                    <span className="text-ink-2">“{p.example}”</span>
                  </p>
                  <button className="btn btn-ghost btn-sm" disabled={!!pending} onClick={() => retry(session.id, p.turn_index, p.title)}>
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
          <div className="grid gap-4 md:grid-cols-2">
            <div className="card p-6">
              <div className="eyebrow">What you said</div>
              <p className="mt-3 leading-relaxed text-ink-2">{strongerSource.text}</p>
            </div>
            <div className="band rounded-[20px] p-6">
              <div className="eyebrow !text-white/60">Stronger version</div>
              <p className="mt-3 text-[16px] leading-relaxed">{analysis.stronger_version.text}</p>
              <p className="mt-4 text-[12px] text-white/60">Read it out loud twice. Notice the first sentence.</p>
            </div>
          </div>
        </Section>
      )}

      <div className="grid gap-10 md:grid-cols-2">
        {analysis.language_fixes.length > 0 && (
          <Section eyebrow="Language" title="Worth fixing">
            <div className="space-y-2">
              {analysis.language_fixes.map((f) => (
                <div key={f.original} className="card p-5">
                  <div className="text-muted line-through decoration-bad">{f.original}</div>
                  <div className="mt-1 font-display text-[16px] font-semibold tracking-[-0.4px] text-ink">{f.better}</div>
                  <div className="mt-2 text-[12px] text-ink-2">{f.why}</div>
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
          <div className="card divide-y divide-line overflow-hidden">
            {[...analysis.scores]
              .sort((a, b) => b.score - a.score)
              .map((s) => (
                <div key={s.skill} className="flex items-center gap-4 px-6 py-3.5">
                  <span className="w-44 shrink-0 text-ink">{skillById[s.skill]?.label ?? s.skill}</span>
                  <span className={`w-10 shrink-0 font-display text-[20px] font-semibold tabular-nums ${{ good: "text-good", warn: "text-ink", bad: "text-bad", none: "text-muted" }[scoreTone(s.score)]}`}>{s.score}</span>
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
          <div className="flex flex-wrap gap-3 text-[12px] text-muted">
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
        <div className="card p-5 md:p-6">
          <TranscriptView turns={session.turns} counterpartName={session.brief.counterpart.name} evidence={evidence} />
        </div>
      </Section>

      <div className="flex flex-wrap items-center gap-3 border-t border-line pt-8">
        <button className="btn" disabled={!!pending} onClick={() => retry(session.id)}>
          <RotateCcw className="size-4" /> Retry the key moment
        </button>
        {again && (
          <button className="btn btn-ghost" disabled={!!startPending} onClick={again}>
            {startPending ? <Loader2 className="size-4 animate-spin" /> : null} Run it again from the top
          </button>
        )}
        <DotLink className="ml-2" onClick={() => navigate("/")}>
          Back to today
        </DotLink>
      </div>
    </div>
  );
}

function PhraseCard({ phrase, useWhen, sessionId }: { phrase: string; useWhen: string; sessionId: string }) {
  const [saved, setSaved] = useState(false);
  return (
    <div className="card flex items-start gap-3 p-5">
      <div className="flex-1">
        <div className="font-display text-[16px] font-semibold tracking-[-0.4px] text-ink">“{phrase}”</div>
        <div className="mt-1 text-[12px] text-muted">{useWhen}</div>
      </div>
      <button
        className={`btn btn-sm ${saved ? "" : "btn-ghost"}`}
        disabled={saved}
        onClick={() =>
          api
            .savePhrase(phrase, useWhen, sessionId)
            .then(() => setSaved(true))
            .catch(() => {})
        }
      >
        {saved ? <Check className="size-3.5" /> : <BookmarkPlus className="size-3.5" />} {saved ? "Saved" : "Save"}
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
    yes: { t: "Fixed", c: "bg-good-soft text-good-ink", icon: Check },
    partly: { t: "Getting there", c: "bg-white text-ink", icon: TrendingUp },
    no: { t: "Not yet", c: "bg-bad-soft text-bad", icon: RotateCcw },
  }[ev.fixed];
  return (
    <div className="fade-up space-y-10">
      <div className="band rounded-[30px] px-6 py-8 md:px-10 md:py-10">
        <div className="flex flex-wrap items-center gap-2 text-[12px]">
          <span className="text-white/60">
            Retry #{r.attempt} · {session.title}
          </span>
          <span className={`inline-flex items-center gap-1 rounded-[6px] px-2.5 py-1 ${status.c}`}>
            <status.icon className="size-3" /> {status.t}
          </span>
        </div>
        <div className="mt-2 text-white/70">Focus: {r.instruction}</div>
        <div className="mt-8 flex flex-wrap items-center gap-6">
          <ScoreRing score={ev.score_before} size={84} label="before" onDark />
          <ArrowRight className="size-5 text-white/50" />
          <ScoreRing score={ev.score_after} size={110} label="after" onDark />
          <p className="t-h5 min-w-[240px] flex-1 font-display font-semibold">{ev.what_changed}</p>
        </div>
      </div>

      {ev.still_to_fix && (
        <div className="sheet p-6 md:p-8">
          <div className="flex items-center gap-2 font-semibold text-ink">
            <span className="size-1.5 rounded-full bg-signal" aria-hidden /> Still to fix
          </div>
          <p className="t-h6 mt-3 font-display font-semibold text-ink">{ev.still_to_fix}</p>
        </div>
      )}

      <Section eyebrow="Side by side">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="card p-6">
            <div className="eyebrow">Before</div>
            <p className="mt-3 text-ink-2">{r.previousResponse}</p>
          </div>
          <div className="card p-6 outline outline-1 outline-black">
            <div className="eyebrow">This attempt</div>
            <p className="mt-3 text-ink">{attempt?.text}</p>
          </div>
        </div>
        {r.previousMetrics && attempt?.metrics && <MetricCompare before={r.previousMetrics} after={attempt.metrics} />}
      </Section>

      {tagById[r.focusTag] && (
        <div className="card p-6 text-ink-2">
          <span className="font-medium text-ink">{tagById[r.focusTag].label}: </span>
          {tagById[r.focusTag].tip}
        </div>
      )}

      {error && <ErrorBox message={error} />}
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn" disabled={!!pending} onClick={() => retry(session.id)}>
          {pending ? <Loader2 className="size-4 animate-spin" /> : <RotateCcw className="size-4" />} {ev.next_instruction ? "Try once more" : "One more for good measure"}
        </button>
        <Link to={`/review/${r.rootSessionId}`} className="btn btn-ghost">
          Back to the full feedback
        </Link>
        <Link to="/" className="btn btn-ghost">
          Continue today's workout <ArrowRight className="size-4" />
        </Link>
      </div>
      {ev.next_instruction && <p className="text-muted">Next attempt focus: {ev.next_instruction}</p>}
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
    <div className="hairline-grid mt-4 grid-cols-2 overflow-hidden rounded-[20px] border-x border-line sm:grid-cols-5">
      {rows.map((r) => {
        const better = r.lowerIsBetter !== null && r.a !== null && r.b !== null && r.a !== r.b ? (r.lowerIsBetter ? r.b < r.a : r.b > r.a) : null;
        return (
          <div key={r.label} className="px-5 py-4">
            <div className="text-[12px] text-muted">{r.label}</div>
            <div className="mt-1 font-display text-[18px] font-semibold tabular-nums text-ink">
              {r.a ?? "–"}
              {r.unit} → <span className={better === null ? "" : better ? "text-good font-semibold" : "text-bad font-semibold"}>{r.b ?? "–"}{r.unit}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
