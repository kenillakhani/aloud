import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { ArrowRight, Check, Loader2, RotateCcw, Volume2, X } from "lucide-react";
import { api } from "../lib/api";
import { analyseClip } from "../lib/audio";
import { useLoad } from "../lib/hooks";
import { useRecorder, type Recording } from "../lib/recorder";
import { RecordControl, Shell } from "./Train";
import { prosody, type Prosody } from "../../../shared/voice";
import type { AppConfig } from "../../../shared/types";

// The three things that make a voice sound flat or choppy, measured from the
// learner's own recordings: statements that don't fall at the end, a narrow
// pitch range, and short stop-start phrases. One drill for each.

type DrillId = "land" | "lift" | "breath";

interface Drill {
  id: DrillId;
  name: string;
  goal: string;
  how: string;
  lines: string[];
  check: (p: Prosody, line: string) => { passed: boolean; value: string; note: string };
}

const chunks = (line: string) => line.split("|").length;

const DRILLS: Drill[] = [
  {
    id: "land",
    name: "Land the ending",
    goal: "Let your voice fall at the end of a statement.",
    how: "A falling ending sounds sure and finished. A flat or rising one sounds like a question, or like you're not done. Say the last word lower, and keep it strong.",
    lines: [
      "The base matters most to me.",
      "Fifty is a fair number.",
      "I can sign this week.",
      "Forty-five doesn't work for me.",
      "The agent is working again.",
      "We fixed the root cause.",
      "That's below the market average.",
      "I'll send you the report today.",
    ],
    check: (p) => {
      const e = p.finalEndingSt;
      if (e === null) return { passed: false, value: "–", note: "I couldn't hear the ending clearly. Say it a little louder." };
      const passed = e <= -2;
      return {
        passed,
        value: `${e > 0 ? "+" : ""}${e} semitones`,
        note: passed ? "That ending landed. It sounds certain." : e > 0.5 ? "Your voice went up at the end, like a question. Bring the last word down." : "Still flat at the end. Drop your voice on the last word, like closing a door.",
      };
    },
  },
  {
    id: "lift",
    name: "Lift the key word",
    goal: "Raise your voice on the one word that matters.",
    how: "Natural speakers move their pitch a lot inside a sentence; that's what makes them easy to follow. Push the starred word up, then come back down.",
    lines: [
      "I'm asking for *fifty*.",
      "The *base* matters more than the bonus.",
      "A bonus comes *once*. A salary comes every year.",
      "The demo broke because of *one* file.",
      "We need a decision *today*.",
      "That's *ten percent* below the market.",
      "I *can* sign this week, if the base is right.",
      "The problem wasn't the agent. It was the *keys*.",
    ],
    check: (p) => {
      const r = p.rangeSt;
      if (r === null) return { passed: false, value: "–", note: "I couldn't hear enough. Try the line again, a bit louder." };
      const passed = r >= 5;
      return {
        passed,
        value: `${r} semitones of movement`,
        note: passed ? "There's real melody in that. The key word stands out." : `Still narrow (${r}). Go higher on the starred word than feels natural: it won't sound too much.`,
      };
    },
  },
  {
    id: "breath",
    name: "One breath per idea",
    goal: "Say each idea in one flowing line. Pause only at the ‖ marks.",
    how: "Stopping every second or two makes speech sound choppy and unsure. Decide the whole idea first, then say it in one breath, and pause between ideas.",
    lines: [
      "The market average for this role is fifty-five | so fifty is already a fair number.",
      "If you can move the base to forty-eight | I can sign the offer this week.",
      "Last month our demo broke in front of a client | because the dev and test keys were in one file.",
      "First we fixed the file | then we added a check | so it can't happen again.",
      "A bonus helps this year | but the base is what I earn every year.",
      "The agent only pays an invoice | when the vendor, the order and the amount all match.",
    ],
    check: (p, line) => {
      const expected = chunks(line);
      if (!p.phrases.length || p.phraseSeconds === null) return { passed: false, value: "–", note: "I couldn't hear you. Check the mic and try again." };
      const extra = Math.max(0, p.phrases.length - expected);
      const passed = extra <= 1 && p.phraseSeconds >= 1.8;
      return {
        passed,
        value: `${p.phrases.length} phrase${p.phrases.length === 1 ? "" : "s"} for ${expected} idea${expected === 1 ? "" : "s"}`,
        note: passed
          ? "Smooth. Each idea came out in one piece."
          : `You stopped ${extra} extra time${extra === 1 ? "" : "s"} inside an idea. Read the whole part to the ‖ in one breath.`,
      };
    },
  },
];

const HISTORY_KEY = "aloud.voicegym";
type History = Record<DrillId, boolean[]>;
function loadHistory(): History {
  try {
    return { land: [], lift: [], breath: [], ...JSON.parse(localStorage.getItem(HISTORY_KEY) ?? "{}") };
  } catch {
    return { land: [], lift: [], breath: [] };
  }
}
function saveHistory(h: History) {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(h));
  } catch {
    /* storage unavailable */
  }
}

