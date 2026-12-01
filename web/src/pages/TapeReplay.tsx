import { useState } from "react";
import { useNavigate, useParams } from "react-router";
import { ArrowDown, ArrowRight, ArrowUp, Check, Eye, Flag, Minus, RotateCcw, SkipForward, TrendingDown, TrendingUp, X } from "lucide-react";
import { api } from "../lib/api";
import { useLoad } from "../lib/hooks";
import { useRecorder, type Recording } from "../lib/recorder";
import { AudioClip } from "../components/AudioClip";
import { useRematch } from "../components/GameTape";
import { ArrowButton, ErrorBox, Spinner } from "../components/ui";
import { RecordControl, Shell } from "./Train";
import { conversationMoveById } from "../../../shared/conversation";
import type { RepResult } from "../../../shared/plan";
import type { AppConfig } from "../../../shared/types";

const OUTCOME = {
  gained: { label: "Gained ground", cls: "bg-good-soft text-good-ink", icon: TrendingUp },
  held: { label: "Held", cls: "bg-bg text-ink-2", icon: Minus },
  lost: { label: "Lost ground", cls: "bg-bad-soft text-bad", icon: TrendingDown },
} as const;

/**
 * Replay the game tape: instead of reading a long breakdown, step through the
 * moments that mattered one at a time. See what they said and needed, think
 * how you'd answer, then say the better line out loud.
 */
