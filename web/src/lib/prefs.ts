import { useEffect, useState } from "react";

export interface Prefs {
  autoListen: boolean; // start recording as soon as the counterpart finishes
  showCounterpartText: boolean; // read along, or listen only (harder, more realistic)
  muted: boolean;
  rate: number;
  // Drills: count down the prep time and start the mic automatically. Off =
  // prepare as long as you need, start when you press Space.
  timedPrep: boolean;
  theme: "system" | "light" | "dark";
}

const DEFAULTS: Prefs = { autoListen: true, showCounterpartText: true, muted: false, rate: 1, theme: "system", timedPrep: true };
const KEY = "articulate.prefs";

function read(): Prefs {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
  } catch {
    return DEFAULTS;
  }
}

const listeners = new Set<(p: Prefs) => void>();
let current = read();

export function applyTheme(theme: Prefs["theme"]) {
  if (theme === "system") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
}

export function setPrefs(patch: Partial<Prefs>) {
  current = { ...current, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    /* storage unavailable — keep in memory */
  }
  applyTheme(current.theme);
  listeners.forEach((l) => l(current));
}

export function getPrefs() {
  return current;
}

export function usePrefs(): [Prefs, (p: Partial<Prefs>) => void] {
  const [p, setP] = useState(current);
  useEffect(() => {
    listeners.add(setP);
    return () => void listeners.delete(setP);
  }, []);
  return [p, setPrefs];
}
