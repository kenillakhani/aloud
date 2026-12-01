import { get, json, run } from "../db";
import type { Profile } from "../../shared/types";

const DEFAULT_PROFILE: Profile = {
  name: "",
  persona: null,
  level: null,
  role: "",
  industry: "",
  nativeLanguage: "",
  goals: "",
  priorities: [],
  locale: "en-US",
  coachNotes: "",
  focusSkill: null,
  focusReason: "",
  onboarded: false,
};

export function getProfile(): Profile {
  const row = get<{ data: string }>("SELECT data FROM profile WHERE id = 1");
  return { ...DEFAULT_PROFILE, ...(json<Partial<Profile>>(row?.data) ?? {}) };
}

export function saveProfile(patch: Partial<Profile>): Profile {
  const next = { ...getProfile(), ...patch };
  run(
    `INSERT INTO profile (id, data, updated_at) VALUES (1, ?, datetime('now'))
     ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`,
    JSON.stringify(next),
  );
  return next;
}

export function getFocusSetCount(): number {
  return get<{ n: number }>("SELECT focus_set_session_count AS n FROM profile WHERE id = 1")?.n ?? 0;
}

export function setFocusSetCount(n: number) {
  run("UPDATE profile SET focus_set_session_count = ? WHERE id = 1", n);
}
