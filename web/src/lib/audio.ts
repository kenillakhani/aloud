import type { ClientVoiceActivity } from "../../../shared/metrics";

const FRAME_MS = 40;
const ONSET_FRAMES = 4; // ~160ms of voice counts as speech starting
const PAUSE_MS = 700; // silences shorter than this are natural rhythm, not pauses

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
  onLevel: (level: number) => void = () => {};

  get isOpen() {
    return !!this.stream;
  }

  async open() {
    if (this.stream) return;
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    this.ctx = new AudioContext();
    const src = this.ctx.createMediaStreamSource(this.stream);
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 1024;
    src.connect(this.analyser);
  }

  start() {
    if (!this.stream || !this.analyser) throw new Error("Microphone not open");
    void this.ctx?.resume();
    this.chunks = [];
    this.pauses = [];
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

  async stop(): Promise<{ blob: Blob; vad: ClientVoiceActivity }> {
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
