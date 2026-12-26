import { useState } from "react";
import { useNavigate } from "react-router";
import { ArrowDown, ArrowUp, Check, Flag, Loader2, Minus, Play, Swords, TrendingDown, TrendingUp, X } from "lucide-react";
import { api } from "../lib/api";
import { useLoad } from "../lib/hooks";
import { AudioClip } from "./AudioClip";
import { HighlightedText } from "./Transcript";
import { ArrowButton, ErrorBox } from "./ui";
import { conversationMoveById, type GameTape, type RematchResult } from "../../../shared/conversation";
import type { Session } from "../../../shared/types";

const OUTCOME = {
  gained: { label: "Gained ground", cls: "bg-good-soft text-good-ink", icon: TrendingUp },
  held: { label: "Held", cls: "bg-bg text-ink-2", icon: Minus },
  lost: { label: "Lost ground", cls: "bg-bad-soft text-bad", icon: TrendingDown },
} as const;

/** Starts a rematch of this session and opens it. */
export function useRematch() {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rematch = async (id: string) => {
    setBusy(true);
    setError(null);
    try {
      const s = await api.rematch(id);
      navigate(`/session/${s.id}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  return { rematch, busy, error };
}

/** Every attempt at this conversation, with scores: the proof that practice is working. */
export function AttemptsStrip({ sessionId }: { sessionId: string }) {
  const navigate = useNavigate();
  const { data } = useLoad(() => api.attempts(sessionId), [sessionId]);
  if (!data || data.length < 2) return null;
  return (
    <div className="mt-6 flex flex-wrap items-center gap-2 text-[12px]">
      <span className="text-white/60">Attempts</span>
      {data.map((a, i) => (
        <span key={a.id} className="flex items-center gap-2">
          {i > 0 && <span className="text-white/40">→</span>}
          <button
            onClick={() => navigate(`/review/${a.id}`)}
            className={`rounded-[30px] px-3 py-1.5 tabular-nums transition-colors ${a.id === sessionId ? "bg-white text-ink" : "text-white hover:bg-white/20"}`}
            style={a.id === sessionId ? undefined : { background: "rgb(255 255 255 / 0.12)" }}
          >
            #{a.attempt} · {a.score !== null ? a.score.toFixed(1) : a.status === "active" ? "in progress" : "–"}
            {a.coached && " · coached"}
          </button>
        </span>
      ))}
    </div>
  );
}

/** How a rematch went against its game plan. */
export function RematchResultCard({ result, previousScore, score }: { result: RematchResult; previousScore: number | null; score: number }) {
  const delta = previousScore !== null ? Math.round((score - previousScore) * 10) / 10 : null;
  return (
    <section className="sheet p-6 md:p-10">
      <div className="flex flex-wrap items-center gap-3">
        <span className="flex items-center gap-2 font-semibold text-ink">
          <Swords className="size-4" /> Rematch: did you follow the game plan?
        </span>
        {delta !== null && (
          <span className={`ml-auto rounded-[6px] px-2.5 py-1 text-[12px] font-semibold tabular-nums ${delta > 0 ? "bg-good-soft text-good-ink" : delta < 0 ? "bg-bad-soft text-bad" : "bg-bg text-ink"}`}>
            {previousScore?.toFixed(1)} → {score.toFixed(1)} ({delta > 0 ? `+${delta}` : delta})
          </span>
        )}
      </div>
      <p className="mt-3 max-w-[820px] text-[16px] text-ink-2">{result.note}</p>
      <ol className="mt-6 space-y-2">
        {result.beats.map((b, i) => (
          <li key={i} className="flex items-start gap-3 rounded-[15px] bg-bg px-4 py-3">
            <span
              className={`mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full ${b.hit === "yes" ? "bg-good text-white" : b.hit === "partly" ? "bg-white text-ink" : "bg-bad text-white"}`}
            >
              {b.hit === "yes" ? <Check className="size-3.5" /> : b.hit === "partly" ? <Minus className="size-3.5" /> : <X className="size-3.5" />}
            </span>
            <div>
              <div className="font-medium text-ink">
                {i + 1}. {b.beat}
              </div>
              <div className="text-ink-2">{b.note}</div>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

/**
 * What leads a conversation review: what the other person really needed, the
 * winning path, how you did on your plan target, and the two ways to practise:
 * replay the tape turn by turn, or play the conversation again.
 */
export function GamePlanCard({
  session,
  tape,
  focus,
}: {
  session: Session;
  tape: GameTape;
  focus: { result: { passed: boolean; count: number; note: string }; target: { title: string } } | null;
}) {
  const navigate = useNavigate();
  const { rematch, busy, error } = useRematch();
  return (
    <section className="sheet p-6 md:p-10">
      <h2 className="t-h5 text-ink">What {session.brief.counterpart.name} really needed</h2>
      <p className="mt-2 max-w-[70ch] text-pretty text-[16px] text-ink-2">{tape.their_need}</p>

      {focus && (
        <div className={`mt-5 inline-flex max-w-full items-start gap-2 rounded-[15px] px-4 py-3 ${focus.result.passed ? "bg-good-soft text-good-ink" : "bg-bad-soft text-bad"}`}>
          {focus.result.passed ? <Check className="mt-0.5 size-4 shrink-0" /> : <X className="mt-0.5 size-4 shrink-0" />}
          <span>
            <strong>Your target, {focus.target.title}:</strong> {focus.result.passed ? "passed" : "not yet"}. <span className="text-ink-2">{focus.result.note}</span>
          </span>
        </div>
      )}

      {tape.game_plan.length > 0 && (
        <div className="mt-8">
          <h3 className="font-display text-[16px] font-semibold tracking-[-0.4px] text-ink">The winning path</h3>
          <ol className="mt-3 space-y-3">
            {tape.game_plan.map((g, i) => (
              <li key={i} className="flex gap-4">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-ink font-display text-[14px] font-semibold text-white">{i + 1}</span>
                <div className="min-w-0 max-w-[70ch]">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-display text-[16px] font-semibold tracking-[-0.4px] text-ink">{g.beat}</span>
                    <span className="rounded-[6px] bg-bg px-2 py-0.5 text-[12px] text-ink-2">{conversationMoveById[g.move]?.name}</span>
                  </div>
                  <p className="mt-0.5 text-ink">“{g.line}”</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      )}

      <div className="mt-8 flex flex-wrap items-center gap-3">
        <ArrowButton onClick={() => navigate(`/tape/${session.id}`)}>Replay it turn by turn</ArrowButton>
        <button className="btn btn-ghost" disabled={busy} onClick={() => rematch(session.id)}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Swords className="size-4" />} Play it again with this plan
        </button>
      </div>
      <p className="mt-3 max-w-[70ch] text-muted">
        Replay: one moment at a time, see what they needed, then say the better line out loud. Play again: same person, same opening line, with this plan on screen.
      </p>
      {error && (
        <div className="mt-4">
          <ErrorBox message={error} />
        </div>
      )}
    </section>
  );
}

/** The conversation replayed turn by turn, with what was needed at each moment. Replaces the plain transcript. */
export function TurnByTurn({ session, tape, evidence }: { session: Session; tape: GameTape; evidence: { quote: string; n: number; turn: number }[] }) {
  const userTurns = session.turns.filter((t) => t.role === "user");
  const ordinal = new Map(userTurns.map((t, i) => [t.idx, i + 1]));
  const coach = new Map(tape.turns.map((t) => [t.turn_index, t]));
  const name = session.brief.counterpart.name;

  return (
    <div className="space-y-3">
      {session.turns.map((t) => {
        if (t.role === "counterpart")
          return (
            <div key={t.idx} className="max-w-[85%] rounded-[20px] rounded-bl-[6px] bg-bg px-5 py-3 text-[15px] leading-[1.55] text-ink">
              <div className="mb-1 text-[12px] font-semibold">{name}</div>
              {t.text}
            </div>
          );
        const n = ordinal.get(t.idx)!;
        const c = coach.get(t.idx);
        const outcome = c ? OUTCOME[c.outcome] : null;
        const late = tape.sequencing.filter((s) => s.said_at === t.idx);
        const missing = tape.sequencing.filter((s) => s.belonged_at === t.idx);
        const show = tape.showmanship.filter((s) => s.turn_index === t.idx);
        const turning = tape.turning_point.turn_index === t.idx;
        return (
          <div key={t.idx} id={`turn-${t.idx}`} className="ml-auto max-w-[92%] scroll-mt-28">
            <div className="rounded-[20px] rounded-br-[6px] bg-panel px-5 py-3 text-[15px] leading-[1.55] text-ink">
              <div className="mb-1 flex flex-wrap items-center gap-2 text-[12px]">
                <span className="font-semibold">Your turn {n}</span>
                {outcome && (
                  <span className={`inline-flex items-center gap-1 rounded-[6px] px-2 py-0.5 ${outcome.cls}`}>
                    <outcome.icon className="size-3" /> {outcome.label}
                  </span>
                )}
                {turning && (
                  <span className="inline-flex items-center gap-1 rounded-[6px] bg-ink px-2 py-0.5 text-white">
                    <Flag className="size-3" /> Turning point
                  </span>
                )}
              </div>
              {t.coaching?.original && (
                <p className="mb-2 text-[12px] text-muted">
                  <span className="font-semibold">First try, before the coach:</span> <span className="line-through decoration-bad/50">{t.coaching.original}</span>
                </p>
              )}
              <HighlightedText text={t.text} evidence={evidence.filter((e) => e.turn === t.idx)} />
              {t.audio && <AudioClip className="mt-3 max-w-[340px]" src={api.audioUrl(session.id, t.idx)} fallbackSeconds={t.metrics?.speakingSeconds} />}
            </div>

            {(c || late.length > 0 || missing.length > 0 || show.length > 0 || turning) && (
              <div className="mt-2 space-y-2 rounded-[15px] border border-line bg-white px-5 py-4">
                {turning && <p className="text-ink">{tape.turning_point.note}</p>}
                {missing.map((m, i) => (
                  <Callout key={`m${i}`} icon={ArrowDown} tone="warn" target={m.said_at} label={`Belonged here, but you only said it in turn ${ordinal.get(m.said_at)}`}>
                    {m.what}. {m.why}
                  </Callout>
                ))}
                {late.map((m, i) => (
                  <Callout key={`l${i}`} icon={ArrowUp} tone="warn" target={m.belonged_at} label={`Too late: this belonged in turn ${ordinal.get(m.belonged_at)}`}>
                    {m.what}
                  </Callout>
                ))}
                {c && (
                  <div>
                    <p className="text-ink-2">
                      <span className="font-semibold text-ink">{name} needed:</span> {c.they_needed}
                    </p>
                    {c.better_line ? (
                      <p className="mt-1.5">
                        <span className="mr-1 rounded-[6px] bg-bg px-2 py-0.5 text-[12px] text-ink">{conversationMoveById[c.move]?.name}</span>
                        <span className="text-ink">“{c.better_line}”</span>
                      </p>
                    ) : (
                      <p className="mt-1.5 flex items-center gap-1.5 text-good-ink">
                        <Check className="size-3.5" /> Strong move: {conversationMoveById[c.move]?.name.toLowerCase()}.
                      </p>
                    )}
                  </div>
                )}
                {show.map((s, i) => (
                  <p key={`s${i}`} className="text-ink-2">
                    <span className="font-semibold text-ink">Presence · {conversationMoveById[s.move]?.name}:</span> {s.note} <span className="text-ink">“{s.line}”</span>
                  </p>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function Callout({ icon: Icon, label, children, target }: { icon: typeof ArrowUp; tone: "warn"; label: string; children: React.ReactNode; target: number }) {
  return (
    <div className="rounded-[10px] bg-warn-soft px-4 py-3">
      <a href={`#turn-${target}`} className="flex items-center gap-1.5 text-[12px] font-semibold text-ink hover:underline">
        <Icon className="size-3.5" /> {label}
      </a>
      <p className="mt-1 text-ink-2">{children}</p>
    </div>
  );
}

/** Older conversations have no game tape yet: make one on request. */
export function MakeGameTape({ sessionId, onDone }: { sessionId: string; onDone: (s: Session) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <section className="card flex flex-wrap items-center justify-between gap-4 p-6">
      <div className="max-w-[620px]">
        <div className="font-display text-[16px] font-semibold tracking-[-0.4px] text-ink">See how the conversation was won or lost</div>
        <p className="mt-1 text-ink-2">Turn by turn: what they needed, what you did, what came too late, and the winning path for a rematch.</p>
        {error && <p className="mt-2 text-bad">{error}</p>}
      </div>
      <button
        className="btn"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            onDone(await api.gameTape(sessionId));
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />} {busy ? "Reviewing the tape… (about a minute)" : "Review the game tape"}
      </button>
    </section>
  );
}
