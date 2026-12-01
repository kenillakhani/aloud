import { ChartCandlestick, ChevronDown, CodeXml, Gavel, Handshake, Scale, Sparkles, type LucideIcon } from "lucide-react";
import { CATEGORIES, type CategoryId } from "../../../shared/scenarios";
import { PERSONAS, personaById, type PersonaId } from "../../../shared/personas";
import { LEVELS } from "../../../shared/plan";
import { Select } from "./Select";
import type { Profile } from "../../../shared/types";

export const LOCALES = [
  { id: "en-US", label: "English (US)" },
  { id: "en-GB", label: "English (UK)" },
  { id: "en-IN", label: "English (India)" },
  { id: "en-AU", label: "English (Australia)" },
];

const ICONS: Record<PersonaId, LucideIcon> = { engineer: CodeXml, sales: Handshake, negotiator: Scale, closer: Gavel, trader: ChartCandlestick, other: Sparkles };

const sameSet = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x) => b.includes(x));

export function ProfileForm({ value, onChange, detailsOpen = false }: { value: Profile; onChange: (p: Profile) => void; detailsOpen?: boolean }) {
  const set = <K extends keyof Profile>(k: K, v: Profile[K]) => onChange({ ...value, [k]: v });
  const toggle = (id: CategoryId) =>
    set("priorities", value.priorities.includes(id) ? value.priorities.filter((p) => p !== id) : [...value.priorities, id]);

  // Picking a persona fills in the role and situations, unless they've been customised.
  const pick = (id: PersonaId) => {
    const prev = value.persona ? personaById[value.persona] : null;
    const next = personaById[id];
    const roleIsDefault = !value.role.trim() || value.role === prev?.role;
    const prioritiesAreDefault = !value.priorities.length || sameSet(value.priorities, prev?.categories ?? []);
    onChange({
      ...value,
      persona: id,
      role: roleIsDefault ? next.role : value.role,
      priorities: prioritiesAreDefault ? [...next.categories] : value.priorities,
    });
  };
  const isOther = value.persona === "other";

  return (
    <div className="space-y-8">
      <fieldset>
        <legend className="ml-1 text-[12px] font-semibold text-ink">Who are you training to become?</legend>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {PERSONAS.map((p) => {
            const Icon = ICONS[p.id];
            const on = value.persona === p.id;
            return (
              <button
                key={p.id}
                type="button"
                aria-pressed={on}
                onClick={() => pick(p.id)}
                className={`group flex flex-col rounded-[20px] border p-5 text-left transition-colors duration-300 ${
                  on ? "border-ink bg-ink text-white" : "border-line bg-white text-ink hover:bg-bg"
                }`}
              >
                <span
                  className={`flex size-9 items-center justify-center rounded-full transition-colors duration-300 ${on ? "bg-white/15 text-white" : "bg-bg text-ink group-hover:bg-white"}`}
                >
                  <Icon className="size-4" />
                </span>
                <span className="mt-4 font-display text-[16px] font-semibold tracking-[-0.4px]">{p.label}</span>
                <span className={`text-[12px] ${on ? "text-white/60" : "text-muted"}`}>{p.archetype}</span>
                <span className={`mt-2 ${on ? "text-white/80" : "text-ink-2"}`}>{p.tagline}</span>
              </button>
            );
          })}
        </div>
      </fieldset>

      <fieldset>
        <legend className="ml-1 text-[12px] font-semibold text-ink">Where are you now?</legend>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          {LEVELS.map((l) => {
            const on = value.level === l.id;
            return (
              <button
                key={l.id}
                type="button"
                aria-pressed={on}
                onClick={() => set("level", on ? null : l.id)}
                className={`rounded-[20px] border p-4 text-left transition-colors duration-300 ${on ? "border-ink bg-ink text-white" : "border-line bg-white text-ink hover:bg-bg"}`}
              >
                <span className="font-display text-[16px] font-semibold tracking-[-0.4px]">{l.label}</span>
                <span className={`mt-1 block text-[12px] ${on ? "text-white/70" : "text-muted"}`}>{l.blurb}</span>
              </button>
            );
          })}
        </div>
        <p className="ml-1 mt-2 text-[12px] text-muted">
          {value.level ? "Beginners get simpler counterparts, shorter feedback and foundation targets first." : "Not set: the coach estimates it from your sessions."}
        </p>
      </fieldset>

      <div className="grid gap-5 sm:grid-cols-2">
        <label className="block">
          <span className="ml-1 text-[12px] font-semibold text-ink">What should the coach call you?</span>
          <input className="input mt-2" value={value.name} onChange={(e) => set("name", e.target.value)} placeholder="First name" />
        </label>
        {isOther && (
          <label className="block">
            <span className="ml-1 text-[12px] font-semibold text-ink">Your role</span>
            <input className="input mt-2" value={value.role} onChange={(e) => set("role", e.target.value)} placeholder="e.g. Product manager, consultant, founder" />
          </label>
        )}
      </div>
      {isOther && <GoalsField value={value.goals} onChange={(v) => set("goals", v)} />}

      <details className="group border-t border-line pt-6" open={detailsOpen}>
        <summary className="flex cursor-pointer list-none items-center gap-2 font-semibold text-ink">
          Fine-tune (optional)
          <ChevronDown className="size-4 transition-transform duration-300 group-open:rotate-180" />
          <span className="ml-1 font-normal text-muted">Role, industry, goals, accent</span>
        </summary>
        <div className="mt-6 space-y-6">
          <div className="grid gap-5 sm:grid-cols-2">
            {!isOther && (
              <label className="block">
                <span className="ml-1 text-[12px] font-semibold text-ink">Your role</span>
                <input className="input mt-2" value={value.role} onChange={(e) => set("role", e.target.value)} placeholder="e.g. Senior backend engineer" />
              </label>
            )}
            <label className="block">
              <span className="ml-1 text-[12px] font-semibold text-ink">Industry / what your company does</span>
              <input className="input mt-2" value={value.industry} onChange={(e) => set("industry", e.target.value)} placeholder="e.g. B2B SaaS, private wealth, litigation" />
            </label>
            <label className="block">
              <span className="ml-1 text-[12px] font-semibold text-ink">First language</span>
              <input className="input mt-2" value={value.nativeLanguage} onChange={(e) => set("nativeLanguage", e.target.value)} placeholder="e.g. Gujarati, Hindi" />
            </label>
            <div>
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
          {!isOther && <GoalsField value={value.goals} onChange={(v) => set("goals", v)} />}
          <div>
            <span className="ml-1 text-[12px] font-semibold text-ink">Situations that matter most to you</span>
            <div className="mt-3 flex flex-wrap gap-2">
              {CATEGORIES.map((c) => (
                <button key={c.id} type="button" onClick={() => toggle(c.id)} aria-pressed={value.priorities.includes(c.id)} className="chip">
                  {c.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </details>
    </div>
  );
}

function GoalsField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <label className="block">
      <span className="ml-1 text-[12px] font-semibold text-ink">Anything specific you want to get better at? The coach reads this.</span>
      <textarea
        className="input mt-2 min-h-24"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="e.g. I know what I want to say but lose structure with senior people. I want to stay calm when someone pushes back hard."
      />
    </label>
  );
}
