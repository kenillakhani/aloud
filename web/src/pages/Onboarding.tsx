import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { ArrowRight, Mic, RotateCcw, Target, TrendingUp } from "lucide-react";
import { Logo } from "../components/Layout";
import { ProfileForm } from "../components/ProfileForm";
import { ErrorBox } from "../components/ui";
import { api } from "../lib/api";
import type { Profile } from "../../../shared/types";

const LOOP = [
  { icon: Mic, title: "Speak", body: "Realistic conversations and drills. You talk; the other side talks back." },
  { icon: Target, title: "One thing to fix", body: "Not twenty corrections — the one change that matters most, with proof from what you said." },
  { icon: RotateCcw, title: "Retry immediately", body: "Redo that exact moment with one instruction, and see the difference." },
  { icon: TrendingUp, title: "Level up", body: "It remembers your patterns, targets your weak spots and raises the pressure as you improve." },
];

export default function Onboarding({ onDone }: { onDone: () => void }) {
  const navigate = useNavigate();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.profile().then(setProfile).catch((e) => setError(e.message));
  }, []);

  const finish = async () => {
    if (!profile) return;
    try {
      await api.saveProfile({ ...profile, onboarded: true });
      onDone();
      navigate("/");
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div className="min-h-screen px-4 py-10">
      <div className="mx-auto max-w-2xl">
        <Logo />
        {step === 0 ? (
          <div className="fade-up mt-10">
            <h1 className="font-display text-4xl leading-tight text-ink">Close the gap between how well you think and how well you speak.</h1>
            <p className="mt-4 text-ink-2 text-lg">
              This is a speaking gym, not an English class. You'll practise real conversations out loud — with managers, CTOs, clients and interviewers — and get
              coached like an athlete.
            </p>
            <div className="mt-8 grid sm:grid-cols-2 gap-3">
              {LOOP.map((l, i) => (
                <div key={l.title} className="card p-4">
                  <div className="flex items-center gap-2 text-sm font-medium text-ink">
                    <span className="flex size-6 items-center justify-center rounded-full bg-accent-soft text-accent text-xs">{i + 1}</span>
                    <l.icon className="size-4 text-accent" /> {l.title}
                  </div>
                  <p className="mt-1.5 text-sm text-ink-2">{l.body}</p>
                </div>
              ))}
            </div>
            <button className="btn btn-primary mt-8" onClick={() => setStep(1)}>
              Set up my coach <ArrowRight className="size-4" />
            </button>
          </div>
        ) : (
          <div className="fade-up mt-10">
            <h1 className="text-2xl font-semibold text-ink">Tell your coach about you</h1>
            <p className="mt-1 text-ink-2">Scenarios and feedback are tailored to your real work. You can change this later.</p>
            <div className="card mt-6 p-6">{profile ? <ProfileForm value={profile} onChange={setProfile} /> : "Loading…"}</div>
            {error && <div className="mt-4"><ErrorBox message={error} /></div>}
            <div className="mt-6 flex items-center gap-3">
              <button className="btn btn-primary" disabled={!profile?.name.trim()} onClick={finish}>
                Start with a 10-minute calibration <ArrowRight className="size-4" />
              </button>
              <span className="text-xs text-muted">Three short speaking reps to find your baseline.</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
