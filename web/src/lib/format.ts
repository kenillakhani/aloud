import { CATEGORIES, DIFFICULTY, drillById, type Level } from "../../../shared/scenarios";

export const levelName = (l: Level) => DIFFICULTY[l].name;

export function levelKeyLabel(key: string): string {
  if (key.startsWith("drill:")) return drillById[key.slice(6) as keyof typeof drillById]?.label ?? key;
  return CATEGORIES.find((c) => c.id === key)?.label ?? key;
}

export function relativeDate(iso: string): string {
  const d = new Date(iso.includes("T") ? iso : iso.replace(" ", "T") + "Z");
  const diff = (Date.now() - d.getTime()) / 1000;
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  if (diff < 86400 * 7) return `${Math.floor(diff / 86400)}d ago`;
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export const fmtSeconds = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export function scoreTone(score: number | null | undefined): "good" | "warn" | "bad" | "none" {
  if (score === null || score === undefined) return "none";
  return score >= 7 ? "good" : score >= 5 ? "warn" : "bad";
}
