import type { ClientVoiceActivity } from "../../../shared/metrics";
import type { VoiceFrames } from "../../../shared/voice";

const FRAME_MS = 40;
const ONSET_FRAMES = 4; // ~160ms of voice counts as speech starting
const PAUSE_MS = 700; // silences shorter than this are natural rhythm, not pauses

/**
 * Pitch of one frame by normalised autocorrelation, on a 2× decimated signal
 * (enough for speech, 70–400 Hz, and four times cheaper). Returns 0 when the
 * frame isn't clearly periodic (unvoiced sounds, noise, silence).
 */
export function detectPitch(buf: Float32Array, sampleRate: number): number {
  const n = buf.length >> 1;
  const x = new Float32Array(n);
  for (let i = 0; i < n; i++) x[i] = (buf[2 * i] + buf[2 * i + 1]) / 2;
  const sr = sampleRate / 2;
  const minLag = Math.floor(sr / 400);
  const maxLag = Math.min(n - 1, Math.ceil(sr / 70));
  let energy = 0;
  for (let i = 0; i < n; i++) energy += x[i] * x[i];
  if (energy < 1e-6) return 0;
  let best = 0;
  let bestLag = 0;
  const corr = new Float32Array(maxLag + 1);
  for (let lag = minLag; lag <= maxLag; lag++) {
    let c = 0;
    let e1 = 0;
    let e2 = 0;
    for (let i = 0; i + lag < n; i++) {
      c += x[i] * x[i + lag];
      e1 += x[i] * x[i];
      e2 += x[i + lag] * x[i + lag];
    }
    const r = c / Math.sqrt(e1 * e2 + 1e-12);
    corr[lag] = r;
    if (r > best) {
      best = r;
      bestLag = lag;
    }
  }
  // A peak at the edge of the search range is an artefact, not a pitch.
  if (best < 0.6 || bestLag <= minLag || bestLag >= maxLag) return 0;
  // Prefer the shortest lag that's nearly as good (avoids picking an octave too low).
  for (let lag = minLag; lag < bestLag; lag++) {
    if (corr[lag] > best * 0.93 && corr[lag] >= corr[lag - 1] && corr[lag] >= corr[lag + 1]) {
      bestLag = lag;
      break;
    }
  }
  return Math.round(sr / bestLag);
}

/**
 * Microphone capture + lightweight voice-activity detection. The VAD gives us
 * response latency (time to first word) and pause structure even when the
 * speech recogniser gives no timings — the core signals for "thinking on your feet".
 */
export class Mic {
  private stream: MediaStream | null = null;
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private timer: number | null = null;
  private startedAt = 0;
  private noiseFloor = 0.008;
  private voiceRun = 0;
  private speechStart: number | null = null;
  private lastVoice: number | null = null;
  private silenceStart: number | null = null;
  private pauses: { startMs: number; endMs: number }[] = [];
  private frameDb: number[] = [];
  private frameF0: number[] = [];
  onLevel: (level: number) => void = () => {};
  /** Every frame while recording: loudness (dBFS) and pitch (Hz, 0 = unvoiced). Drives live pitch drawing. */
  onFrame: (db: number, f0: number) => void = () => {};

  get isOpen() {
    return !!this.stream;
  }

  async open() {
    if (this.stream) return;
    this.stream = await navigator.mediaDevices.getUserMedia({
      // Auto gain is off so the coach can hear how loud you really are (and whether you fade).
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: false },
    });
    this.ctx = new AudioContext();
    const src = this.ctx.createMediaStreamSource(this.stream);
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 2048; // ~43ms window: long enough to track a low speaking voice
    src.connect(this.analyser);
  }

  start() {
    if (!this.stream || !this.analyser) throw new Error("Microphone not open");
    void this.ctx?.resume();
    this.chunks = [];
    this.pauses = [];
    this.frameDb = [];
    this.frameF0 = [];
    this.speechStart = null;
    this.lastVoice = null;
    this.silenceStart = null;
    this.voiceRun = 0;
    const mime = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find((m) => MediaRecorder.isTypeSupported(m));
    this.recorder = new MediaRecorder(this.stream, mime ? { mimeType: mime } : undefined);
    this.recorder.ondataavailable = (e) => e.data.size && this.chunks.push(e.data);
    this.recorder.start(250);
    this.startedAt = performance.now();
    const buf = new Float32Array(this.analyser.fftSize);
    this.timer = window.setInterval(() => {
      this.analyser!.getFloatTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
      const rms = Math.sqrt(sum / buf.length);
      const t = performance.now() - this.startedAt;
      const threshold = Math.max(0.012, this.noiseFloor * 2.6);
      const voiced = rms > threshold;
      if (!voiced) this.noiseFloor = this.noiseFloor * 0.97 + rms * 0.03; // adapt to the room
      this.onLevel(Math.min(1, rms / 0.12));
      this.frameDb.push(Math.round(20 * Math.log10(rms + 1e-9) * 10) / 10);
      this.frameF0.push(voiced ? detectPitch(buf, this.ctx!.sampleRate) : 0);
      this.onFrame(this.frameDb[this.frameDb.length - 1], this.frameF0[this.frameF0.length - 1]);

      if (voiced) {
        this.voiceRun++;
        if (this.voiceRun >= ONSET_FRAMES) {
          const onset = t - (ONSET_FRAMES - 1) * FRAME_MS;
          if (this.speechStart === null) this.speechStart = onset;
          if (this.silenceStart !== null && onset - this.silenceStart >= PAUSE_MS) {
            this.pauses.push({ startMs: Math.round(this.silenceStart), endMs: Math.round(onset) });
          }
          this.silenceStart = null;
          this.lastVoice = t;
        }
      } else {
        this.voiceRun = 0;
        if (this.lastVoice !== null && this.silenceStart === null) this.silenceStart = this.lastVoice;
      }
    }, FRAME_MS);
  }

  /** Milliseconds of silence since speech was last detected (or since start). */
  silenceMs(): number {
    const t = performance.now() - this.startedAt;
    return t - (this.lastVoice ?? 0);
  }
  hasSpoken() {
    return this.speechStart !== null;
  }
  elapsedMs() {
    return this.recorder ? performance.now() - this.startedAt : 0;
  }

  async stop(): Promise<{ blob: Blob; vad: ClientVoiceActivity; frames: VoiceFrames }> {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    const durationMs = Math.round(performance.now() - this.startedAt);
    const rec = this.recorder;
    const blob = await new Promise<Blob>((resolve) => {
      if (!rec || rec.state === "inactive") return resolve(new Blob(this.chunks));
      rec.onstop = () => resolve(new Blob(this.chunks, { type: rec.mimeType }));
      rec.stop();
    });
    this.recorder = null;
    this.onLevel(0);
    return {
      blob,
      vad: {
        durationMs,
        speechStartMs: this.speechStart === null ? null : Math.round(this.speechStart),
        speechEndMs: this.lastVoice === null ? null : Math.round(this.lastVoice),
        pauses: this.pauses,
      },
      frames: { hopMs: FRAME_MS, db: this.frameDb, f0: this.frameF0 },
    };
  }

  close() {
    if (this.timer) clearInterval(this.timer);
    this.recorder?.state === "recording" && this.recorder.stop();
    this.stream?.getTracks().forEach((t) => t.stop());
    void this.ctx?.close();
    this.stream = null;
    this.ctx = null;
    this.analyser = null;
  }
}

