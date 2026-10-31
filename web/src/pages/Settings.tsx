import { useEffect, useState } from "react";
import { Check, Download } from "lucide-react";
import { api } from "../lib/api";
import { usePrefs } from "../lib/prefs";
import { ProfileForm } from "../components/ProfileForm";
import { ErrorBox, Section, Spinner } from "../components/ui";
import type { AppConfig, Profile } from "../../../shared/types";

export default function SettingsPage({ config }: { config: AppConfig }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [prefs, setPrefs] = usePrefs();

  useEffect(() => {
    api.profile().then(setProfile).catch((e) => setError(e.message));
  }, []);

  const save = async () => {
    if (!profile) return;
    try {
      setProfile(await api.saveProfile(profile));
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const reset = async () => {
    if (prompt("This deletes all sessions, ratings and your profile. Type RESET to confirm.") !== "RESET") return;
    await api.reset();
    location.href = "/";
  };

  return (
    <div className="space-y-8 fade-up">
      <h1 className="font-display text-3xl text-ink">Settings</h1>
      {error && <ErrorBox message={error} />}

      <Section eyebrow="Profile" title="About you">
        <div className="card p-6">
          {profile ? <ProfileForm value={profile} onChange={setProfile} /> : <Spinner />}
          <button className="btn btn-primary mt-6" onClick={save} disabled={!profile}>
            {saved ? <Check className="size-4" /> : null} {saved ? "Saved" : "Save profile"}
          </button>
        </div>
      </Section>

      <Section eyebrow="Practice" title="Session behaviour">
        <div className="card divide-y divide-line">
          <Toggle
            label="Timed prep in drills"
            hint="On: the prep countdown starts the mic automatically. Off: prepare as long as you need and press Space to start. Your prep time is still recorded so you can watch it shrink."
            value={prefs.timedPrep}
            onChange={(v) => setPrefs({ timedPrep: v })}
          />
          <Toggle label="Open the mic automatically" hint="Start recording the moment the other person stops talking, so response latency is measured honestly." value={prefs.autoListen} onChange={(v) => setPrefs({ autoListen: v })} />
          <Toggle label="Show the other person's words" hint="Turn off for listen-only mode — harder and closer to a real call." value={prefs.showCounterpartText} onChange={(v) => setPrefs({ showCounterpartText: v })} />
          <Toggle label="Mute the counterpart's voice" hint="Read their lines instead of hearing them." value={prefs.muted} onChange={(v) => setPrefs({ muted: v })} />
          <div className="flex items-center justify-between gap-4 p-4">
            <div>
              <div className="text-sm font-medium text-ink">Voice speed</div>
              <div className="text-xs text-muted">Faster speech is harder to follow — a useful stretch.</div>
            </div>
            <input type="range" min={0.8} max={1.3} step={0.05} value={prefs.rate} onChange={(e) => setPrefs({ rate: Number(e.target.value) })} />
            <span className="w-10 text-right text-sm tabular-nums text-ink-2">{prefs.rate.toFixed(2)}×</span>
          </div>
          <div className="flex items-center justify-between gap-4 p-4">
            <div className="text-sm font-medium text-ink">Theme</div>
            <select className="input !w-auto" value={prefs.theme} onChange={(e) => setPrefs({ theme: e.target.value as typeof prefs.theme })}>
              <option value="system">System</option>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
          </div>
        </div>
      </Section>

      <Section eyebrow="System" title="Engines">
        <div className="card space-y-2 p-5 text-sm">
          <Row
            k="Coach model"
            v={`${config.model} · ${config.llm === "claude-code" ? "your Claude subscription (via Claude Code)" : config.llmReady ? "Anthropic API key" : "API key missing"}`}
          />
          <Row k="Speech recognition" v={config.stt === "deepgram" ? "Deepgram Nova-2 (verbatim, keeps fillers, word timings)" : "Browser (Chrome/Edge). Add DEEPGRAM_API_KEY for accurate filler & pause detection."} />
          <Row k="Counterpart voice" v={config.tts === "deepgram" ? "Deepgram Aura-2" : "Browser voices"} />
        </div>
      </Section>

      <Section eyebrow="Data" title="Your data">
        <div className="card flex flex-wrap gap-3 p-5">
          <a className="btn btn-ghost" href="/api/export">
            <Download className="size-4" /> Export everything (JSON)
          </a>
          <button className="btn btn-ghost text-bad" onClick={reset}>
            Reset all data
          </button>
        </div>
      </Section>
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex gap-4">
      <span className="w-40 shrink-0 text-muted">{k}</span>
      <span className="text-ink">{v}</span>
    </div>
  );
}

function Toggle({ label, hint, value, onChange }: { label: string; hint: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 p-4">
      <div>
        <div className="text-sm font-medium text-ink">{label}</div>
        <div className="text-xs text-muted">{hint}</div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={value}
        onClick={() => onChange(!value)}
        className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${value ? "bg-accent" : "bg-line"}`}
      >
        <span className={`absolute top-0.5 size-5 rounded-full bg-white shadow transition-all ${value ? "left-[22px]" : "left-0.5"}`} />
      </button>
    </label>
  );
}
