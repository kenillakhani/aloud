import { useEffect, useRef, useState } from "react";
import { BrowserTranscriber, browserSttSupported, Mic } from "./audio";
import type { ClientVoiceActivity } from "../../../shared/metrics";
import type { VoiceFrames } from "../../../shared/voice";

export interface Recording {
  blob: Blob;
  vad: ClientVoiceActivity;
  frames: VoiceFrames;
  browserText: string;
}

/**
 * A small push-to-talk recorder for short practice reps: Space (or the button)
 * starts, Space again stops. Returns the audio, voice frames and the browser's
 * transcript (used when Deepgram isn't configured).
 */
export function useRecorder(opts: {
  locale: string;
  onDone: (r: Recording) => void;
  enabled: boolean;
  maxSeconds?: number;
  /** Called on every ~40 ms frame while recording (for live pitch drawing). */
  onFrame?: (db: number, f0: number) => void;
}) {
  const mic = useRef(new Mic());
  const stt = useRef<BrowserTranscriber | null>(null);
  const [state, setState] = useState<"idle" | "recording" | "stopping">("idle");
  const [level, setLevel] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<number | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  const optsRef = useRef(opts);
  optsRef.current = opts;

  useEffect(() => {
    const m = mic.current;
    m.onLevel = setLevel;
    m.onFrame = (db, f0) => optsRef.current.onFrame?.(db, f0);
    return () => {
      if (timer.current) clearInterval(timer.current);
      stt.current?.abort();
      m.close();
    };
  }, []);

  const start = async () => {
    if (stateRef.current !== "idle") return;
    setError(null);
    try {
      await mic.current.open();
    } catch {
      setError("Microphone blocked. Allow mic access in the browser and try again.");
      return;
    }
    mic.current.start();
    if (browserSttSupported()) {
      stt.current = new BrowserTranscriber();
      stt.current.start(optsRef.current.locale);
    } else stt.current = null;
    setElapsed(0);
    setState("recording");
    timer.current = window.setInterval(() => {
      const s = mic.current.elapsedMs() / 1000;
      setElapsed(s);
      if (s >= (optsRef.current.maxSeconds ?? 90)) void stop();
    }, 200);
  };

  const stop = async () => {
    if (stateRef.current !== "recording") return;
    setState("stopping");
    if (timer.current) clearInterval(timer.current);
    const [{ blob, vad, frames }, browserText] = await Promise.all([mic.current.stop(), stt.current?.stop() ?? Promise.resolve("")]);
    setState("idle");
    if (vad.speechStartMs === null && !browserText.trim()) {
      setError("I didn't hear anything. Check your microphone, then try again.");
      return;
    }
    optsRef.current.onDone({ blob, vad, frames, browserText });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.repeat || !optsRef.current.enabled) return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "BUTTON") return;
      e.preventDefault();
      if (stateRef.current === "idle") void start();
      else if (stateRef.current === "recording") void stop();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { state, level, elapsed, error, start, stop, toggle: () => (stateRef.current === "idle" ? start() : stop()) };
}