// ── Browser speech recognition (fallback when Deepgram isn't configured) ──

type SR = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
};

export const browserSttSupported = () => typeof window !== "undefined" && ("SpeechRecognition" in window || "webkitSpeechRecognition" in window);

export class BrowserTranscriber {
  private rec: SR | null = null;
  private finals: string[] = [];
  private interim = "";
  private active = false;
  private ended: (() => void) | null = null;
  error: string | null = null;

  start(lang: string) {
    const Ctor = (window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR }).SpeechRecognition ??
      (window as unknown as { webkitSpeechRecognition?: new () => SR }).webkitSpeechRecognition;
    if (!Ctor) return;
    this.finals = [];
    this.interim = "";
    this.active = true;
    this.error = null;
    const boot = () => {
      const rec = new Ctor();
      rec.lang = lang;
      rec.continuous = true;
      rec.interimResults = true;
      rec.onresult = (e) => {
        let interim = "";
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const r = e.results[i];
          if (r.isFinal) this.finals.push(r[0].transcript.trim());
          else interim += r[0].transcript;
        }
        this.interim = interim;
      };
      rec.onerror = (e) => {
        if (e.error !== "no-speech" && e.error !== "aborted") this.error = e.error;
      };
      rec.onend = () => {
        // Chrome ends recognition after silences; keep it alive while recording.
        if (this.active) {
          try {
            boot();
          } catch {
            /* ignore */
          }
        } else this.ended?.();
      };
      rec.start();
      this.rec = rec;
    };
    boot();
  }

  async stop(): Promise<string> {
    this.active = false;
    if (!this.rec) return "";
    await new Promise<void>((resolve) => {
      const t = setTimeout(resolve, 1500);
      this.ended = () => {
        clearTimeout(t);
        resolve();
      };
      this.rec!.stop();
    });
    const text = [...this.finals, this.interim.trim()].filter(Boolean).join(" ");
    this.rec = null;
    return text.replace(/\s+/g, " ").trim();
  }

  abort() {
    this.active = false;
    this.rec?.abort();
    this.rec = null;
  }
}

/**
 * Measures loudness and pitch of a recorded clip (e.g. the model voice) with
 * the same 40 ms frames and pitch tracker used on the microphone, so the two
 * pitch lines can be drawn side by side.
 */
export async function analyseClip(blob: Blob): Promise<VoiceFrames> {
  const ctx = new OfflineAudioContext(1, 1, 44100);
  const audio = await ctx.decodeAudioData(await blob.arrayBuffer());
  const data = audio.getChannelData(0);
  const size = 2048;
  const hop = Math.round((audio.sampleRate * FRAME_MS) / 1000);
  const db: number[] = [];
  const f0: number[] = [];
  let floor = 0.008;
  for (let start = 0; start + size <= data.length; start += hop) {
    const buf = data.subarray(start, start + size);
    let sum = 0;
    for (let i = 0; i < size; i++) sum += buf[i] * buf[i];
    const rms = Math.sqrt(sum / size);
    const voiced = rms > Math.max(0.012, floor * 2.6);
    if (!voiced) floor = floor * 0.97 + rms * 0.03;
    db.push(Math.round(20 * Math.log10(rms + 1e-9) * 10) / 10);
    f0.push(voiced ? detectPitch(new Float32Array(buf), audio.sampleRate) : 0);
  }
  return { hopMs: FRAME_MS, db, f0 };
}
