// Text-to-speech for the role-play counterpart. Replies stream in from the
// server; we speak them sentence by sentence so the counterpart starts talking
// before the whole reply has been generated.

export class SentenceBuffer {
  private buf = "";
  push(delta: string): string[] {
    this.buf += delta;
    const out: string[] = [];
    const re = /[^.!?…]*[.!?…]+["'”’)\]]*(?:\s+|$)/y;
    let consumed = 0;
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(this.buf)) && m[0].length) {
      // Only emit when followed by whitespace — "3.5" or "e.g." mid-stream shouldn't split.
      if (!/\s$/.test(m[0])) break;
      out.push(m[0].trim());
      consumed = re.lastIndex;
    }
    this.buf = this.buf.slice(consumed);
    return out.filter(Boolean);
  }
  flush(): string {
    const rest = this.buf.trim();
    this.buf = "";
    return rest;
  }
}

const FEMALE = ["samantha", "karen", "moira", "tessa", "fiona", "victoria", "serena", "zira", "aria", "jenny", "libby", "sonia", "google us english", "female"];
const MALE = ["daniel", "alex", "fred", "rishi", "oliver", "arthur", "guy", "david", "mark", "ryan", "thomas", "male"];

function pickBrowserVoice(gender: "f" | "m", locale: string): SpeechSynthesisVoice | null {
  const voices = speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith("en"));
  if (!voices.length) return null;
  const names = gender === "f" ? FEMALE : MALE;
  const score = (v: SpeechSynthesisVoice) => {
    const n = v.name.toLowerCase();
    let s = 0;
    if (names.some((x) => n.includes(x))) s += 10;
    if (/premium|enhanced|natural|neural|online/.test(n)) s += 4;
    if (n.startsWith("google")) s += 3;
    if (v.lang.toLowerCase() === locale.toLowerCase()) s += 2;
    if (/novelty|whisper|bells|bubbles|cellos|zarvox|trinoids|jester|organ|superstar|bad news|good news|boing/.test(n)) s -= 50;
    return s;
  };
  return [...voices].sort((a, b) => score(b) - score(a))[0];
}

export interface SpeakerOptions {
  engine: "deepgram" | "browser";
  gender: "f" | "m";
  seed: string;
  locale: string;
  rate: number;
  muted: boolean;
}

export class Speaker {
  private queue: Promise<string | null>[] = [];
  private playing = false;
  private audio: HTMLAudioElement | null = null;
  private idleWaiters: (() => void)[] = [];
  private browserPending = 0;
  private generation = 0;
  private resolveCurrent: (() => void) | null = null;
  onSpeakingChange: (speaking: boolean) => void = () => {};

  constructor(private opts: SpeakerOptions) {}

  update(opts: Partial<SpeakerOptions>) {
    this.opts = { ...this.opts, ...opts };
  }

  get busy() {
    return this.playing || this.queue.length > 0 || this.browserPending > 0;
  }

  enqueue(text: string) {
    const clean = text.trim();
    if (!clean || this.opts.muted) return;
    if (this.opts.engine === "browser") return this.speakBrowser(clean);
    // Start fetching audio immediately so the next sentence is ready when this one ends.
    this.queue.push(
      fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: clean, voice: this.opts.gender, seed: this.opts.seed }),
      })
        .then((r) => (r.ok ? r.blob() : Promise.reject(new Error("tts failed"))))
        .then((b) => URL.createObjectURL(b))
        .catch(() => {
          // Degrade gracefully to the browser voice for this sentence.
          this.speakBrowser(clean);
          return null;
        }),
    );
    void this.pump();
  }

  private speakBrowser(text: string) {
    if (!("speechSynthesis" in window)) return;
    const u = new SpeechSynthesisUtterance(text);
    const v = pickBrowserVoice(this.opts.gender, this.opts.locale);
    if (v) u.voice = v;
    u.rate = this.opts.rate;
    this.browserPending++;
    this.setSpeaking(true);
    let finished = false;
    const done = () => {
      if (finished) return;
      finished = true;
      clearTimeout(guard);
      this.browserPending = Math.max(0, this.browserPending - 1);
      this.checkIdle();
    };
    // Chrome sometimes never fires onend (long utterances, background tabs).
    // Never let a stuck voice freeze the session: assume ~2.3 words/sec + slack.
    const words = text.split(/\s+/).length;
    const guard = window.setTimeout(done, ((words / 2.3) * 1000) / this.opts.rate + 4000);
    u.onend = done;
    u.onerror = done;
    speechSynthesis.speak(u);
  }

  private async pump() {
    if (this.playing) return;
    const gen = this.generation;
    this.playing = true;
    this.setSpeaking(true);
    while (this.queue.length && gen === this.generation) {
      const url = await this.queue.shift()!;
      if (!url) continue;
      if (gen !== this.generation) {
        URL.revokeObjectURL(url);
        return;
      }
      await new Promise<void>((resolve) => {
        this.resolveCurrent = resolve;
        const a = new Audio(url);
        a.playbackRate = this.opts.rate;
        this.audio = a;
        a.onended = a.onerror = () => {
          URL.revokeObjectURL(url);
          resolve();
        };
        a.play().catch(() => resolve());
      });
    }
    if (gen !== this.generation) return;
    this.audio = null;
    this.playing = false;
    this.checkIdle();
  }

  private setSpeaking(v: boolean) {
    this.onSpeakingChange(v);
  }

  private checkIdle() {
    if (!this.busy) {
      this.setSpeaking(false);
      this.idleWaiters.splice(0).forEach((f) => f());
    }
  }

  whenIdle(): Promise<void> {
    if (!this.busy) return Promise.resolve();
    return new Promise((r) => this.idleWaiters.push(r));
  }

  stop() {
    this.generation++;
    this.queue = [];
    this.audio?.pause();
    this.audio = null;
    this.resolveCurrent?.();
    this.resolveCurrent = null;
    if ("speechSynthesis" in window) speechSynthesis.cancel();
    this.browserPending = 0;
    this.playing = false;
    this.checkIdle();
  }
}