export default function VoiceGym({ config }: { config: AppConfig }) {
  const navigate = useNavigate();
  const { data: profile } = useLoad(() => api.profile());
  const [drillId, setDrillId] = useState<DrillId>("land");
  const [lineIdx, setLineIdx] = useState(0);
  const [result, setResult] = useState<{ prosody: Prosody; passed: boolean; value: string; note: string } | null>(null);
  const [model, setModel] = useState<Prosody | null>(null);
  const [modelBusy, setModelBusy] = useState(false);
  const [history, setHistory] = useState<History>(loadHistory);
  const [live, setLive] = useState<{ t: number; hz: number }[]>([]);
  const liveRef = useRef<{ t: number; hz: number }[]>([]);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const drill = DRILLS.find((d) => d.id === drillId)!;
  const line = drill.lines[lineIdx % drill.lines.length];

  const onRecorded = (r: Recording) => {
    const p = prosody(r.frames);
    const verdict = drill.check(p, line);
    setResult({ prosody: p, ...verdict });
    const next = { ...history, [drill.id]: [...history[drill.id], verdict.passed].slice(-20) };
    setHistory(next);
    saveHistory(next);
  };
  const rec = useRecorder({
    locale: profile?.locale ?? "en-US",
    enabled: !result,
    onDone: onRecorded,
    maxSeconds: 20,
    onFrame: (_db, f0) => {
      liveRef.current.push({ t: liveRef.current.length * 40, hz: f0 });
      setLive([...liveRef.current]);
    },
  });
  useEffect(() => {
    if (rec.state === "recording") {
      liveRef.current = [];
      setLive([]);
    }
  }, [rec.state]);

  const reset = () => {
    setResult(null);
    setLive([]);
    liveRef.current = [];
  };
  const nextLine = () => {
    reset();
    setModel(null);
    setLineIdx((i) => i + 1);
  };
  const pickDrill = (id: DrillId) => {
    reset();
    setModel(null);
    setDrillId(id);
    setLineIdx(0);
  };

  /** Plays a confident model voice saying the line, and measures its pitch line. */
  const hearModel = async () => {
    const text = line.replace(/\*/g, "").replace(/\s*\|\s*/g, ", ");
    if (config.tts !== "deepgram") {
      if ("speechSynthesis" in window) speechSynthesis.speak(new SpeechSynthesisUtterance(text));
      return;
    }
    setModelBusy(true);
    try {
      const res = await fetch("/api/tts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, voice: "m", seed: "voice-gym" }) });
      const blob = await res.blob();
      audioRef.current?.pause();
      audioRef.current = new Audio(URL.createObjectURL(blob));
      void audioRef.current.play();
      setModel(prosody(await analyseClip(blob)));
    } catch {
      /* the model voice is optional */
    } finally {
      setModelBusy(false);
    }
  };

  const recent = history[drill.id].slice(-10);
  return (
    <Shell onExit={() => navigate(-1)}>
      <div className="text-center">
        <div className="text-[12px] text-muted">Voice gym</div>
        <h1 className="t-h4 mt-2 text-balance text-ink">{drill.goal}</h1>
        <div className="mt-6 flex flex-wrap justify-center gap-1.5" role="tablist">
          {DRILLS.map((d) => (
            <button key={d.id} role="tab" aria-selected={d.id === drillId} onClick={() => pickDrill(d.id)} className="tab-pill">
              {d.name}
            </button>
          ))}
        </div>
      </div>

      <div className="mx-auto mt-8 w-full max-w-[720px] space-y-4">
        <div className="sheet p-6 md:p-8">
          <p className="max-w-[60ch] text-pretty text-ink-2">{drill.how}</p>
          <div className="mt-6 flex items-start justify-between gap-4">
            <LineText line={line} />
            <button className="btn btn-ghost btn-sm shrink-0" onClick={hearModel} disabled={modelBusy}>
              {modelBusy ? <Loader2 className="size-3.5 animate-spin" /> : <Volume2 className="size-3.5" />} Hear it first
            </button>
          </div>

          <PitchTrace model={model} live={live} result={result?.prosody ?? null} recording={rec.state === "recording"} />

          {!result ? (
            <RecordControl rec={rec} checking={false} />
          ) : (
            <div className="mt-6 space-y-4">
              <div className={`flex items-start gap-3 rounded-[15px] p-4 ${result.passed ? "bg-good-soft text-good-ink" : "bg-bad-soft text-rust"}`} aria-live="polite">
                <span className={`mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full text-white ${result.passed ? "bg-good" : "bg-bad"}`}>
                  {result.passed ? <Check className="size-3.5" /> : <X className="size-3.5" />}
                </span>
                <div>
                  <div className="font-semibold">
                    {result.passed ? "Yes" : "Not yet"} · {result.value}
                  </div>
                  <p className="mt-0.5">{result.note}</p>
                </div>
              </div>
              <div className="flex flex-wrap justify-end gap-3">
                <button className={`btn ${result.passed ? "btn-ghost" : ""}`} onClick={reset}>
                  <RotateCcw className="size-4" /> Again
                </button>
                <button className={`btn ${result.passed ? "" : "btn-ghost"}`} onClick={nextLine}>
                  Next line <ArrowRight className="size-4" />
                </button>
              </div>
            </div>
          )}
          {rec.error && <p className="mt-4 text-center text-bad">{rec.error}</p>}
        </div>

        {recent.length > 0 && (
          <div className="flex items-center justify-center gap-3 text-[12px] text-muted">
            <span>Last {recent.length}:</span>
            <span className="flex gap-1" aria-label={`${recent.filter(Boolean).length} of ${recent.length} passed`}>
              {recent.map((p, i) => (
                <span key={i} className={`size-2.5 rounded-full ${p ? "bg-good" : "bg-ink/15"}`} />
              ))}
            </span>
            <span className="tabular-nums">
              {recent.filter(Boolean).length} of {recent.length} passed
            </span>
          </div>
        )}
      </div>
    </Shell>
  );
}

/** The line to say, with the key word or the pause marks made visible. */
function LineText({ line }: { line: string }) {
  if (line.includes("|"))
    return (
      <p className="t-h5 text-pretty font-display font-semibold text-ink">
        {line.split("|").map((part, i, all) => (
          <span key={i}>
            {part.trim()}
            {i < all.length - 1 && <span className="mx-2 text-signal" aria-label="pause here">‖</span>}
          </span>
        ))}
      </p>
    );
  return (
    <p className="t-h5 text-pretty font-display font-semibold text-ink">
      {line.split(/(\*[^*]+\*)/).map((part, i) =>
        part.startsWith("*") ? (
          <span key={i} className="rounded-[6px] bg-ink px-1.5 text-white">
            {part.slice(1, -1)}
          </span>
        ) : (
          <span key={i}>{part}</span>
        ),
      )}
    </p>
  );
}

const W = 640;
const H = 170;
const ST = 9; // semitones shown above and below the middle line

/**
 * Pitch over time: the model in grey, you in black. Semitones are relative to
 * each speaker's own middle pitch, so a man and a woman can be compared.
 */
function PitchTrace({ model, live, result, recording }: { model: Prosody | null; live: { t: number; hz: number }[]; result: Prosody | null; recording: boolean }) {
  // While recording, draw relative to the running middle of what's been said so far.
  const liveVoiced = live.filter((p) => p.hz > 0).map((p) => p.hz);
  const liveMid = liveVoiced.length ? [...liveVoiced].sort((a, b) => a - b)[liveVoiced.length >> 1] : 0;
  const livePts = recording && liveMid ? live.filter((p) => p.hz > 0).map((p) => ({ t: p.t, st: 12 * Math.log2(p.hz / liveMid) })).filter((p) => Math.abs(p.st) <= ST) : [];

  const series = (p: Prosody | null) => (p ? p.phrases.map((ph) => ph.points) : []);
  const mine = recording ? [livePts] : series(result);
  const theirs = series(model);
  const end = Math.max(4000, ...[...mine, ...theirs].flat().map((p) => p.t + 200), recording ? (live.length * 40 + 400) : 0);
  const x = (t: number) => 8 + (t / end) * (W - 16);
  const y = (st: number) => H / 2 - (st / ST) * (H / 2 - 10);
  const path = (pts: { t: number; st: number }[]) => pts.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)},${y(p.st).toFixed(1)}`).join(" ");

  return (
    <div className="mt-6 rounded-[15px] bg-bg p-3">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Your pitch line compared with the model">
        <line x1={8} x2={W - 8} y1={H / 2} y2={H / 2} stroke="var(--grid)" strokeDasharray="4 4" />
        {theirs.map((pts, i) => (
          <path key={`m${i}`} d={path(pts)} fill="none" stroke="rgb(0 0 0 / 0.25)" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
        ))}
        {mine.map((pts, i) => (
          <path key={`y${i}`} d={path(pts)} fill="none" stroke="var(--text)" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
        ))}
        <text x={12} y={16} fontSize={11} fill="var(--muted)">
          higher
        </text>
        <text x={12} y={H - 8} fontSize={11} fill="var(--muted)">
          lower
        </text>
      </svg>
      <div className="mt-1 flex justify-center gap-5 text-[12px] text-muted">
        <span className="flex items-center gap-1.5">
          <span className="h-0.5 w-4 rounded-full bg-ink" /> You
        </span>
        {model && (
          <span className="flex items-center gap-1.5">
            <span className="h-0.5 w-4 rounded-full bg-ink/25" /> Confident speaker
          </span>
        )}
      </div>
    </div>
  );
}

