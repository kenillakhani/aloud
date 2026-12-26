import { useState } from "react";
import { ArrowRight, Check, Loader2, RotateCcw, X } from "lucide-react";
import { api } from "../lib/api";
import { useRecorder, type Recording } from "../lib/recorder";
import { getPrefs } from "../lib/prefs";
import { RecordControl } from "../pages/Train";
import { ErrorBox } from "./ui";
import { conversationMoveById, type LiveCoaching } from "../../../shared/conversation";
import type { AppConfig, Turn } from "../../../shared/types";

/**
 * Practice mode: the conversation pauses right after an answer that needs
 * fixing. Two versions side by side: the same answer in correct English, and
 * what would win at this moment. Say one, then the other person replies to it.
 */
export function CoachPause({
  sessionId,
  turn,
  coaching,
  name,
  locale,
  config,
  onRetake,
  onContinue,
}: {
  sessionId: string;
  turn: Turn;
  coaching: LiveCoaching | null;
  name: string;
  locale: string;
  config: AppConfig;
  onRetake: (t: Turn) => void;
  onContinue: () => void;
}) {
  const [checking, setChecking] = useState(false);
  const [retaken, setRetaken] = useState<Turn | null>(null);
  const [error, setError] = useState<string | null>(null);

  const onRecorded = async (r: Recording) => {
    setChecking(true);
    setError(null);
    try {
      const keep = getPrefs().keepRecordings;
      const t = await api.retake(sessionId, turn.idx, {
        audio: config.stt === "deepgram" || keep ? r.blob : undefined,
        keep,
        text: r.browserText,
        vad: r.vad,
        frames: r.frames,
      });
      setRetaken(t);
      onRetake(t);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setChecking(false);
    }
  };
  const rec = useRecorder({ locale, enabled: !!coaching && !retaken && !checking, onDone: onRecorded, maxSeconds: 90 });

  if (!coaching)
    return (
      <div className="sheet fade-up flex items-center gap-3 p-5" aria-live="polite">
        <Loader2 className="size-4 animate-spin text-muted" />
        <span className="text-ink-2">Your coach is checking that answer…</span>
        <button className="dot-link ml-auto" onClick={onContinue}>
          <span>Skip, keep talking</span>
        </button>
      </div>
    );

  const move = conversationMoveById[coaching.move];
  const result = retaken?.coaching?.retake;

  return (
    <section className="sheet fade-up p-6 md:p-8" aria-live="polite">
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex items-center gap-2 font-semibold text-ink">
          <span className="size-1.5 rounded-full bg-signal" aria-hidden /> Coach: let's fix this one before {name} answers
        </span>
        {move && <span className="ml-auto rounded-[6px] bg-bg px-2.5 py-1 text-[12px] text-ink">{move.name}</span>}
      </div>

      <div className="mt-5">
        <div className="text-[12px] text-muted">You said</div>
        <p className="mt-1 text-ink-2">{coaching.original ?? turn.text}</p>
      </div>

      <div className="mt-5 grid gap-3 md:grid-cols-2">
        <div className="rounded-[15px] bg-bg p-5">
          <div className="text-[12px] font-semibold text-ink">Correct English</div>
          <p className="mt-2 text-[16px] text-ink">{coaching.correct}</p>
          {coaching.fixes.length > 0 && (
            <ul className="mt-3 space-y-1 text-[12px]">
              {coaching.fixes.map((f, i) => (
                <li key={i} className="text-ink-2">
                  <span className="line-through decoration-bad/60">{f.wrong}</span> → <span className="font-medium text-ink">{f.right}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="band rounded-[15px] p-5">
          <div className="text-[12px] font-semibold text-white/70">What wins here</div>
          <p className="mt-2 text-[16px] text-white">{coaching.win}</p>
          <p className="mt-3 text-[12px] text-white/70">{coaching.why}</p>
        </div>
      </div>

      {!retaken ? (
        <>
          <p className="mt-6 text-center text-ink">Now say it out loud: the winning line, or your corrected version. {name} will answer that.</p>
          <RecordControl rec={rec} checking={checking} />
          <div className="mt-2 text-center">
            <button className="dot-link" onClick={onContinue}>
              <span>Skip, keep my first answer</span>
            </button>
          </div>
        </>
      ) : (
        <div className="mt-6 space-y-4">
          <div className={`flex items-start gap-3 rounded-[15px] p-4 ${result?.passed ? "bg-good-soft text-good-ink" : "bg-bad-soft text-rust"}`}>
            <span className={`mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full text-white ${result?.passed ? "bg-good" : "bg-bad"}`}>
              {result?.passed ? <Check className="size-3.5" /> : <X className="size-3.5" />}
            </span>
            <div>
              <div className="font-semibold">{result?.passed ? "Much better" : "Not quite the same yet"}</div>
              <p className="mt-0.5">
                {result?.passed ? `${name} will answer this version.` : "Try once more, slowly, or carry on with what you just said."}
              </p>
            </div>
          </div>
          <p className="text-[12px] text-muted">
            <span className="font-semibold">I heard:</span> “{retaken.text}”
          </p>
          <div className="flex flex-wrap justify-end gap-3">
            <button className={`btn ${result?.passed ? "btn-ghost" : ""}`} onClick={() => setRetaken(null)}>
              <RotateCcw className="size-4" /> Say it again
            </button>
            <button className={`btn ${result?.passed ? "" : "btn-ghost"}`} onClick={onContinue}>
              Continue the conversation <ArrowRight className="size-4" />
            </button>
          </div>
        </div>
      )}
      {(error || rec.error) && (
        <div className="mt-4">
          <ErrorBox message={(error ?? rec.error)!} />
        </div>
      )}
    </section>
  );
}
