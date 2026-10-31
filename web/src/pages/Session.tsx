import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { Eye, EyeOff, Keyboard, Loader2, Mic as MicIcon, Square, Target, Volume2, VolumeX, X } from "lucide-react";
import { api } from "../lib/api";
import { BrowserTranscriber, browserSttSupported, Mic } from "../lib/audio";
import { SentenceBuffer, Speaker } from "../lib/voice";
import { getPrefs, usePrefs } from "../lib/prefs";
import { fmtSeconds } from "../lib/format";
import { ErrorBox, LevelBadge, Spinner } from "../components/ui";
import { FRAMEWORKS, tagById } from "../../../shared/skills";
import type { AppConfig, Session, Turn } from "../../../shared/types";

type Phase = "loading" | "brief" | "prep" | "them" | "ready" | "listening" | "processing" | "finishing";

const MAX_TURN_SECONDS = 180;

export default function SessionPage({ config }: { config: AppConfig }) {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const [prefs, setPrefs] = usePrefs();
  const [session, setSession] = useState<Session | null>(null);
  const [phase, _setPhase] = useState<Phase>("loading");
  const [error, setError] = useState<string | null>(null);
  const [live, setLive] = useState(""); // streaming counterpart text
  const [level, setLevel] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [prepLeft, setPrepLeft] = useState<number | null>(null); // timed: seconds left
  const [prepUsed, setPrepUsed] = useState<number | null>(null); // self-paced: seconds so far
  const prepStartedAt = useRef<number | null>(null);
  const prepSecondsRef = useRef<number | undefined>(undefined);
  const [typing, setTyping] = useState(false);
  const [typed, setTyped] = useState("");
  const [revealed, setRevealed] = useState<Set<number>>(new Set());

  const phaseRef = useRef<Phase>("loading");
  const setPhase = (p: Phase) => {
    phaseRef.current = p;
    _setPhase(p);
  };
  const sessionRef = useRef<Session | null>(null);
  const mic = useRef(new Mic());
  const stt = useRef<BrowserTranscriber | null>(null);
  const speaker = useRef<Speaker | null>(null);
  const timer = useRef<number | null>(null);
  const streaming = useRef(false);
  const listenAfterStream = useRef(false);
  const bottom = useRef<HTMLDivElement>(null);

  const updateSession = (s: Session) => {
    sessionRef.current = s;
    setSession(s);
  };
  const appendTurn = (t: Turn) => {
    const s = sessionRef.current!;
    updateSession({ ...s, turns: [...s.turns.filter((x) => x.idx !== t.idx), t].sort((a, b) => a.idx - b.idx) });
  };

  // ── Load ────────────────────────────────────────────────────────────
  useEffect(() => {
    api
      .session(id)
      .then((s) => {
        if (s.status !== "active") return navigate(`/review/${s.id}`, { replace: true });
        updateSession(s);
        setPhase("brief");
      })
      .catch((e) => setError(e.message));
    const m = mic.current;
    return () => {
      if (timer.current) clearInterval(timer.current);
      speaker.current?.stop();
      stt.current?.abort();
      m.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    speaker.current?.update({ muted: prefs.muted, rate: prefs.rate });
    if (prefs.muted) speaker.current?.stop();
  }, [prefs.muted, prefs.rate]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [session?.turns.length, live, phase]);

  // ── Speaking (counterpart) ──────────────────────────────────────────
  const say = async (text: string) => {
    const buf = new SentenceBuffer();
    buf.push(text + " ").forEach((s) => speaker.current?.enqueue(s));
    const rest = buf.flush();
    if (rest) speaker.current?.enqueue(rest);
    await speaker.current?.whenIdle();
  };

  // ── Listening (user) ────────────────────────────────────────────────
  const typingRef = useRef(false);
  typingRef.current = typing;
  const localeRef = useRef("en-US");

  const startListening = () => {
    speaker.current?.stop();
    setError(null);
    if (typingRef.current || !mic.current.isOpen) {
      setPhase("ready");
      return;
    }
    if (prepStartedAt.current !== null) {
      prepSecondsRef.current = Math.round((performance.now() - prepStartedAt.current) / 1000);
      prepStartedAt.current = null;
    }
    mic.current.start();
    const useBrowser = browserSttSupported();
    if (useBrowser) {
      stt.current = new BrowserTranscriber();
      stt.current.start(localeRef.current);
    } else stt.current = null;
    setElapsed(0);
    setPhase("listening");
    void api.prewarm(id);
    const s = sessionRef.current!;
    // Timed drills cut you off a little after the target; self-paced lets you finish.
    const cap = s.brief.drill && getPrefs().timedPrep ? s.brief.drill.speakSeconds + 20 : MAX_TURN_SECONDS;
    if (timer.current) clearInterval(timer.current);
    timer.current = window.setInterval(() => {
      const sec = mic.current.elapsedMs() / 1000;
      setElapsed(sec);
      if (sec >= cap) void finishTurn();
    }, 200);
  };

  const finishTurn = async () => {
    if (phaseRef.current !== "listening") return;
    setPhase("processing");
    setError(null);
    if (timer.current) clearInterval(timer.current);
    try {
      const [{ blob, vad }, browserText] = await Promise.all([mic.current.stop(), stt.current?.stop() ?? Promise.resolve("")]);
      if (vad.speechStartMs === null && !browserText.trim()) {
        setError("I didn't hear anything. Check your microphone, then press Space and speak.");
        setPhase("ready");
        return;
      }
      if (config.stt === "browser" && !browserText.trim()) {
        setError("Speech recognition didn't catch that. Try again, speak a little closer to the mic — or switch to typing.");
        setPhase("ready");
        return;
      }
      const turn = await api.submitTurn(id, { audio: config.stt === "deepgram" ? blob : undefined, text: browserText, vad, prepSeconds: prepSecondsRef.current });
      prepSecondsRef.current = undefined;
      appendTurn(turn);
      await afterUserTurn();
    } catch (e) {
      setError((e as Error).message);
      setPhase("ready");
    }
  };

  const submitTyped = async () => {
    if (!typed.trim()) return;
    setError(null);
    setPhase("processing");
    try {
      const turn = await api.submitTurn(id, { text: typed.trim(), typed: true, prepSeconds: prepSecondsRef.current });
      prepSecondsRef.current = undefined;
      setTyped("");
      appendTurn(turn);
      await afterUserTurn();
    } catch (e) {
      setError((e as Error).message);
      setPhase("ready");
    }
  };

  const afterUserTurn = async () => {
    const s = sessionRef.current!;
    if (s.mode === "retry") return finish();
    setPhase("them");
    setLive("");
    streaming.current = true;
    listenAfterStream.current = false;
    const buf = new SentenceBuffer();
    try {
      const res = await api.reply(id, (delta) => {
        setLive((l) => l + delta);
        buf.push(delta).forEach((sentence) => speaker.current?.enqueue(sentence));
      });
      const rest = buf.flush();
      if (rest) speaker.current?.enqueue(rest);
      streaming.current = false;
      if (res.turn) appendTurn(res.turn);
      setLive("");
      if (listenAfterStream.current) return startListening();
      await speaker.current?.whenIdle();
      if (phaseRef.current !== "them") return;
      if (res.ended || !res.turn) return finish();
      if (getPrefs().autoListen) startListening();
      else setPhase("ready");
    } catch (e) {
      streaming.current = false;
      setLive("");
      setError((e as Error).message);
      setPhase("ready");
    }
  };

  const finish = async () => {
    setPhase("finishing");
    speaker.current?.stop();
    if (timer.current) clearInterval(timer.current);
    try {
      await api.complete(id);
      mic.current.close();
      navigate(`/review/${id}`, { replace: true });
    } catch (e) {
      setError((e as Error).message);
      setPhase("ready");
    }
  };

  // ── Begin ───────────────────────────────────────────────────────────
  const begin = async () => {
    const s = sessionRef.current!;
    const profile = await api.profile().catch(() => null);
    localeRef.current = profile?.locale ?? "en-US";
    try {
      await mic.current.open();
      mic.current.onLevel = setLevel;
    } catch {
      setTyping(true);
      typingRef.current = true;
      setError("Microphone unavailable — you can type your answers instead (delivery metrics won't be measured).");
    }
    speaker.current = new Speaker({
      engine: config.tts,
      gender: s.brief.counterpart.voice,
      seed: s.brief.counterpart.name,
      locale: localeRef.current,
      rate: prefs.rate,
      muted: prefs.muted,
    });
    const last = s.turns.at(-1);
    if (s.mode === "drill" && s.turns.filter((t) => t.role === "user").length === 0) return runPrep();
    if (last?.role === "user") return afterUserTurn();
    if (last?.role === "counterpart") {
      setPhase("them");
      await say(last.text);
      if (phaseRef.current === "them") startListening();
      return;
    }
    startListening();
  };

  const runPrep = async () => {
    const s = sessionRef.current!;
    const drill = s.brief.drill!;
    setPhase("prep");
    setPrepLeft(null);
    setPrepUsed(null);
    await say(drill.prompt);
    if (phaseRef.current !== "prep") return;
    if (!getPrefs().timedPrep) return startSelfPacedPrep();
    if (drill.prepSeconds <= 0) return startListening();
    let left = drill.prepSeconds;
    setPrepLeft(left);
    timer.current = window.setInterval(() => {
      left -= 1;
      setPrepLeft(left);
      if (left <= 0) {
        clearInterval(timer.current!);
        if (phaseRef.current === "prep") startListening();
      }
    }, 1000);
  };

  /** No countdown: a stopwatch runs until you press Space to start speaking. */
  const startSelfPacedPrep = () => {
    if (timer.current) clearInterval(timer.current);
    setPrepLeft(null);
    prepStartedAt.current = performance.now();
    setPrepUsed(0);
    timer.current = window.setInterval(() => {
      if (prepStartedAt.current !== null) setPrepUsed(Math.floor((performance.now() - prepStartedAt.current) / 1000));
    }, 250);
  };

  /** Flip timed/self-paced from the prep card without losing your place. */
  const togglePrepMode = () => {
    const timed = !prefs.timedPrep;
    setPrefs({ timedPrep: timed });
    if (phaseRef.current !== "prep" || (prepLeft === null && prepUsed === null)) return;
    if (timer.current) clearInterval(timer.current);
    if (!timed) return startSelfPacedPrep();
    // Back to timed: whatever is left of the drill's prep time, at least 5s.
    const used = prepUsed ?? 0;
    prepStartedAt.current = null;
    setPrepUsed(null);
    let left = Math.max(5, (sessionRef.current!.brief.drill!.prepSeconds || 0) - used);
    setPrepLeft(left);
    timer.current = window.setInterval(() => {
      left -= 1;
      setPrepLeft(left);
      if (left <= 0) {
        clearInterval(timer.current!);
        if (phaseRef.current === "prep") startListening();
      }
    }, 1000);
  };

  const interrupt = () => {
    speaker.current?.stop();
    if (streaming.current) listenAfterStream.current = true;
    else startListening();
  };

  const endSession = () => {
    const s = sessionRef.current;
    if (!s) return;
    if (s.turns.some((t) => t.role === "user")) void finish();
    else leave();
  };
  const leave = () => {
    speaker.current?.stop();
    const s = sessionRef.current;
    if (s && !s.turns.some((t) => t.role === "user")) void api.abandon(s.id);
    navigate("/");
  };

  // ── Keyboard: Space = start / stop / interrupt ──────────────────────
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.repeat) return;
      const el = e.target as HTMLElement;
      if (el.tagName === "TEXTAREA" || el.tagName === "INPUT" || el.tagName === "SELECT") return;
      e.preventDefault();
      const p = phaseRef.current;
      if (p === "listening") void finishTurn();
      else if (p === "ready" && !typing) startListening();
      else if (p === "them") interrupt();
      else if (p === "prep") {
        if (timer.current) clearInterval(timer.current);
        startListening();
      } else if (p === "brief") void begin();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (error && !session) return <div className="p-10"><ErrorBox message={error} /></div>;
  if (!session) return <Spinner label="Loading session…" className="p-10" />;

  const b = session.brief;
  const drill = b.drill;
  const retry = b.retry;
  const userTurns = session.turns.filter((t) => t.role === "user").length;
  const showFramework = drill && session.difficulty <= 3;
  const overTime = drill && elapsed > drill.speakSeconds;

  return (
    <div className="flex h-screen flex-col bg-bg">
      {/* Top bar */}
      <header className="flex items-center gap-3 border-b border-line px-4 py-3">
        <button className="btn btn-ghost !p-2" onClick={leave} title="Leave">
          <X className="size-4" />
        </button>
        <div className="min-w-0 flex-1">
          <div className="truncate font-medium text-ink">
            {retry ? `Retry #${retry.attempt} · ` : ""}
            {session.title}
          </div>
          <div className="text-xs text-muted">{session.mode === "drill" ? "Drill" : session.mode === "retry" ? "Focused retry" : `Conversation with ${b.counterpart.name}`}</div>
        </div>
        <LevelBadge level={session.difficulty} />
        <button className="btn btn-ghost !p-2" onClick={() => setPrefs({ showCounterpartText: !prefs.showCounterpartText })} title={prefs.showCounterpartText ? "Listen only (harder)" : "Show their words"}>
          {prefs.showCounterpartText ? <Eye className="size-4" /> : <EyeOff className="size-4" />}
        </button>
        <button className="btn btn-ghost !p-2" onClick={() => setPrefs({ muted: !prefs.muted })} title={prefs.muted ? "Unmute voice" : "Mute voice"}>
          {prefs.muted ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
        </button>
        {session.mode === "conversation" && phase !== "brief" && (
          <button className="btn btn-primary" disabled={!userTurns || phase === "finishing" || phase === "processing"} onClick={endSession}>
            End &amp; get feedback
          </button>
        )}
      </header>

      <div className="flex min-h-0 flex-1">
        {/* Brief side panel */}
        {phase !== "brief" && (
          <aside className="hidden w-80 shrink-0 overflow-y-auto border-r border-line p-5 lg:block">
            <BriefDetails session={session} />
          </aside>
        )}

        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex-1 overflow-y-auto px-4 py-6">
            <div className="mx-auto max-w-2xl space-y-4">
              {phase === "brief" && <BriefCard session={session} onStart={begin} config={config} />}

              {phase !== "brief" && retry && (
                <div className="card border-accent/50 bg-accent-soft p-4">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent">
                    <Target className="size-3.5" /> This time
                  </div>
                  <div className="mt-1 text-lg font-medium text-ink">{retry.instruction}</div>
                  <div className="mt-1 text-sm text-ink-2">Success looks like: {retry.successLooksLike}</div>
                  <details className="mt-2 text-sm">
                    <summary className="cursor-pointer text-muted">What you said last time</summary>
                    <p className="mt-1 text-ink-2 italic">“{retry.previousResponse}”</p>
                  </details>
                </div>
              )}

              {phase === "prep" && drill && (
                <div className="card fade-up p-6 text-center">
                  <div className="eyebrow">{drill.audience} asks</div>
                  <p className="mt-3 font-display text-2xl leading-snug text-ink">{drill.prompt}</p>
                  {drill.extraInstruction && <p className="mt-3 text-sm text-accent">{drill.extraInstruction}</p>}
                  {showFramework && <FrameworkSteps id={drill.framework} />}
                  <div className="mt-6 flex flex-col items-center gap-3">
                    {prepLeft !== null ? (
                      <span className="text-4xl font-semibold tabular-nums text-ink">{prepLeft}s</span>
                    ) : prepUsed !== null ? (
                      <span className="text-4xl font-semibold tabular-nums text-ink">{fmtSeconds(prepUsed)}</span>
                    ) : (
                      <span className="text-sm text-muted">Listen…</span>
                    )}
                    <span className="text-xs text-muted">
                      {prepLeft !== null
                        ? "Prep time — think about your first sentence."
                        : prepUsed !== null
                          ? `Take your time. Start when you're ready. Target: ${drill.prepSeconds ? `${drill.prepSeconds}s` : "no prep"} at this level.`
                          : ""}
                    </span>
                    <button
                      className="btn btn-primary"
                      onClick={() => {
                        if (timer.current) clearInterval(timer.current);
                        startListening();
                      }}
                    >
                      I'm ready — start speaking <kbd className="ml-1 rounded bg-white/20 px-1.5 text-[11px]">Space</kbd>
                    </button>
                    <label className="mt-1 flex cursor-pointer items-center gap-2 text-xs text-muted hover:text-ink">
                      <input type="checkbox" className="accent-[var(--accent)]" checked={prefs.timedPrep} onChange={togglePrepMode} />
                      Timed prep (start automatically when time is up)
                    </label>
                  </div>
                </div>
              )}

              {phase !== "brief" && phase !== "prep" && (
                <>
                  {session.turns.map((t) => (
                    <Bubble
                      key={t.idx}
                      turn={t}
                      name={b.counterpart.name}
                      hidden={t.role === "counterpart" && !prefs.showCounterpartText && !revealed.has(t.idx)}
                      onReveal={() => setRevealed(new Set([...revealed, t.idx]))}
                    />
                  ))}
                  {live && (
                    <Bubble
                      turn={{ idx: -1, role: "counterpart", text: live, metrics: null, sttSource: null, createdAt: "" }}
                      name={b.counterpart.name}
                      hidden={!prefs.showCounterpartText}
                      streaming
                    />
                  )}
                  {phase === "them" && !live && streaming.current && (
                    <div className="flex items-center gap-2 text-sm text-muted">
                      <Loader2 className="size-4 animate-spin" /> {b.counterpart.name} is thinking…
                    </div>
                  )}
                </>
              )}
              {error && session && <ErrorBox message={error} />}
              <div ref={bottom} />
            </div>
          </div>

          {/* Dock */}
          {phase !== "brief" && phase !== "prep" && (
            <div className="border-t border-line bg-surface px-4 py-4">
              <div className="mx-auto flex max-w-2xl flex-col items-center gap-3">
                {showFramework && phase === "listening" && (
                  <div className="text-center text-xs text-muted">{FRAMEWORKS[drill!.framework].steps.map((s) => s.split(" — ")[0]).join("  →  ")}</div>
                )}
                {typing ? (
                  <div className="w-full">
                    <textarea
                      className="input min-h-20"
                      placeholder="Type what you would say…"
                      value={typed}
                      onChange={(e) => setTyped(e.target.value)}
                      disabled={phase !== "ready"}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void submitTyped();
                      }}
                    />
                    <div className="mt-2 flex items-center justify-between">
                      {mic.current.isOpen ? (
                        <button className="text-xs text-muted hover:text-ink" onClick={() => setTyping(false)}>
                          Switch back to voice
                        </button>
                      ) : (
                        <span className="text-xs text-muted">Typing mode — speaking is where the real practice happens.</span>
                      )}
                      <button className="btn btn-primary" disabled={phase !== "ready" || !typed.trim()} onClick={submitTyped}>
                        {phase === "processing" ? <Loader2 className="size-4 animate-spin" /> : "Send"} <span className="text-[11px] opacity-70">⌘↵</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flex items-center gap-5">
                      <div className="w-20 text-right text-sm tabular-nums text-muted">
                        {phase === "listening" && (
                          <span className={overTime ? "text-bad" : ""}>
                            {fmtSeconds(elapsed)}
                            {drill ? <span className="text-muted"> / {fmtSeconds(drill.speakSeconds)}</span> : null}
                          </span>
                        )}
                      </div>
                      <MicButton phase={phase} level={level} onStart={startListening} onStop={finishTurn} onInterrupt={interrupt} />
                      <div className="w-20">
                        {phase === "listening" && (
                          <div className="flex h-6 items-end gap-0.5" aria-hidden>
                            {[0.5, 0.8, 1, 0.8, 0.5].map((k, i) => (
                              <span key={i} className="w-1.5 rounded-full bg-accent transition-all duration-75" style={{ height: `${Math.max(12, Math.min(100, level * 140 * k))}%` }} />
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="h-5 text-center text-sm text-muted">{statusText(phase, b.counterpart.name, overTime ?? false)}</div>
                    {phase === "ready" && (
                      <button className="flex items-center gap-1 text-xs text-muted hover:text-ink" onClick={() => setTyping(true)}>
                        <Keyboard className="size-3.5" /> Type instead
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function statusText(phase: Phase, name: string, overTime: boolean) {
  switch (phase) {
    case "listening":
      return overTime ? "Over time — land your point and wrap up." : "Listening… press Space when you're done.";
    case "processing":
      return "Transcribing…";
    case "them":
      return `${name} is speaking — press Space to cut in.`;
    case "ready":
      return "Press Space (or the mic) to answer.";
    case "finishing":
      return "Your coach is reviewing the session — this usually takes 30–90 seconds…";
    default:
      return "";
  }
}

function MicButton({ phase, level, onStart, onStop, onInterrupt }: { phase: Phase; level: number; onStart: () => void; onStop: () => void; onInterrupt: () => void }) {
  const listening = phase === "listening";
  const busy = phase === "processing" || phase === "finishing";
  return (
    <div className="relative">
      {listening && <span className="pulse-ring absolute inset-0 rounded-full bg-accent" style={{ opacity: 0.25 + level }} />}
      <button
        disabled={busy}
        onClick={() => (listening ? onStop() : phase === "them" ? onInterrupt() : onStart())}
        className={`relative flex size-16 items-center justify-center rounded-full shadow-lg transition-transform active:scale-95 disabled:opacity-60 ${
          listening ? "bg-bad text-white" : "bg-accent text-accent-fg"
        }`}
        style={listening ? { transform: `scale(${1 + level * 0.12})` } : undefined}
        aria-label={listening ? "Stop" : "Speak"}
      >
        {busy ? <Loader2 className="size-6 animate-spin" /> : listening ? <Square className="size-5 fill-current" /> : <MicIcon className="size-6" />}
      </button>
    </div>
  );
}

function Bubble({ turn, name, hidden, onReveal, streaming }: { turn: Turn; name: string; hidden?: boolean; onReveal?: () => void; streaming?: boolean }) {
  const mine = turn.role === "user";
  return (
    <div className={`fade-up flex ${mine ? "justify-end" : "justify-start"}`}>
      <div className={`max-w-[85%] rounded-2xl px-4 py-3 text-[15px] leading-relaxed ${mine ? "rounded-br-md bg-accent-soft" : "rounded-bl-md bg-surface-2"}`}>
        <div className="mb-0.5 text-[11px] font-medium text-muted">{mine ? "You" : name}</div>
        {hidden ? (
          <button className="flex items-center gap-2 text-sm text-muted hover:text-ink" onClick={onReveal} disabled={!onReveal}>
            <Volume2 className="size-4" /> {streaming ? "Speaking…" : "Listen-only mode — tap to reveal"}
          </button>
        ) : (
          <span className="text-ink">
            {turn.text}
            {streaming && <span className="ml-0.5 inline-block h-4 w-1.5 animate-pulse bg-muted align-middle" />}
          </span>
        )}
      </div>
    </div>
  );
}

function FrameworkSteps({ id }: { id: keyof typeof FRAMEWORKS }) {
  const f = FRAMEWORKS[id];
  return (
    <div className="mx-auto mt-5 max-w-md rounded-xl bg-surface-2 p-3 text-left">
      <div className="eyebrow mb-1.5">Structure: {f.name}</div>
      <ol className="space-y-1 text-sm text-ink-2">
        {f.steps.map((s, i) => (
          <li key={s} className="flex gap-2">
            <span className="text-accent font-semibold">{i + 1}</span> {s}
          </li>
        ))}
      </ol>
    </div>
  );
}

function BriefDetails({ session }: { session: Session }) {
  const b = session.brief;
  return (
    <div className="space-y-4 text-sm">
      {!b.drill && (
        <>
          <div>
            <div className="eyebrow">Situation</div>
            <p className="mt-1 text-ink-2">{b.setting}</p>
          </div>
          <div>
            <div className="eyebrow">You are</div>
            <p className="mt-1 text-ink-2">{b.userRole}</p>
          </div>
          <div>
            <div className="eyebrow">Talking to</div>
            <p className="mt-1 text-ink">
              {b.counterpart.name} <span className="text-muted">· {b.counterpart.role}</span>
            </p>
            <p className="mt-0.5 text-ink-2">{b.counterpart.personality}</p>
          </div>
        </>
      )}
      {b.drill && (
        <div>
          <div className="eyebrow">Prompt</div>
          <p className="mt-1 text-ink">{b.drill.prompt}</p>
          <p className="mt-1 text-muted">Audience: {b.drill.audience}</p>
        </div>
      )}
      <div>
        <div className="eyebrow">Your goal</div>
        <p className="mt-1 text-ink-2">{b.objective}</p>
      </div>
      {b.retry && (
        <div>
          <div className="eyebrow">Working on</div>
          <p className="mt-1 text-ink-2">{tagById[b.retry.focusTag]?.label}</p>
          <p className="mt-1 text-muted">{tagById[b.retry.focusTag]?.tip}</p>
        </div>
      )}
    </div>
  );
}

function BriefCard({ session, onStart, config }: { session: Session; onStart: () => void; config: AppConfig }) {
  const b = session.brief;
  const [starting, setStarting] = useState(false);
  return (
    <div className="card fade-up p-6">
      <div className="flex items-center gap-2">
        <span className="eyebrow">{session.mode === "drill" ? "Drill" : session.mode === "retry" ? `Retry #${b.retry?.attempt}` : "Conversation"}</span>
        <LevelBadge level={session.difficulty} />
      </div>
      <h1 className="mt-2 font-display text-2xl text-ink">{session.title}</h1>
      <div className="mt-5">
        {b.retry ? (
          <div className="space-y-3 text-sm">
            <p className="text-ink-2">
              You'll hear {b.counterpart.name}'s line again. Answer it one more time — this time focusing on just one thing:
            </p>
            <div className="rounded-xl bg-accent-soft p-4 text-base font-medium text-ink">{b.retry.instruction}</div>
          </div>
        ) : b.drill ? (
          <div className="space-y-2 text-sm text-ink-2">
            <p>You'll hear a question from <strong className="text-ink">{b.drill.audience}</strong>.</p>
            <p>
              {!getPrefs().timedPrep
                ? `Self-paced: prepare as long as you need (target at this level: ${b.drill.prepSeconds ? `${b.drill.prepSeconds}s` : "none"}), press Space to start`
                : b.drill.prepSeconds
                  ? `You get ${b.drill.prepSeconds}s to think`
                  : "No prep time — answer straight away"}
              , then speak for about {b.drill.speakSeconds}s.
              {b.drill.followUps ? ` Expect ${b.drill.followUps} follow-up question${b.drill.followUps > 1 ? "s" : ""}.` : ""}
            </p>
          </div>
        ) : (
          <BriefDetails session={session} />
        )}
      </div>
      <div className="mt-6 rounded-xl bg-surface-2 p-4 text-sm text-ink-2">
        <div className="font-medium text-ink">How this works</div>
        <ul className="mt-1.5 list-disc space-y-1 pl-5">
          <li>Speak as you would for real. Mistakes are the point — don't restart, keep going.</li>
          <li>
            Press <kbd className="rounded border border-line px-1.5 text-xs">Space</kbd> to finish each answer. The mic opens automatically when they stop talking.
          </li>
          {config.stt === "browser" && <li className="text-warn">Using browser speech recognition. Add a Deepgram key for accurate filler and pause detection.</li>}
        </ul>
      </div>
      <button
        className="btn btn-primary mt-6 w-full !py-3 text-base"
        disabled={starting}
        onClick={() => {
          setStarting(true);
          onStart();
        }}
      >
        {starting ? <Loader2 className="size-5 animate-spin" /> : <MicIcon className="size-5" />} {b.retry ? "Try again" : "Start speaking"}
      </button>
    </div>
  );
}
