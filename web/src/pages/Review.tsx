import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { ArrowRight, BookmarkPlus, Check, ChevronDown, Hammer, Loader2, Mic, RotateCcw, Swords, Target, TrendingDown, TrendingUp, X } from "lucide-react";
import { api } from "../lib/api";
import { levelKeyLabel, scoreTone } from "../lib/format";
import { TranscriptView } from "../components/Transcript";
import { AudioClip } from "../components/AudioClip";
import { VoiceCard } from "../components/VoiceCard";
import { AttemptsStrip, GamePlanCard, MakeGameTape, RematchResultCard, TurnByTurn, useRematch } from "../components/GameTape";
import { AREA_LABEL } from "../../../shared/plan";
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
  return <AnalysisView session={session} analysis={session.analysis} onSession={setSession} />;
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

function AnalysisView({ session, analysis, onSession }: { session: Session; analysis: Analysis; onSession: (s: Session) => void }) {
  const navigate = useNavigate();
  const { retry, pending, error } = useRetry();
  const { rematch, busy: rematching, error: rematchError } = useRematch();
  const isConversation = session.mode === "conversation";
  const tape = isConversation ? session.gameTape : null;
  const target = analysis.focus_target ?? session.brief.plan?.target;
  const focus = analysis.focus_result && target ? { result: analysis.focus_result, target } : null;
  const [top, ...others] = analysis.priorities;
  const userTurns = session.turns.filter((t) => t.role === "user");
  const strongerSource = session.turns.find((t) => t.idx === analysis.stronger_version.turn_index) ?? userTurns.at(-1);
  const evidence = analysis.priorities.map((p, i) => ({ quote: p.evidence, n: i + 1, turn: p.turn_index }));
  // One thing leads. Conversations: how it was won or lost. Drills: your plan target, or else the one fix.
  const leadWithFix = !isConversation && !focus && !!top;
  const chip = tape
    ? { won: { t: "You won it", c: "bg-good-soft text-good-ink" }, partly: { t: "Partly won", c: "bg-white text-ink" }, lost: { t: "Not won yet", c: "bg-bad-soft text-bad" } }[tape.result]
    : { yes: { t: "Goal met", c: "bg-good-soft text-good-ink" }, partly: { t: "Goal partly met", c: "bg-white text-ink" }, no: { t: "Goal not met", c: "bg-bad-soft text-bad" } }[analysis.objective_met];

  return (
    <div className="fade-up space-y-10">
      <div className="band rounded-[30px] px-6 py-8 md:px-10 md:py-10">
        <div className="flex flex-wrap items-center gap-2 text-[12px]">
          <span className="text-white/70">
            {session.mode === "drill" ? "Drill" : "Conversation"} · {session.title}
            {session.brief.rematch && ` · attempt ${session.brief.rematch.attempt}`}
          </span>
          <LevelBadge level={session.difficulty} compact onDark />
          <span className={`rounded-[6px] px-2.5 py-1 ${chip.c}`}>{chip.t}</span>
        </div>
        <div className="mt-6 flex flex-wrap items-center gap-8">
          <ScoreRing score={analysis.overall_score} size={120} label="out of 10" onDark />
          <h1 className="t-h4 min-w-[260px] max-w-[38ch] flex-1 text-balance font-display font-semibold text-white">{tape?.verdict ?? analysis.headline}</h1>
        </div>
        {session.levelChange && (
          <div className="mt-8 flex items-center gap-3 rounded-[15px] p-4" style={{ background: "rgb(255 255 255 / 0.1)" }}>
            {session.levelChange.to > session.levelChange.from ? <TrendingUp className="size-4" /> : <TrendingDown className="size-4" />}
            <span>
              <strong>{levelKeyLabel(session.levelChange.key)}</strong>{" "}
              {session.levelChange.to > session.levelChange.from
                ? `moved up to level ${session.levelChange.to}. The other side gets tougher from here.`
                : `eased to level ${session.levelChange.to}, so you can build confidence before pushing again.`}
            </span>
          </div>
        )}
        <AttemptsStrip sessionId={session.id} />
      </div>

      {error && <ErrorBox message={error} />}
      {rematchError && <ErrorBox message={rematchError} />}

      {analysis.rematch_result && (
        <RematchResultCard result={analysis.rematch_result} previousScore={session.brief.rematch?.previousScore ?? null} score={analysis.overall_score} />
      )}

      {isConversation && (tape ? <GamePlanCard session={session} tape={tape} focus={focus} /> : <MakeGameTape sessionId={session.id} onDone={onSession} />)}
      {!isConversation && focus && <FocusCard session={session} focus={focus} />}
      {leadWithFix && <FixThisFirst session={session} analysis={analysis} retry={retry} pending={pending} lead />}

      <details className="group">
        <summary className="flex cursor-pointer list-none items-center gap-3 rounded-[20px] bg-white px-6 py-5">
          <span className="font-display text-[16px] font-semibold tracking-[-0.4px] text-ink">Everything else your coach noticed</span>
          <span className="text-muted">Optional. Read it later, or not at all.</span>
          <ChevronDown className="ml-auto size-4 text-muted transition-transform group-open:rotate-180" />
        </summary>
        <div className="mt-10 space-y-10">
          {analysis.progress_note && (
            <Section title="Compared with before">
              <p className="max-w-[70ch] text-[16px] text-ink-2">{analysis.progress_note}</p>
            </Section>
          )}

          {!leadWithFix && top && <FixThisFirst session={session} analysis={analysis} retry={retry} pending={pending} />}

          {session.metrics?.voice && (
            <Section title="How your voice sounded">
              <VoiceCard voice={session.metrics.voice} />
            </Section>
          )}

          {analysis.what_worked.length > 0 && (
            <Section title="Keep doing this">
              <ul className="card space-y-2 p-6 text-ink">
                {analysis.what_worked.map((w) => (
                  <li key={w} className="flex gap-3">
                    <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-good-soft text-good-ink">
                      <Check className="size-3" />
                    </span>{" "}
                    {w}
                  </li>
                ))}
              </ul>
            </Section>
          )}

          {session.metrics && (
            <Section title="Delivery in numbers">
              <MetricStrip m={session.metrics} sttSource={userTurns[0]?.sttSource} />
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

          {others.length > 0 && (
            <Section title="Also worth working on">
              <div className="card divide-y divide-line overflow-hidden">
                {others.map((p) => (
                  <details key={p.title} className="group/item px-6 py-5">
                    <summary className="flex cursor-pointer list-none items-center gap-3">
                      <span className="flex-1 font-display text-[16px] font-semibold tracking-[-0.4px] text-ink">{p.title}</span>
                      <span className="hidden text-[12px] text-muted sm:inline">{skillById[p.skill]?.label}</span>
                      <ChevronDown className="size-4 text-muted transition-transform group-open/item:rotate-180" />
                    </summary>
                    <div className="mt-4 max-w-[70ch] space-y-3">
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
            <Section title="Same ideas, stronger delivery">
              <div className="grid gap-4 md:grid-cols-2">
                <div className="card p-6">
                  <div className="text-[12px] font-semibold text-muted">What you said</div>
                  <p className="mt-3 leading-relaxed text-ink-2">{strongerSource.text}</p>
                </div>
                <div className="band rounded-[20px] p-6">
                  <div className="text-[12px] font-semibold text-white/70">Stronger version</div>
                  <p className="mt-3 text-[16px] leading-relaxed">{analysis.stronger_version.text}</p>
                  <button className="btn btn-light btn-sm mt-5" onClick={() => navigate(`/workshop?session=${session.id}&turn=${strongerSource.idx}`)}>
                    <Hammer className="size-3.5" /> Learn it sentence by sentence
                  </button>
                </div>
              </div>
            </Section>
          )}

          {analysis.language_fixes.length > 0 && (
            <Section
              title="Language worth fixing"
              action={
                <button className="btn btn-ghost btn-sm" onClick={() => navigate(`/train?session=${session.id}`)}>
                  <Mic className="size-3.5" /> Say them out loud
                </button>
              }
            >
              <div className="grid gap-2 md:grid-cols-2">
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
            <Section title="Phrases to borrow">
              <div className="grid gap-2 md:grid-cols-2">
                {analysis.phrases.map((p) => (
                  <PhraseCard key={p.phrase} phrase={p.phrase} useWhen={p.use_when} sessionId={session.id} />
                ))}
              </div>
            </Section>
          )}

          {analysis.scores.length > 0 && (
            <Section title="This session by skill, out of 10">
              <div className="card divide-y divide-line overflow-hidden">
                {[...analysis.scores]
                  .sort((a, b) => b.score - a.score)
                  .map((s) => (
                    <div key={s.skill} className="flex items-center gap-4 px-6 py-3.5">
                      <span className="w-44 shrink-0 text-ink">{skillById[s.skill]?.label ?? s.skill}</span>
                      <span className={`w-10 shrink-0 font-display text-[20px] font-semibold tabular-nums ${{ good: "text-good-ink", warn: "text-ink", bad: "text-bad", none: "text-muted" }[scoreTone(s.score)]}`}>
                        {s.score}
                      </span>
                      <span className="text-ink-2">{s.note}</span>
                    </div>
                  ))}
              </div>
            </Section>
          )}

          {tape && (
            <Section title="The whole conversation, turn by turn">
              <TurnByTurn session={session} tape={tape} evidence={evidence} />
            </Section>
          )}
        </div>
      </details>

      {!tape && (
        <Section
          title="What was said"
          action={
            <div className="flex flex-wrap gap-3 text-[12px] text-muted">
              <span className="mark-filler">filler</span>
              <span className="mark-hedge">softening word</span>
            </div>
          }
        >
          <div className="card p-5 md:p-6">
            <TranscriptView turns={session.turns} counterpartName={session.brief.counterpart.name} evidence={evidence} sessionId={session.id} />
          </div>
        </Section>
      )}

      <div className="flex flex-wrap items-center gap-4 border-t border-line pt-8">
        {!isConversation && (
          <button className="btn btn-ghost" disabled={rematching} onClick={() => rematch(session.id)}>
            {rematching ? <Loader2 className="size-4 animate-spin" /> : <Swords className="size-4" />} Do this drill again
          </button>
        )}
        <DotLink onClick={() => navigate("/")}>Back to today</DotLink>
      </div>
    </div>
  );
}

/** The single most useful fix from this session, with a retry. Leads drill reviews when there's no plan target. */
function FixThisFirst({
  session,
  analysis,
  retry,
  pending,
  lead,
}: {
  session: Session;
  analysis: Analysis;
  retry: (id: string, turnIndex?: number, key?: string) => void;
  pending: string | null;
  lead?: boolean;
}) {
  const navigate = useNavigate();
  const top = analysis.priorities[0];
  const userTurns = session.turns.filter((t) => t.role === "user");
  const topTurn = userTurns.find((t) => t.idx === top.turn_index);
  const strongerSource = session.turns.find((t) => t.idx === analysis.stronger_version.turn_index) ?? userTurns.at(-1);
  return (
    <section className={lead ? "sheet p-6 md:p-10" : "card p-6"}>
      <div className="flex flex-wrap items-center gap-3">
        <span className="flex items-center gap-2 font-semibold text-ink">
          <span className="size-1.5 rounded-full bg-signal" aria-hidden /> {lead ? "Fix this first" : "The coach's top language fix"}
        </span>
        <span className="ml-auto rounded-[6px] bg-bg px-2.5 py-1 text-[12px] text-ink">{skillById[top.skill]?.label}</span>
      </div>
      <h2 className={`${lead ? "t-h4" : "t-h5"} mt-4 text-balance text-ink`}>{top.title}</h2>
      <p className="mt-3 max-w-[70ch] text-[16px] text-ink-2">{top.diagnosis}</p>
      <blockquote className="mt-6 max-w-[70ch] rounded-[15px] bg-bad-soft px-5 py-4 text-[16px] italic text-ink">“{top.evidence}”</blockquote>
      {topTurn?.audio && (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <span className="text-[12px] font-semibold text-ink">Hear how it sounded</span>
          <AudioClip className="w-full max-w-[360px] !bg-bg" src={api.audioUrl(session.id, topTurn.idx)} fallbackSeconds={topTurn.metrics?.speakingSeconds} />
        </div>
      )}
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <div className="rounded-[15px] bg-bg p-5">
          <div className="text-[12px] font-semibold text-ink">Try this</div>
          <p className="mt-2 text-[16px] text-ink">{top.fix}</p>
        </div>
        <div className="rounded-[15px] bg-good-soft p-5 text-good-ink">
          <div className="text-[12px] font-semibold">It could sound like</div>
          <p className="mt-2 text-[16px]">“{top.example}”</p>
        </div>
      </div>
      <div className="mt-8 flex flex-wrap items-center gap-3">
        {lead ? (
          <ArrowButton disabled={!!pending} busy={pending === "main"} onClick={() => retry(session.id)}>
            Retry this moment now
          </ArrowButton>
        ) : (
          <button className="btn" disabled={!!pending} onClick={() => retry(session.id)}>
            <RotateCcw className="size-4" /> Retry this moment
          </button>
        )}
        {lead && strongerSource && analysis.stronger_version.text && (
          <button className="btn btn-ghost" onClick={() => navigate(`/workshop?session=${session.id}&turn=${strongerSource.idx}`)}>
            <Hammer className="size-4" /> Learn the stronger answer, sentence by sentence
          </button>
        )}
      </div>
    </section>
  );
}

/** The result of a focus session: judged on the one target, nothing else. */
function FocusCard({ session, focus }: { session: Session; focus: { result: NonNullable<Analysis["focus_result"]>; target: NonNullable<NonNullable<Session["brief"]["plan"]>["target"]> } }) {
  const navigate = useNavigate();
  const { result, target } = focus;
  return (
    <section className="sheet p-6 md:p-10">
      <div className="flex flex-wrap items-center gap-3">
        <span className="flex items-center gap-2 font-semibold text-ink">
          <Target className="size-4" /> Your focus
        </span>
        <span className="rounded-[6px] bg-bg px-2.5 py-1 text-[12px] text-ink">{AREA_LABEL[target.area]}</span>
        <span className={`ml-auto inline-flex items-center gap-1 rounded-[6px] px-2.5 py-1 text-[12px] ${result.passed ? "bg-good-soft text-good-ink" : "bg-bad-soft text-bad"}`}>
          {result.passed ? <Check className="size-3" /> : <X className="size-3" />} {result.passed ? "Passed" : "Not yet"}
        </span>
      </div>
      <h2 className="t-h4 mt-4 text-ink">{target.title}</h2>
      <p className="mt-2 text-[16px] text-ink-2">{result.note}</p>
      <p className="mt-1 text-[12px] text-muted">
        Showed up {result.count} time{result.count === 1 ? "" : "s"} in this session.
      </p>
      {result.mistakes.length > 0 && (
        <div className="mt-6 space-y-2">
          {result.mistakes.map((m, i) => (
            <div key={i} className="rounded-[15px] bg-bg px-5 py-4">
              <div className="text-ink-2 line-through decoration-bad/60">{m.said}</div>
              <div className="mt-1 font-display text-[16px] font-semibold tracking-[-0.4px] text-ink">{m.better}</div>
            </div>
          ))}
        </div>
      )}
      <div className="mt-8 flex flex-wrap items-center gap-3">
        {result.mistakes.length > 0 ? (
          <ArrowButton onClick={() => navigate(`/train?session=${session.id}`)}>Say these the right way now</ArrowButton>
        ) : (
          <ArrowButton onClick={() => navigate("/train")}>Keep going: next focus session</ArrowButton>
        )}
        <button className="btn btn-ghost" onClick={() => navigate("/plan")}>
          My plan
        </button>
      </div>
    </section>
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
            {r.previousAudio && (
              <AudioClip
                className="mt-4 !bg-bg"
                label="Play the earlier attempt"
                src={api.audioUrl(r.previousAudio.sessionId, r.previousAudio.idx)}
                fallbackSeconds={r.previousMetrics?.speakingSeconds}
              />
            )}
          </div>
          <div className="card p-6 outline outline-1 outline-black">
            <div className="eyebrow">This attempt</div>
            <p className="mt-3 text-ink">{attempt?.text}</p>
            {attempt?.audio && (
              <AudioClip className="mt-4 !bg-bg" label="Play this attempt" src={api.audioUrl(session.id, attempt.idx)} fallbackSeconds={attempt.metrics?.speakingSeconds} />
            )}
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
