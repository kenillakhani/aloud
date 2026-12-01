import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { Mic, RotateCcw, Target, TrendingUp } from "lucide-react";
import { Logo } from "../components/Layout";
import { ProfileForm } from "../components/ProfileForm";
import { ArrowButton, ErrorBox } from "../components/ui";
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

  if (step === 0)
    return (
      <div className="band relative flex min-h-screen flex-col overflow-hidden">
        <div className="flex h-[60px] items-center px-[15px] md:h-[76px] md:px-[30px]">
          <Logo light />
        </div>
        {/* Word loop behind the headline */}
        <div className="pointer-events-none absolute inset-x-0 top-[38%] -translate-y-1/2 select-none overflow-hidden whitespace-nowrap" aria-hidden>
          <div className="marquee inline-flex font-display text-[64px] font-semibold tracking-[-0.4px] text-white/10 md:text-[100px]">
            {[0, 1].map((k) => (
              <span key={k} className="pr-8">
                think · speak · structure · explain · persuade · handle objections · sell · think · speak · structure · explain · persuade · handle objections · sell ·{" "}
              </span>
            ))}
          </div>
        </div>
        <div className="relative mt-auto px-[15px] pb-10 md:px-[30px] md:pb-20">
          <div className="grid items-end gap-8 lg:grid-cols-[1fr_428px]">
            <div>
              <h1 className="max-w-[900px] text-[32px] text-white md:text-[54px]">
                Close the gap between how well you think and how well you <span className="font-accent">speak.</span>
              </h1>
              <div className="mt-8">
                <ArrowButton light onClick={() => setStep(1)}>
                  Set up my coach
                </ArrowButton>
              </div>
            </div>
            <p className="text-[16px] text-white/70">
              A speaking gym, not an English class. Practise real conversations out loud — with CTOs, buyers, opposing counsel, even a first date — and get coached
              like an athlete.
            </p>
          </div>
          <div className="mt-12 grid gap-px overflow-hidden rounded-[20px] bg-white/15 sm:grid-cols-2 lg:grid-cols-4">
            {LOOP.map((l, i) => (
              <div key={l.title} className="bg-black p-5">
                <div className="flex items-center gap-3">
                  <span className="icon-btn on-dark !size-9 font-display text-[14px] font-semibold">{i + 1}</span>
                  <span className="font-display text-[16px] font-semibold">{l.title}</span>
                </div>
                <p className="mt-2 text-white/60">{l.body}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    );

  return (
    <div className="min-h-screen px-[15px] pb-16 md:px-[30px]">
      <div className="flex h-[60px] items-center md:h-[76px]">
        <Logo />
      </div>
      <div className="fade-up mx-auto mt-6 max-w-[760px]">
        <h1 className="t-h3 text-ink">Who do you want to sound like?</h1>
        <p className="mt-3 text-[16px] text-ink-2">
          Pick a persona and add your name. Your conversations, calibration and feedback are built around it. Change it any time in Settings.
        </p>
        <div className="sheet mt-8 p-6 md:p-8">{profile ? <ProfileForm value={profile} onChange={setProfile} /> : "Loading…"}</div>
        {error && (
          <div className="mt-4">
            <ErrorBox message={error} />
          </div>
        )}
        <div className="mt-8 flex flex-wrap items-center gap-4">
          <ArrowButton disabled={!profile?.name.trim() || !profile.persona} onClick={finish}>
            Start a 10-minute calibration
          </ArrowButton>
          <span className="text-muted">Three short speaking reps to find your baseline.</span>
        </div>
      </div>
    </div>
  );
}
