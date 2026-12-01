import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { ArrowRight, Check, RotateCcw, SkipForward, X } from "lucide-react";
import { api } from "../lib/api";
import { useRecorder, type Recording } from "../lib/recorder";
import { ArrowButton, ErrorBox, Spinner } from "../components/ui";
import { RecordControl, Shell } from "./Train";
import { moveById, type Workshop, type WorkshopMode, type WorkshopResult } from "../../../shared/sentences";
import type { AppConfig } from "../../../shared/types";

type Phase = { kind: "overview" } | { kind: "step"; index: number; mode: "try" | "model" } | { kind: "full" } | { kind: "done" };

/**
 * Sentence workshop: rebuild one of your answers piece by piece.
 * For each piece: say it your way using the named move, then say the strong
 * version. Finally, say the whole answer again from the outline alone.
 */
export default function WorkshopPage({ config }: { config: AppConfig }) {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [w, setW] = useState<Workshop | null>(null);
  const [phase, setPhase] = useState<Phase>({ kind: "overview" });
  const [result, setResult] = useState<WorkshopResult | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [locale, setLocale] = useState("en-US");
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    api.profile().then((p) => setLocale(p.locale)).catch(() => undefined);
    const id = params.get("id");
    const session = params.get("session") ?? undefined;
    const turn = params.get("turn");
    (id ? api.workshop(id) : api.createWorkshop(session, turn ? Number(turn) : undefined))
      .then((ws) => {
        setW(ws);
        if (!id) navigate(`/workshop?id=${ws.id}`, { replace: true });
      })
      .catch((e) => setError(e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const mode: WorkshopMode | null = phase.kind === "step" ? phase.mode : phase.kind === "full" ? "full" : null;

  const onRecorded = async (r: Recording) => {
    if (!w || !mode) return;
    setChecking(true);
    setError(null);
    try {
      setResult(
        await api.workshopAttempt(w.id, {
          mode,
          step: phase.kind === "step" ? phase.index : 0,
          audio: config.stt === "deepgram" ? r.blob : undefined,
          text: r.browserText,
        }),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setChecking(false);
    }
  };
  const rec = useRecorder({ locale, enabled: !!mode && !result && !checking, onDone: onRecorded, maxSeconds: mode === "full" ? 150 : 45 });

  const next = () => {
    if (!w) return;
    setResult(null);
    setError(null);
    if (phase.kind === "overview") setPhase({ kind: "step", index: 0, mode: "try" });
    else if (phase.kind === "step" && phase.mode === "try") setPhase({ ...phase, mode: "model" });
    else if (phase.kind === "step") setPhase(phase.index + 1 < w.steps.length ? { kind: "step", index: phase.index + 1, mode: "try" } : { kind: "full" });
    else setPhase({ kind: "done" });
  };

  const exit = () => navigate(-1);
  if (error && !w) return <Shell onExit={exit}><ErrorBox message={error} /></Shell>;
  if (!w)
    return (
      <Shell onExit={exit}>
        <div className="sheet mx-auto max-w-[680px] p-8">
          <Spinner label="Your coach is breaking your answer into pieces… (about 30 seconds)" />
        </div>
      </Shell>
    );

  const step = phase.kind === "step" ? w.steps[phase.index] : null;
  const move = step ? moveById[step.move] : null;

  return (
    <Shell onExit={exit}>
      <div className="text-center">
        <div className="eyebrow">Sentence workshop</div>
        <h1 className="t-h4 mt-2 text-ink">Build it short, correct and to the point</h1>
        <ol className="mt-6 flex flex-wrap justify-center gap-1.5" aria-label="Pieces">
          {w.steps.map((s, i) => {
            const at = phase.kind === "step" ? phase.index : phase.kind === "overview" ? -1 : w.steps.length;
            return (
              <li
                key={i}
                aria-current={i === at ? "step" : undefined}
                className={`rounded-[30px] px-3 py-1.5 text-[12px] ${i === at ? "bg-ink text-white" : i < at ? "bg-good-soft text-good-ink" : "bg-white text-muted"}`}
              >
                {i < at && <Check className="-mt-0.5 mr-1 inline size-3" />}
                {s.cue}
              </li>
            );
          })}
          <li className={`rounded-[30px] px-3 py-1.5 text-[12px] ${phase.kind === "full" ? "bg-ink text-white" : phase.kind === "done" ? "bg-good-soft text-good-ink" : "bg-white text-muted"}`}>
            Whole answer
          </li>
        </ol>
      </div>

      <div className="mx-auto mt-8 w-full max-w-[680px]">
        {phase.kind === "overview" && (
          <div className="sheet p-6 md:p-8">
            {w.question && (
              <>
                <div className="text-[12px] text-muted">The question</div>
                <p className="mt-1 font-medium text-ink">“{w.question}”</p>
              </>
            )}
            <div className="mt-5 text-[12px] text-muted">What you said</div>
            <p className="mt-1 leading-relaxed text-ink-2">{w.original}</p>
            <p className="mt-6 text-[16px] text-ink">
              We'll rebuild it in {w.steps.length} pieces. For each piece you'll learn one move, <strong>say it your way first</strong>, then say the strong version. At
              the end you'll say the whole answer from the outline alone.
            </p>
            <div className="mt-4 flex flex-wrap gap-1.5">
              {[...new Set(w.steps.map((s) => s.move))].map((m) => (
                <span key={m} className="rounded-[6px] bg-bg px-2.5 py-1 text-[12px] text-ink">
                  {moveById[m].name}
                </span>
              ))}
            </div>
            <div className="mt-8">
              <ArrowButton onClick={next}>Start with piece 1</ArrowButton>
            </div>
          </div>
        )}

        {step && move && phase.kind === "step" && (
          <div className="sheet p-6 md:p-8">
            <div className="flex items-center justify-between text-[12px] text-muted">
              <span>
                Piece {phase.index + 1} of {w.steps.length} · {phase.mode === "try" ? "your way" : "the strong version"}
              </span>
              {!result && (
                <button className="flex items-center gap-1 hover:text-ink" onClick={next}>
                  Skip <SkipForward className="size-3" />
                </button>
              )}
            </div>

            <div className="mt-4 rounded-[15px] bg-bg p-4">
              <div className="flex items-center gap-2 font-semibold text-ink">
                <span className="size-1.5 rounded-full bg-signal" aria-hidden /> Move: {move.name}
              </div>
              <p className="mt-1 text-ink-2">{move.rule}</p>
              <p className="mt-1 text-[12px] text-muted">Like: “{move.example}”</p>
            </div>

            <div className="mt-5">
              <div className="text-[12px] text-muted">{step.original ? "You said" : "You left this out"}</div>
              {step.original ? <p className="mt-1 text-ink-2 line-through decoration-bad/50">{step.original}</p> : <p className="mt-1 text-ink-2">({step.cue})</p>}
              <p className="mt-2 text-[12px] text-muted">{step.why}</p>
            </div>

            {phase.mode === "try" ? (
              !result && <p className="t-h6 mt-6 font-display font-semibold text-ink">Say this piece your way, using the move.</p>
            ) : (
              <div className="mt-6">
                <div className="text-[12px] text-muted">Strong version: say it</div>
                <p className="t-h5 mt-1 font-display font-semibold text-ink">{step.model}</p>
              </div>
            )}

            {!result ? (
              <RecordControl rec={rec} checking={checking} />
            ) : (
              <AttemptResult result={result} onAgain={() => setResult(null)} onNext={next} nextLabel={phase.mode === "try" ? "See the strong version" : "Next piece"} />
            )}
            {(error || rec.error) && (
              <div className="mt-4">
                <ErrorBox message={(error ?? rec.error)!} />
              </div>
            )}
          </div>
        )}

        {phase.kind === "full" && (
          <div className="sheet p-6 md:p-8">
            <h2 className="t-h5 text-ink">Now the whole answer, from the outline</h2>
            {w.question && <p className="mt-2 text-ink-2">“{w.question}”</p>}
            <ol className="mt-5 space-y-2">
              {w.steps.map((s, i) => (
                <li key={i} className="flex items-center gap-3">
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-bg font-display text-[13px] font-semibold text-ink">{i + 1}</span>
                  <span className="font-medium text-ink">{s.cue}</span>
                  <span className="text-[12px] text-muted">{moveById[s.move].name}</span>
                </li>
              ))}
            </ol>
            <p className="mt-4 text-[12px] text-muted">No script this time. Short sentences, one per cue. It doesn't have to match the model word for word.</p>
            {!result ? (
              <RecordControl rec={rec} checking={checking} />
            ) : (
              <>
                <AttemptResult result={result} onAgain={() => setResult(null)} onNext={next} nextLabel="Finish" />
                <div className="mt-6 grid gap-3 md:grid-cols-2">
                  <div className="rounded-[15px] bg-bg p-4">
                    <div className="eyebrow">Before</div>
                    <p className="mt-2 text-[12px] leading-relaxed text-ink-2">{w.original}</p>
                  </div>
                  <div className="rounded-[15px] bg-good-soft p-4 text-good-ink">
                    <div className="text-[12px] font-semibold">Model</div>
                    <p className="mt-2 text-[12px] leading-relaxed">{w.steps.map((s) => s.model).join(" ")}</p>
                  </div>
                </div>
              </>
            )}
            {(error || rec.error) && (
              <div className="mt-4">
                <ErrorBox message={(error ?? rec.error)!} />
              </div>
            )}
          </div>
        )}

        {phase.kind === "done" && (
          <div className="sheet p-8 text-center">
            <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-good-soft text-good-ink">
              <Check className="size-5" />
            </div>
            <h2 className="t-h5 mt-4 text-ink">Answer rebuilt</h2>
            <p className="mx-auto mt-3 max-w-[480px] text-[16px] text-ink">{w.takeaway}</p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <button className="btn btn-ghost" onClick={() => setPhase({ kind: "full" })}>
                <RotateCcw className="size-4" /> Say the whole answer again
              </button>
              <button className="btn" onClick={() => (window.location.href = "/workshop")}>
                Rebuild another old answer <ArrowRight className="size-4" />
              </button>
            </div>
            <Link to="/" className="mt-4 inline-block text-[12px] text-muted hover:text-ink">
              Back to today
            </Link>
          </div>
        )}
      </div>
    </Shell>
  );
}

function AttemptResult({ result, onAgain, onNext, nextLabel }: { result: WorkshopResult; onAgain: () => void; onNext: () => void; nextLabel: string }) {
  return (
    <div className="mt-6 space-y-4">
      <div className={`flex items-start gap-3 rounded-[15px] p-4 ${result.passed ? "bg-good-soft text-good-ink" : "bg-bad-soft text-rust"}`}>
        <span className={`mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full text-white ${result.passed ? "bg-good" : "bg-bad"}`}>
          {result.passed ? <Check className="size-3.5" /> : <X className="size-3.5" />}
        </span>
        <div>
          <div className="font-semibold">{result.passed ? "Strong" : "Not yet"}</div>
          <p className="mt-0.5">{result.note}</p>
        </div>
      </div>
      <p className="text-[12px] text-muted">
        <span className="font-semibold">I heard:</span> “{result.said}”
      </p>
      {result.polished && (
        <div className="rounded-[15px] bg-bg px-4 py-3">
          <div className="text-[12px] text-muted">Your version, tightened</div>
          <p className="mt-1 font-medium text-ink">{result.polished}</p>
        </div>
      )}
      {!!result.missing?.length && <p className="text-[12px] text-muted">Skipped: {result.missing.join(", ")}</p>}
      <div className="flex flex-wrap justify-end gap-3 pt-2">
        <button className={`btn ${result.passed ? "btn-ghost" : ""}`} onClick={onAgain}>
          <RotateCcw className="size-4" /> Try again
        </button>
        <button className={`btn ${result.passed ? "" : "btn-ghost"}`} onClick={onNext}>
          {nextLabel} <ArrowRight className="size-4" />
        </button>
      </div>
    </div>
  );
}
