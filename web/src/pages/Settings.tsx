import { useEffect, useState } from "react";
import { Check, Download, Trash2 } from "lucide-react";
import { api } from "../lib/api";
import { usePrefs } from "../lib/prefs";
import { ProfileForm } from "../components/ProfileForm";
import { ErrorBox, PageTitle, Section, Spinner, Switch } from "../components/ui";
import type { AppConfig, Profile } from "../../../shared/types";

export default function SettingsPage({ config }: { config: AppConfig }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [prefs, setPrefs] = usePrefs();

  const [recordings, setRecordings] = useState<{ clips: number; bytes: number } | null>(null);

  useEffect(() => {
    api.profile().then(setProfile).catch((e) => setError(e.message));
    api.recordings().then(setRecordings).catch(() => undefined);
  }, []);

  const deleteRecordings = async () => {
    if (!confirm("Delete every saved recording of your answers? Transcripts and feedback stay.")) return;
    try {
      await api.deleteRecordings();
      setRecordings({ clips: 0, bytes: 0 });
    } catch (e) {
      setError((e as Error).message);
    }
  };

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
    <div className="fade-up space-y-10">
      <PageTitle title="Settings" sub="Your profile, how sessions behave, and where your data lives." />
      {error && <ErrorBox message={error} />}

      <Section eyebrow="Profile" title="About you">
        <div className="sheet p-6 md:p-8">
          {profile ? <ProfileForm value={profile} onChange={setProfile} detailsOpen /> : <Spinner />}
          <button className="btn mt-8" onClick={save} disabled={!profile}>
            {saved ? <Check className="size-4" /> : null} {saved ? "Saved" : "Save profile"}
          </button>
        </div>
      </Section>

      <Section eyebrow="Practice" title="Session behaviour">
        <div className="card divide-y divide-line overflow-hidden">
          <Toggle
            label="Timed prep in drills"
            hint="On: the prep countdown starts the mic automatically. Off: prepare as long as you need and press Space to start. Your prep time is still recorded so you can watch it shrink."
            value={prefs.timedPrep}
            onChange={(v) => setPrefs({ timedPrep: v })}
          />
          <Toggle
            label="Keep recordings of my answers"
            hint="Saved on this computer only (data/audio). Play them back in every review, and listen to yesterday's answers on the Today page with fresh ears."
            value={prefs.keepRecordings}
            onChange={(v) => setPrefs({ keepRecordings: v })}
          />
          <Toggle label="Open the mic automatically" hint="Start recording the moment the other person stops talking, so response latency is measured honestly." value={prefs.autoListen} onChange={(v) => setPrefs({ autoListen: v })} />
          <Toggle label="Show the other person's words" hint="Turn off for listen-only mode — harder and closer to a real call." value={prefs.showCounterpartText} onChange={(v) => setPrefs({ showCounterpartText: v })} />
          <Toggle label="Mute the counterpart's voice" hint="Read their lines instead of hearing them." value={prefs.muted} onChange={(v) => setPrefs({ muted: v })} />
          <div className="flex items-center justify-between gap-4 px-6 py-5">
            <div>
              <div className="font-display text-[16px] font-semibold tracking-[-0.4px] text-ink">Voice speed</div>
              <div className="text-[12px] text-muted">Faster speech is harder to follow — a useful stretch.</div>
            </div>
            <input className="w-32 accent-black" type="range" min={0.8} max={1.3} step={0.05} value={prefs.rate} onChange={(e) => setPrefs({ rate: Number(e.target.value) })} />
            <span className="w-12 text-right tabular-nums text-ink">{prefs.rate.toFixed(2)}×</span>
          </div>
        </div>
      </Section>

      <Section eyebrow="System" title="Engines">
        <div className="card divide-y divide-line overflow-hidden">
          <Row
            k="Coach model"
            v={`${config.model} · ${config.llm === "claude-code" ? "your Claude subscription (via Claude Code)" : config.llmReady ? "Anthropic API key" : "API key missing"}`}
          />
          <Row k="Speech recognition" v={config.stt === "deepgram" ? "Deepgram Nova-2 (verbatim, keeps fillers, word timings)" : "Browser (Chrome/Edge). Add DEEPGRAM_API_KEY for accurate filler & pause detection."} />
          <Row k="Counterpart voice" v={config.tts === "deepgram" ? "Deepgram Aura-2" : "Browser voices"} />
        </div>
      </Section>

      <Section eyebrow="Data" title="Your data">
        <div className="card flex flex-wrap gap-3 p-6">
          <a className="btn btn-ghost" href="/api/export">
            <Download className="size-4" /> Export everything (JSON)
          </a>
          <button className="btn btn-ghost" onClick={deleteRecordings} disabled={!recordings?.clips}>
            <Trash2 className="size-4" /> Delete recordings
            {recordings ? ` (${recordings.clips} · ${(recordings.bytes / 1048576).toFixed(1)} MB)` : ""}
          </button>
          <button className="btn btn-ghost !border-bad !text-bad hover:!bg-bad hover:!text-white" onClick={reset}>
            Reset all data
          </button>
        </div>
      </Section>
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex flex-col gap-1 px-6 py-4 sm:flex-row sm:gap-6">
      <span className="w-44 shrink-0 text-[12px] font-semibold uppercase text-muted">{k}</span>
      <span className="text-ink">{v}</span>
    </div>
  );
}

function Toggle({ label, hint, value, onChange }: { label: string; hint: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-6 px-6 py-5">
      <div>
        <div className="font-display text-[16px] font-semibold tracking-[-0.4px] text-ink">{label}</div>
        <div className="mt-0.5 max-w-[640px] text-[12px] text-muted">{hint}</div>
      </div>
      <Switch value={value} onChange={onChange} label={label} />
    </div>
  );
}
