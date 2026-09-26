import { CATEGORIES, type CategoryId } from "../../../shared/scenarios";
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
    <div className="space-y-5">
      <div className="grid sm:grid-cols-2 gap-4">
        <label className="block">
          <span className="text-sm text-ink-2">What should the coach call you?</span>
          <input className="input mt-1" value={value.name} onChange={(e) => set("name", e.target.value)} placeholder="First name" />
        </label>
        <label className="block">
          <span className="text-sm text-ink-2">Your role</span>
          <input className="input mt-1" value={value.role} onChange={(e) => set("role", e.target.value)} placeholder="e.g. Senior backend engineer" />
        </label>
        <label className="block">
          <span className="text-sm text-ink-2">Industry / what your company does</span>
          <input className="input mt-1" value={value.industry} onChange={(e) => set("industry", e.target.value)} placeholder="e.g. B2B SaaS consultancy" />
        </label>
        <label className="block">
          <span className="text-sm text-ink-2">First language</span>
          <input className="input mt-1" value={value.nativeLanguage} onChange={(e) => set("nativeLanguage", e.target.value)} placeholder="e.g. Gujarati, Hindi" />
        </label>
      </div>
      <label className="block">
        <span className="text-sm text-ink-2">What do you want to get better at? Be specific — the coach reads this.</span>
        <textarea
          className="input mt-1 min-h-24"
          value={value.goals}
          onChange={(e) => set("goals", e.target.value)}
          placeholder="e.g. I know what I want to say but lose structure when speaking to senior people. I want to pitch ideas to CTOs confidently and handle objections in client calls."
        />
      </label>
      <div>
        <span className="text-sm text-ink-2">Situations that matter most to you</span>
        <div className="mt-2 flex flex-wrap gap-2">
          {CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => toggle(c.id)}
              className={`rounded-full border px-3 py-1.5 text-sm transition-colors ${
                value.priorities.includes(c.id) ? "border-accent bg-accent-soft text-ink" : "border-line text-ink-2 hover:bg-surface-2"
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>
      <label className="block max-w-xs">
        <span className="text-sm text-ink-2">Speech recognition accent</span>
        <select className="input mt-1" value={value.locale} onChange={(e) => set("locale", e.target.value)}>
          {LOCALES.map((l) => (
            <option key={l.id} value={l.id}>
              {l.label}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
