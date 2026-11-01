import { CATEGORIES, type CategoryId } from "../../../shared/scenarios";
import { Select } from "./Select";
import type { Profile } from "../../../shared/types";

export const LOCALES = [
  { id: "en-US", label: "English (US)" },
  { id: "en-GB", label: "English (UK)" },
  { id: "en-IN", label: "English (India)" },
  { id: "en-AU", label: "English (Australia)" },
];

export function ProfileForm({ value, onChange }: { value: Profile; onChange: (p: Profile) => void }) {
  const set = <K extends keyof Profile>(k: K, v: Profile[K]) => onChange({ ...value, [k]: v });
  const toggle = (id: CategoryId) =>
    set("priorities", value.priorities.includes(id) ? value.priorities.filter((p) => p !== id) : [...value.priorities, id]);
  return (
    <div className="space-y-6">
      <div className="grid gap-5 sm:grid-cols-2">
        <label className="block">
          <span className="ml-1 text-[12px] font-semibold text-ink">What should the coach call you?</span>
          <input className="input mt-2" value={value.name} onChange={(e) => set("name", e.target.value)} placeholder="First name" />
        </label>
        <label className="block">
          <span className="ml-1 text-[12px] font-semibold text-ink">Your role</span>
          <input className="input mt-2" value={value.role} onChange={(e) => set("role", e.target.value)} placeholder="e.g. Senior backend engineer" />
        </label>
        <label className="block">
          <span className="ml-1 text-[12px] font-semibold text-ink">Industry / what your company does</span>
          <input className="input mt-2" value={value.industry} onChange={(e) => set("industry", e.target.value)} placeholder="e.g. B2B SaaS consultancy" />
        </label>
        <label className="block">
          <span className="ml-1 text-[12px] font-semibold text-ink">First language</span>
          <input className="input mt-2" value={value.nativeLanguage} onChange={(e) => set("nativeLanguage", e.target.value)} placeholder="e.g. Gujarati, Hindi" />
        </label>
      </div>
      <label className="block">
        <span className="ml-1 text-[12px] font-semibold text-ink">What do you want to get better at? Be specific — the coach reads this.</span>
        <textarea
          className="input mt-2 min-h-24"
          value={value.goals}
          onChange={(e) => set("goals", e.target.value)}
          placeholder="e.g. I know what I want to say but lose structure when speaking to senior people. I want to pitch ideas to CTOs confidently and handle objections in client calls."
        />
      </label>
      <div>
        <span className="ml-1 text-[12px] font-semibold text-ink">Situations that matter most to you</span>
        <div className="mt-3 flex flex-wrap gap-2">
          {CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => toggle(c.id)}
              aria-pressed={value.priorities.includes(c.id)}
              className="chip"
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>
      <div className="max-w-xs">
        <span className="ml-1 text-[12px] font-semibold text-ink">Speech recognition accent</span>
        <Select
          className="mt-2"
          label="Speech recognition accent"
          value={value.locale}
          options={LOCALES.map((l) => ({ value: l.id, label: l.label }))}
          onChange={(v) => set("locale", v)}
        />
      </div>
    </div>
  );
}
