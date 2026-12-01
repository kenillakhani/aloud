import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";

// Only one recording plays at a time.
let current: HTMLAudioElement | null = null;

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/**
 * Plays back one of the learner's recorded answers. MediaRecorder WebM files
 * have no duration in their header (the browser reports Infinity), so on load
 * we seek far past the end once to make the browser work the real length out.
 */
export function AudioClip({
  src,
  label = "Play your answer",
  fallbackSeconds,
  onEnded,
  className = "",
}: {
  src: string;
  label?: string;
  /** Shown until the real length is known. */
  fallbackSeconds?: number | null;
  onEnded?: () => void;
  className?: string;
}) {
  const ref = useRef<HTMLAudioElement>(null);
  const fixing = useRef(false);
  const endedRef = useRef(onEnded);
  endedRef.current = onEnded;
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const a = ref.current;
    if (!a) return;
    const known = () => Number.isFinite(a.duration) && a.duration > 0;
    const onMeta = () => {
      if (known()) setDuration(a.duration);
      else {
        fixing.current = true;
        a.currentTime = 1e7;
      }
    };
    const onDuration = () => {
      if (!known()) return;
      setDuration(a.duration);
      if (fixing.current) {
        fixing.current = false;
        a.currentTime = 0;
      }
    };
    const onTime = () => !fixing.current && setTime(a.currentTime);
    const onPlay = () => {
      if (current && current !== a) current.pause();
      current = a;
      setPlaying(true);
    };
    const onPause = () => setPlaying(false);
    const onEnd = () => {
      setPlaying(false);
      setTime(0);
      endedRef.current?.();
    };
    const onError = () => setFailed(true);
    a.addEventListener("loadedmetadata", onMeta);
    a.addEventListener("durationchange", onDuration);
    a.addEventListener("timeupdate", onTime);
    a.addEventListener("play", onPlay);
    a.addEventListener("pause", onPause);
    a.addEventListener("ended", onEnd);
    a.addEventListener("error", onError);
    return () => {
      a.pause();
      if (current === a) current = null;
      a.removeEventListener("loadedmetadata", onMeta);
      a.removeEventListener("durationchange", onDuration);
      a.removeEventListener("timeupdate", onTime);
      a.removeEventListener("play", onPlay);
      a.removeEventListener("pause", onPause);
      a.removeEventListener("ended", onEnd);
      a.removeEventListener("error", onError);
    };
  }, [src]);

  const toggle = () => {
    const a = ref.current;
    if (!a) return;
    if (a.paused) void a.play().catch(() => setFailed(true));
    else a.pause();
  };

  if (failed) return <span className={`text-[12px] text-muted ${className}`}>The recording for this answer wasn't saved.</span>;

  const total = duration ?? fallbackSeconds ?? null;
  return (
    <div className={`flex min-w-0 items-center gap-3 rounded-[30px] bg-white py-1 pl-1 pr-4 ${className}`}>
      <audio ref={ref} src={src} preload="metadata" />
      <button
        type="button"
        onClick={toggle}
        aria-label={playing ? "Pause" : label}
        className="flex size-8 shrink-0 items-center justify-center rounded-full bg-ink text-white transition-transform duration-200 active:scale-95"
      >
        {playing ? <Pause className="size-3.5" fill="currentColor" /> : <Play className="ml-0.5 size-3.5" fill="currentColor" />}
      </button>
      <input
        type="range"
        aria-label="Seek"
        className="h-1 min-w-0 flex-1 cursor-pointer accent-black"
        min={0}
        max={duration ?? 1}
        step={0.05}
        value={duration ? Math.min(time, duration) : 0}
        disabled={!duration}
        onChange={(e) => {
          const a = ref.current;
          if (a && duration) a.currentTime = Number(e.target.value);
        }}
      />
      <span className="shrink-0 text-[12px] tabular-nums text-muted">
        {playing || time > 0 ? fmt(time) : total ? fmt(total) : "–:––"}
      </span>
    </div>
  );
}