export default function TapeReplay({ config }: { config: AppConfig }) {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const { data: session, error } = useLoad(() => api.session(id), [id]);
  const { data: profile } = useLoad(() => api.profile());
  const { rematch, busy, error: rematchError } = useRematch();
  const [index, setIndex] = useState(-1); // -1 intro, moments.length = end
  const [revealed, setRevealed] = useState(false);
  const [result, setResult] = useState<RepResult | null>(null);
  const [checking, setChecking] = useState(false);
  const [repError, setRepError] = useState<string | null>(null);
  const [passed, setPassed] = useState<Set<number>>(new Set());

  const tape = session?.gameTape ?? null;
  const userTurns = session?.turns.filter((t) => t.role === "user") ?? [];
  const ordinal = new Map(userTurns.map((t, i) => [t.idx, i + 1]));
  // The moments worth replaying: anything that wasn't already a strong move, plus the turning point.
  const moments = (tape?.turns ?? []).filter((t) => t.better_line.trim() && (t.outcome !== "gained" || t.turn_index === tape!.turning_point.turn_index));
  const moment = index >= 0 ? moments[index] : undefined;
  const turn = moment ? session?.turns.find((t) => t.idx === moment.turn_index) : undefined;
  const before = moment ? [...(session?.turns ?? [])].reverse().find((t) => t.idx < moment.turn_index && t.role === "counterpart") : undefined;
  const name = session?.brief.counterpart.name ?? "They";

  const onRecorded = async (r: Recording) => {
    if (!moment) return;
    setChecking(true);
    setRepError(null);
    try {
      const res = await api.rep({
        targetId: null,
        kind: "shadow",
        item: { id: `tape-${moment.turn_index}`, wrong: turn?.text ?? "", right: moment.better_line, key: "", why: moment.they_needed },
        audio: config.stt === "deepgram" ? r.blob : undefined,
        text: r.browserText,
        vad: r.vad,
        frames: r.frames,
      });
      setResult(res);
      if (res.passed) setPassed((p) => new Set(p).add(moment.turn_index));
    } catch (e) {
      setRepError((e as Error).message);
    } finally {
      setChecking(false);
    }
  };
  const rec = useRecorder({ locale: profile?.locale ?? "en-US", enabled: !!moment && revealed && !result && !checking, onDone: onRecorded, maxSeconds: 60 });

  const go = (i: number) => {
    setIndex(i);
    setRevealed(false);
    setResult(null);
    setRepError(null);
  };
  const exit = () => navigate(`/review/${id}`);

  if (error) return <Shell onExit={exit}><ErrorBox message={error} /></Shell>;
  if (!session) return <Shell onExit={exit}><Spinner label="Loading the tape…" /></Shell>;
  if (!tape)
    return (
      <Shell onExit={exit}>
        <ErrorBox message="This conversation has no game tape yet. Open its review and choose “Review the game tape” first." />
      </Shell>
    );

  return (
    <Shell onExit={exit}>
      <div className="text-center">
        <div className="text-[12px] text-muted">Replay · {session.title}</div>
        <h1 className="t-h4 mt-2 text-balance text-ink">One moment at a time</h1>
        <ol className="mt-6 flex flex-wrap justify-center gap-1.5" aria-label="Moments">
          {moments.map((m, i) => (
            <li key={m.turn_index}>
              <button
                onClick={() => go(i)}
                aria-current={i === index ? "step" : undefined}
                className={`rounded-[30px] px-3 py-1.5 text-[12px] transition-colors ${
                  i === index ? "bg-ink text-white" : passed.has(m.turn_index) ? "bg-good-soft text-good-ink" : "bg-white text-muted hover:text-ink"
                }`}
              >
                {passed.has(m.turn_index) && <Check className="-mt-0.5 mr-1 inline size-3" />}
                Your turn {ordinal.get(m.turn_index)}
              </button>
            </li>
          ))}
          <li className={`rounded-[30px] px-3 py-1.5 text-[12px] ${index >= moments.length ? "bg-ink text-white" : "bg-white text-muted"}`}>Play it again</li>
        </ol>
      </div>

      <div className="mx-auto mt-8 w-full max-w-[680px]">
        {index === -1 && (
          <div className="sheet p-6 md:p-8">
            <h2 className="t-h5 text-ink">What {name} really needed</h2>
            <p className="mt-2 text-pretty text-[16px] text-ink-2">{tape.their_need}</p>
            <p className="mt-6 text-pretty text-[16px] text-ink">
              {moments.length} moments decided this conversation. For each one: read what {name} said, think how you'd answer, then see the better line and{" "}
              <strong>say it out loud</strong>.
            </p>
            <div className="mt-8">
              <ArrowButton onClick={() => go(0)}>Start with the first moment</ArrowButton>
            </div>
          </div>
        )}

        {moment && (
          <div className="sheet p-6 md:p-8">
            <div className="flex flex-wrap items-center gap-2 text-[12px]">
              <span className="text-muted">
                Moment {index + 1} of {moments.length} · your turn {ordinal.get(moment.turn_index)}
              </span>
              <OutcomeChip outcome={moment.outcome} />
              {tape.turning_point.turn_index === moment.turn_index && (
                <span className="inline-flex items-center gap-1 rounded-[6px] bg-ink px-2 py-0.5 text-white">
                  <Flag className="size-3" /> Turning point
                </span>
              )}
              {!result && (
                <button className="ml-auto flex items-center gap-1 text-muted hover:text-ink" onClick={() => go(index + 1)}>
                  Skip <SkipForward className="size-3" />
                </button>
              )}
            </div>

            {before && (
              <div className="mt-5 rounded-[20px] rounded-bl-[6px] bg-bg px-5 py-3">
                <div className="text-[12px] font-semibold text-ink">{name}</div>
                <p className="mt-1 text-ink">{before.text}</p>
              </div>
            )}
            {turn && (
              <details className="mt-3">
                <summary className="cursor-pointer text-[12px] text-muted hover:text-ink">What you said</summary>
                <p className="mt-2 text-ink-2">{turn.text}</p>
                {turn.audio && <AudioClip className="mt-2 max-w-[340px] !bg-bg" src={api.audioUrl(session.id, turn.idx)} fallbackSeconds={turn.metrics?.speakingSeconds} />}
              </details>
            )}

            <div className="mt-5 space-y-2">
              <p className="text-[16px] text-ink">
                <span className="font-semibold">{name} needed:</span> {moment.they_needed}
              </p>
              {tape.turning_point.turn_index === moment.turn_index && <p className="text-ink-2">{tape.turning_point.note}</p>}
              {tape.sequencing
                .filter((q) => q.said_at === moment.turn_index || q.belonged_at === moment.turn_index)
                .map((q, i) => (
                  <p key={i} className="flex gap-2 rounded-[10px] bg-warn-soft px-3 py-2 text-ink">
                    {q.said_at === moment.turn_index ? <ArrowUp className="mt-1 size-3.5 shrink-0" /> : <ArrowDown className="mt-1 size-3.5 shrink-0" />}
                    <span>
                      {q.said_at === moment.turn_index ? `Too late. This belonged in your turn ${ordinal.get(q.belonged_at)}: ` : `This is where it belonged (you only said it in turn ${ordinal.get(q.said_at)}): `}
                      {q.what}
                    </span>
                  </p>
                ))}
              <p className="text-ink-2">
                <span className="rounded-[6px] bg-bg px-2 py-0.5 text-[12px] font-semibold text-ink">{conversationMoveById[moment.move]?.name}</span>{" "}
                {conversationMoveById[moment.move]?.rule}
              </p>
            </div>

            {!revealed ? (
              <div className="mt-8 flex flex-col items-center gap-3 text-center">
                <p className="text-ink">How would you answer now? Think of your first sentence.</p>
                <button className="btn" onClick={() => setRevealed(true)}>
                  <Eye className="size-4" /> Show the better line
                </button>
              </div>
            ) : (
              <>
                <div className="mt-6">
                  <div className="text-[12px] text-muted">Say this</div>
                  <p className="t-h5 mt-1 text-pretty font-display font-semibold text-ink">{moment.better_line}</p>
                </div>
                {!result ? (
                  <RecordControl rec={rec} checking={checking} />
                ) : (
                  <div className="mt-6 space-y-4">
                    <div className={`flex items-start gap-3 rounded-[15px] p-4 ${result.passed ? "bg-good-soft text-good-ink" : "bg-bad-soft text-rust"}`}>
                      <span className={`mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full text-white ${result.passed ? "bg-good" : "bg-bad"}`}>
                        {result.passed ? <Check className="size-3.5" /> : <X className="size-3.5" />}
                      </span>
                      <div>
                        <div className="font-semibold">{result.passed ? "That's the line" : "Not quite"}</div>
                        <p className="mt-0.5">{result.passed ? "Say it once more without looking, so it's yours." : "Read it once more, slowly, word for word."}</p>
                      </div>
                    </div>
                    <p className="text-[12px] text-muted">
                      <span className="font-semibold">I heard:</span> “{result.said}”
                    </p>
                    <div className="flex flex-wrap justify-end gap-3">
                      <button className={`btn ${result.passed ? "btn-ghost" : ""}`} onClick={() => setResult(null)}>
                        <RotateCcw className="size-4" /> Say it again
                      </button>
                      <button className={`btn ${result.passed ? "" : "btn-ghost"}`} onClick={() => go(index + 1)}>
                        Next moment <ArrowRight className="size-4" />
                      </button>
                    </div>
                  </div>
                )}
                {(repError || rec.error) && (
                  <div className="mt-4">
                    <ErrorBox message={(repError ?? rec.error)!} />
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {index >= moments.length && (
          <div className="sheet p-6 md:p-8">
            <h2 className="t-h5 text-ink">Now play it for real</h2>
            <p className="mt-2 text-ink-2">Same person, same opening line. Hit these, in this order:</p>
            <ol className="mt-5 space-y-3">
              {tape.game_plan.map((g, i) => (
                <li key={i} className="flex gap-3">
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-ink font-display text-[13px] font-semibold text-white">{i + 1}</span>
                  <div>
                    <div className="font-medium text-ink">{g.beat}</div>
                    <div className="text-[12px] text-muted">“{g.line}”</div>
                  </div>
                </li>
              ))}
            </ol>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <ArrowButton busy={busy} disabled={busy} onClick={() => rematch(session.id)}>
                Play it again with this plan
              </ArrowButton>
              <button className="btn btn-ghost" onClick={() => go(0)}>
                <RotateCcw className="size-4" /> Replay the moments again
              </button>
            </div>
            {rematchError && (
              <div className="mt-4">
                <ErrorBox message={rematchError} />
              </div>
            )}
          </div>
        )}
      </div>
    </Shell>
  );
}

function OutcomeChip({ outcome }: { outcome: keyof typeof OUTCOME }) {
  const o = OUTCOME[outcome];
  return (
    <span className={`inline-flex items-center gap-1 rounded-[6px] px-2 py-0.5 ${o.cls}`}>
      <o.icon className="size-3" /> {o.label}
    </span>
  );
}
