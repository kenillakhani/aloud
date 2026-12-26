import { Link } from "react-router";
import { readVoice, type VoiceMetrics } from "../../../shared/voice";

const DOT = { good: "bg-good", ok: "bg-ink-2", work: "bg-bad" } as const;

/** How the voice sounded, measured from the audio: volume, endings, melody, pauses, clarity. */
export function VoiceCard({ voice }: { voice: VoiceMetrics | null | undefined }) {
  const readings = readVoice(voice);
  if (!readings.length) return null;
  const worst = readings.find((r) => r.band === "work") ?? readings.find((r) => r.band === "ok");
  return (
    <div className="card overflow-hidden">
      {/* Columns follow the number of readings so no cell is left empty. */}
      <div className={`grid gap-px bg-line ${{ 1: "", 2: "sm:grid-cols-2", 3: "sm:grid-cols-3", 4: "sm:grid-cols-2 lg:grid-cols-4" }[readings.length] ?? "sm:grid-cols-3"}`}>
        {readings.map((r) => (
          <div key={r.key} className="bg-white p-5">
            <div className="flex items-center gap-2 text-[12px] text-muted">
              <span className={`size-2 rounded-full ${DOT[r.band]}`} aria-hidden /> {r.label}
            </div>
            <div className="mt-1 font-display text-[16px] font-semibold tracking-[-0.4px] text-ink">{r.verdict}</div>
            <div className="text-[12px] tabular-nums text-muted">{r.value}</div>
          </div>
        ))}
      </div>
      {worst && (
        <div className="flex flex-wrap items-center gap-3 border-t border-line bg-bg px-5 py-4">
          <span className="flex-1">
            <span className="font-semibold text-ink">Try this: </span>
            <span className="text-ink-2">{worst.tip}</span>
          </span>
          <Link to="/voice" className="btn btn-ghost btn-sm">
            Train it in the voice gym
          </Link>
        </div>
      )}
    </div>
  );
}
