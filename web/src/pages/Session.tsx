import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { Check, Eye, EyeOff, Loader2, Mic as MicIcon, Square, Volume2, VolumeX, X } from "lucide-react";
import { api } from "../lib/api";
import { BrowserTranscriber, browserSttSupported, Mic } from "../lib/audio";
import { SentenceBuffer, Speaker } from "../lib/voice";
import { getPrefs, usePrefs } from "../lib/prefs";
import { CoachPause } from "../components/LiveCoach";
import type { LiveCoaching } from "../../../shared/conversation";
import { useLoad } from "../lib/hooks";
import { fmtSeconds } from "../lib/format";
import { ErrorBox, LevelBadge, Spinner, Switch } from "../components/ui";
import { FRAMEWORKS, tagById } from "../../../shared/skills";
import { VOICEPRINT } from "../components/markGeometry";
import type { AppConfig, Session, Turn } from "../../../shared/types";

type Phase = "loading" | "brief" | "prep" | "them" | "ready" | "listening" | "processing" | "coaching" | "finishing";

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
  // Practice mode: the answer being coached, and a short "good move" note when no pause was needed.
  const [coach, setCoach] = useState<{ turn: Turn; coaching: LiveCoaching | null } | null>(null);
  const [goodMove, setGoodMove] = useState<string | null>(null);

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
      const [{ blob, vad, frames }, browserText] = await Promise.all([mic.current.stop(), stt.current?.stop() ?? Promise.resolve("")]);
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
      // Deepgram needs the audio to transcribe; otherwise send it only to keep the recording.
      const keep = getPrefs().keepRecordings;
      const turn = await api.submitTurn(id, {
        audio: config.stt === "deepgram" || keep ? blob : undefined,
        keep,
        text: browserText,
        vad,
        frames,
        prepSeconds: prepSecondsRef.current,
      });
      prepSecondsRef.current = undefined;
      appendTurn(turn);
      await afterAnswer(turn);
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
      await afterAnswer(turn);
    } catch (e) {
      setError((e as Error).message);
      setPhase("ready");
    }
  };

  /**
   * Practice mode (live coach): check the answer before the other person
   * replies. Pause only when there's something worth fixing.
   */
  const afterAnswer = async (turn: Turn) => {
    const s = sessionRef.current!;
    if (!s.brief.liveCoach || s.mode !== "conversation") return afterUserTurn();
    setPhase("coaching");
    setGoodMove(null);
    setCoach({ turn, coaching: null });
    try {
      const c = await api.coachTurn(id, turn.idx);
      if (phaseRef.current !== "coaching") return; // they skipped while it was loading
      if (!c.stop) {
        setCoach(null);
        setGoodMove(c.good || "Good answer. Keep going.");
        return afterUserTurn();
      }
      setCoach({ turn, coaching: c });
    } catch {
      // The coach is a bonus: if it fails, the conversation simply continues.
      setCoach(null);
      return afterUserTurn();
    }
  };
  const resumeAfterCoaching = () => {
    setCoach(null);
    void afterUserTurn();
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
      <header className="flex h-[60px] items-center gap-3 bg-bg px-[15px] md:h-[76px] md:px-[30px]" style={{ boxShadow: "0 2px 8px -2px rgb(0 0 0 / 0.08)" }}>
        <button className="icon-btn" onClick={leave} title="Leave" aria-label="Leave">
          <X className="size-4" />
        </button>
        <div className="min-w-0 flex-1">
          <div className="truncate font-display text-[16px] font-semibold tracking-[-0.4px] text-ink md:text-[20px]">
            {retry ? `Retry #${retry.attempt} · ` : ""}
            {session.title}
          </div>
          <div className="text-[12px] text-muted">{session.mode === "drill" ? "Drill" : session.mode === "retry" ? "Focused retry" : `Conversation with ${b.counterpart.name}`}</div>
        </div>
        <LevelBadge level={session.difficulty} />
        <button className="icon-btn" onClick={() => setPrefs({ showCounterpartText: !prefs.showCounterpartText })} title={prefs.showCounterpartText ? "Listen only (harder)" : "Show their words"}>
          {prefs.showCounterpartText ? <Eye className="size-4" /> : <EyeOff className="size-4" />}
        </button>
        <button className="icon-btn" onClick={() => setPrefs({ muted: !prefs.muted })} title={prefs.muted ? "Unmute voice" : "Mute voice"}>
          {prefs.muted ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
        </button>
        {session.mode === "conversation" && phase !== "brief" && (
          <button className="btn btn-sm" disabled={!userTurns || phase === "finishing" || phase === "processing"} onClick={endSession}>
            End &amp; get feedback
          </button>
        )}
      </header>

      <div className="flex min-h-0 flex-1">
        {/* Brief side panel */}
        {phase !== "brief" && (
          <aside className="hidden w-[340px] shrink-0 overflow-y-auto p-[30px] pr-0 lg:block">
            <BriefDetails session={session} />
          </aside>
        )}

        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex-1 overflow-y-auto px-[15px] py-8 md:px-[30px]">
            <div className="mx-auto max-w-[760px] space-y-4">
              {phase === "brief" && <BriefCard session={session} onStart={begin} config={config} onSession={updateSession} />}

              {phase !== "brief" && b.rematch && b.rematch.gamePlan.length > 0 && (
                <details className="sheet px-5 py-4 lg:hidden">
                  <summary className="cursor-pointer font-semibold text-ink">Your game plan ({b.rematch.gamePlan.length} beats)</summary>
                  <div className="mt-3">
                    <GamePlanList rematch={b.rematch} bare />
                  </div>
                </details>
              )}

              {phase !== "brief" && retry && (
                <div className="band rounded-[20px] p-6">
                  <div className="flex items-center gap-2 text-[12px] font-semibold uppercase text-white/60">
                    <span className="size-1.5 rounded-full bg-signal" aria-hidden /> This time
                  </div>
                  <div className="t-h6 mt-2 font-display font-semibold">{retry.instruction}</div>
                  <div className="mt-2 text-white/70">Success looks like: {retry.successLooksLike}</div>
                  <details className="mt-3">
                    <summary className="cursor-pointer text-[12px] text-white/60 hover:text-white">What you said last time</summary>
                    <p className="mt-2 italic text-white/80">“{retry.previousResponse}”</p>
                  </details>
                </div>
              )}

              {phase === "prep" && drill && (
                <div className="sheet fade-up px-6 py-10 text-center md:px-12">
                  <div className="eyebrow">{drill.audience} asks</div>
                  <p className="t-h4 mx-auto mt-4 max-w-[600px] font-display font-semibold text-ink">{drill.prompt}</p>
                  {drill.extraInstruction && <p className="mx-auto mt-4 max-w-[560px] rounded-[15px] bg-bg px-4 py-3 text-ink">{drill.extraInstruction}</p>}
                  {showFramework && <FrameworkSteps id={drill.framework} />}
                  <div className="mt-8 flex flex-col items-center gap-4">
                    {prepLeft !== null ? (
                      <span className="font-display text-[72px] font-semibold leading-none tracking-[-0.4px] tabular-nums text-ink">{prepLeft}s</span>
                    ) : prepUsed !== null ? (
                      <span className="font-display text-[72px] font-semibold leading-none tracking-[-0.4px] tabular-nums text-ink">{fmtSeconds(prepUsed)}</span>
                    ) : (
                      <span className="text-muted">Listen…</span>
                    )}
                    <span className="text-muted">
                      {prepLeft !== null
                        ? "Prep time — think about your first sentence."
                        : prepUsed !== null
                          ? `Take your time. Start when you're ready. Target: ${drill.prepSeconds ? `${drill.prepSeconds}s` : "no prep"} at this level.`
                          : ""}
                    </span>
                    <button
                      className="btn mt-2"
                      onClick={() => {
                        if (timer.current) clearInterval(timer.current);
                        startListening();
                      }}
                    >
                      I'm ready — start speaking <kbd className="ml-1 rounded-[5px] border border-current/30 px-1.5 text-[12px] opacity-70">Space</kbd>
                    </button>
                    <div className="mt-2 flex items-center gap-3 text-[12px] text-muted">
                      <Switch value={prefs.timedPrep} onChange={togglePrepMode} label="Timed prep" />
                      Timed prep (start automatically when time is up)
                    </div>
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
                      turn={{ idx: -1, role: "counterpart", text: live, metrics: null, sttSource: null, audio: false, createdAt: "" }}
                      name={b.counterpart.name}
                      hidden={!prefs.showCounterpartText}
                      streaming
                    />
                  )}
                  {phase === "them" && !live && streaming.current && (
                    <div className="flex items-center gap-2 text-muted">
                      <Loader2 className="size-4 animate-spin" /> {b.counterpart.name} is thinking…
                    </div>
                  )}
                </>
              )}
              {error && session && <ErrorBox message={error} />}
              {goodMove && phase !== "coaching" && (
                <div className="flex items-center gap-2 rounded-[15px] bg-good-soft px-4 py-3 text-good-ink" aria-live="polite">
                  <Check className="size-4 shrink-0" /> <span className="font-semibold">Coach:</span> {goodMove}
                </div>
              )}
              {phase === "coaching" && coach && (
                <CoachPause
                  key={coach.turn.idx}
                  sessionId={id}
                  turn={coach.turn}
                  coaching={coach.coaching}
                  name={b.counterpart.name}
                  locale={localeRef.current}
                  config={config}
                  onRetake={appendTurn}
                  onContinue={resumeAfterCoaching}
                />
              )}
              <div ref={bottom} />
            </div>
          </div>

          {/* Dock */}
          {phase !== "brief" && phase !== "prep" && phase !== "coaching" && (
            <div className="rounded-t-[30px] bg-surface px-[15px] pb-5 pt-5" style={{ boxShadow: "0 -3px 14px rgb(0 0 0 / 0.1)" }}>
              <div className="mx-auto flex max-w-[760px] flex-col items-center gap-3">
                {showFramework && phase === "listening" && (
                  <div className="text-center text-[12px] text-muted">{FRAMEWORKS[drill!.framework].steps.map((s) => s.split(" — ")[0]).join("  →  ")}</div>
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
                        <button className="dot-link" onClick={() => setTyping(false)}>
                          <span>Switch back to voice</span>
                        </button>
                      ) : (
                        <span className="text-[12px] text-muted">Typing mode — speaking is where the real practice happens.</span>
                      )}
                      <button className="btn btn-sm" disabled={phase !== "ready" || !typed.trim()} onClick={submitTyped}>
                        {phase === "processing" ? <Loader2 className="size-4 animate-spin" /> : "Send"} <span className="text-[12px] opacity-60">⌘↵</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flex items-center gap-5">
                      <div className="w-24 text-right tabular-nums text-muted">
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
                          <div className="flex h-7 items-center gap-[3px]" aria-hidden>
                            {VOICEPRINT.map((k, i) => (
                              <span key={i} className="w-1 rounded-full bg-ink transition-all duration-75" style={{ height: `${Math.max(14, Math.min(100, (0.25 + level * 1.3) * k * 100))}%` }} />
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="min-h-5 text-center text-muted" aria-live="polite">
                      {statusText(phase, b.counterpart.name, overTime ?? false)}
                    </div>
                    {phase === "ready" && (
                      <button className="dot-link" onClick={() => setTyping(true)}>
                        <span>Type instead</span>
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
      {listening && <span className="pulse-ring absolute inset-0 rounded-full bg-bad" style={{ opacity: 0.25 + level }} />}
      <button
        disabled={busy}
        onClick={() => (listening ? onStop() : phase === "them" ? onInterrupt() : onStart())}
        className={`relative flex size-[72px] items-center justify-center rounded-full transition-colors duration-300 disabled:opacity-60 ${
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
      <div className={`max-w-[85%] rounded-[20px] px-5 py-3.5 text-[15px] leading-[1.55] ${mine ? "rounded-br-[6px] bg-ink text-white" : "rounded-bl-[6px] bg-white text-ink"}`}>
        <div className={`mb-1 text-[12px] font-semibold ${mine ? "text-white/60" : "text-ink"}`}>{mine ? "You" : name}</div>
        {hidden ? (
          <button className="flex items-center gap-2 text-muted hover:text-ink" onClick={onReveal} disabled={!onReveal}>
            <Volume2 className="size-4" /> {streaming ? "Speaking…" : "Listen-only mode — tap to reveal"}
          </button>
        ) : (
          <span>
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
    <div className="mx-auto mt-6 max-w-md rounded-[15px] bg-bg p-5 text-left">
      <div className="eyebrow mb-2">Structure: {f.name}</div>
      <ol className="space-y-1.5 text-ink-2">
        {f.steps.map((s, i) => (
          <li key={s} className="flex items-center gap-2.5">
            <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-ink text-[10px] font-semibold text-white">{i + 1}</span> {s}
          </li>
        ))}
      </ol>
    </div>
  );
}

/** The rematch game plan: the beats to hit, in order. */
function GamePlanList({ rematch, bare }: { rematch: NonNullable<Session["brief"]["rematch"]>; bare?: boolean }) {
  return (
    <div>
      {!bare && <div className="eyebrow">Your game plan</div>}
      <ol className={`${bare ? "" : "mt-2"} space-y-2.5`}>
        {rematch.gamePlan.map((g, i) => (
          <li key={i} className="flex gap-3">
            <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-ink font-display text-[12px] font-semibold text-white">{i + 1}</span>
            <div className="min-w-0">
              <div className="font-medium text-ink">{g.beat}</div>
              <div className="text-[12px] text-muted">“{g.line}”</div>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Your one plan target, kept in view while you talk: every session counts toward it. */
function TargetReminder({ session }: { session: Session }) {
  const { data } = useLoad(() => api.plan());
  if (session.mode === "retry" || session.brief.plan?.role === "benchmark" || session.brief.plan?.role === "retest") return null;
  const target = session.brief.plan?.target ?? (data?.plan?.status === "active" ? data.plan.targets.find((t) => t.status === "active") : undefined);
  if (!target) return null;
  return (
    <div className="rounded-[15px] bg-bg px-4 py-3">
      <div className="flex items-center gap-2 text-[12px] font-semibold text-ink">
        <span className="size-1.5 rounded-full bg-signal" aria-hidden /> While you talk
      </div>
      <p className="mt-1 text-ink">{target.goal}</p>
    </div>
  );
}

function BriefDetails({ session }: { session: Session }) {
  const b = session.brief;
  return (
    <div className="space-y-6">
      {session.mode === "conversation" && b.liveCoach && (
        <p className="flex items-center gap-2 text-[12px] font-semibold text-ink">
          <span className="size-1.5 rounded-full bg-signal" aria-hidden /> Live coach on: it pauses after answers that need fixing
        </p>
      )}
      <TargetReminder session={session} />
      {!b.drill && (
        <>
          <div>
            <div className="eyebrow">Situation</div>
            <p className="mt-1.5 text-ink-2">{b.setting}</p>
          </div>
          <div>
            <div className="eyebrow">You are</div>
            <p className="mt-1.5 text-ink-2">{b.userRole}</p>
          </div>
          <div>
            <div className="eyebrow">Talking to</div>
            <p className="mt-1.5 font-display text-[16px] font-semibold tracking-[-0.4px] text-ink">
              {b.counterpart.name} <span className="font-sans text-[14px] font-normal text-muted">· {b.counterpart.role}</span>
            </p>
            <p className="mt-0.5 text-ink-2">{b.counterpart.personality}</p>
          </div>
        </>
      )}
      {b.drill && (
        <div>
          <div className="eyebrow">Prompt</div>
          <p className="mt-1.5 font-display text-[16px] font-semibold tracking-[-0.4px] text-ink">{b.drill.prompt}</p>
          <p className="mt-1 text-muted">Audience: {b.drill.audience}</p>
        </div>
      )}
      {b.rematch && b.rematch.gamePlan.length > 0 && <GamePlanList rematch={b.rematch} />}
      <div>
        <div className="eyebrow">Your goal</div>
        <p className="mt-1.5 text-ink-2">{b.objective}</p>
      </div>
      {b.retry && (
        <div>
          <div className="eyebrow">Working on</div>
          <p className="mt-1.5 text-ink-2">{tagById[b.retry.focusTag]?.label}</p>
          <p className="mt-1 text-muted">{tagById[b.retry.focusTag]?.tip}</p>
        </div>
      )}
    </div>
  );
}

function BriefCard({ session, onStart, config, onSession }: { session: Session; onStart: () => void; config: AppConfig; onSession: (s: Session) => void }) {
  const b = session.brief;
  const [savingCoach, setSavingCoach] = useState(false);
  const [coachError, setCoachError] = useState<string | null>(null);
  const toggleCoach = async (on: boolean) => {
    setSavingCoach(true);
    setCoachError(null);
    try {
      onSession({ ...(await api.setLiveCoach(session.id, on)), turns: session.turns });
    } catch (e) {
      const msg = (e as Error).message;
      setCoachError(/404|not found/i.test(msg) ? "The server is running an older version. Restart it (stop it, then npm start) and try again." : `Couldn't change this: ${msg}`);
    } finally {
      setSavingCoach(false);
    }
  };
  const [starting, setStarting] = useState(false);
  return (
    <div className="sheet fade-up p-6 md:p-10">
      <div className="flex items-center gap-2">
        <span className="eyebrow">
          {session.mode === "drill" ? "Drill" : session.mode === "retry" ? `Retry #${b.retry?.attempt}` : "Conversation"}
          {b.rematch && ` · rematch #${b.rematch.attempt}${b.rematch.previousScore !== null ? ` · last time ${b.rematch.previousScore.toFixed(1)}` : ""}`}
        </span>
        <LevelBadge level={session.difficulty} />
      </div>
      <h1 className="t-h4 mt-3 text-ink">{session.title}</h1>
      <div className="mt-6">
        {b.retry ? (
          <div className="space-y-3">
            <p className="text-ink-2">
              You'll hear {b.counterpart.name}'s line again. Answer it one more time — this time focusing on just one thing:
            </p>
            <div className="band t-h6 rounded-[15px] p-5 font-display font-semibold">{b.retry.instruction}</div>
          </div>
        ) : b.drill ? (
          <div className="space-y-2 text-[16px] text-ink-2">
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
            <div className="pt-3">
              <TargetReminder session={session} />
            </div>
          </div>
        ) : (
          <BriefDetails session={session} />
        )}
      </div>
      {session.mode === "conversation" && (
        <div className="mt-8 flex items-start justify-between gap-6 rounded-[15px] border border-line p-5">
          <div>
            <div className="font-display text-[16px] font-semibold tracking-[-0.4px] text-ink">Coach me live</div>
            <p className="mt-1 max-w-[56ch] text-ink-2">
              {b.liveCoach
                ? "Practice mode. After an answer that needs fixing, the conversation pauses: you see the correct English and what wins at that moment, say it, then continue."
                : "Off: a real attempt with no pauses. Your coach reviews everything at the end, and the score is a clean test."}
            </p>
            {coachError && <p className="mt-2 text-bad" role="alert">{coachError}</p>}
          </div>
          <Switch value={!!b.liveCoach} onChange={(v) => { if (!savingCoach) void toggleCoach(v); }} label="Coach me live" />
        </div>
      )}
      <div className="mt-8 rounded-[15px] bg-bg p-5 text-ink-2">
        <div className="font-display text-[16px] font-semibold tracking-[-0.4px] text-ink">How this works</div>
        <ul className="mt-2 list-disc space-y-1.5 pl-5 marker:text-signal">
          <li>Speak as you would for real. Mistakes are the point — don't restart, keep going.</li>
          <li>
            Press <kbd className="rounded-[5px] border border-black/20 bg-white px-1.5 text-[12px]">Space</kbd> to finish each answer. The mic opens automatically when they stop talking.
          </li>
          {config.stt === "browser" && <li className="text-rust">Using browser speech recognition. Add a Deepgram key for accurate filler and pause detection.</li>}
        </ul>
      </div>
      <button
        className="btn mt-8 w-full !min-h-[52px]"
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
