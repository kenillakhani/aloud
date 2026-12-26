import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { config } from "./config";

fs.mkdirSync(config.dataDir, { recursive: true });

export const db = new DatabaseSync(process.env.COACH_DB ?? path.join(config.dataDir, "coach.db"));
db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");

db.exec(`
CREATE TABLE IF NOT EXISTS profile (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  data TEXT NOT NULL,
  focus_set_session_count INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  mode TEXT NOT NULL,
  category TEXT,
  scenario_id TEXT,
  drill_type TEXT,
  difficulty INTEGER NOT NULL,
  title TEXT NOT NULL,
  brief TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  parent_id TEXT,
  workout_item TEXT,
  overall_score REAL,
  analysis TEXT,
  retry_eval TEXT,
  metrics TEXT,
  level_change TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT
);
CREATE INDEX IF NOT EXISTS sessions_created ON sessions(created_at);
CREATE TABLE IF NOT EXISTS turns (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  idx INTEGER NOT NULL,
  role TEXT NOT NULL,
  text TEXT NOT NULL,
  metrics TEXT,
  stt_source TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(session_id, idx)
);
CREATE TABLE IF NOT EXISTS skill_ratings (
  skill TEXT PRIMARY KEY,
  rating REAL NOT NULL,
  reps INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS skill_scores (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  skill TEXT NOT NULL,
  score REAL NOT NULL,
  difficulty INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS weakness_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  tag TEXT NOT NULL,
  skill TEXT NOT NULL,
  severity TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS levels (
  key TEXT PRIMARY KEY,
  level INTEGER NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS phrases (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  phrase TEXT NOT NULL UNIQUE,
  use_when TEXT NOT NULL,
  session_id TEXT,
  practiced INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- The learning plan (one target at a time). Stored as JSON; one plan is current.
CREATE TABLE IF NOT EXISTS plans (
  id TEXT PRIMARY KEY,
  data TEXT NOT NULL,
  current INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- Every focused practice rep: a line said, a short answer, a drill or conversation on a target.
CREATE TABLE IF NOT EXISTS reps (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  plan_id TEXT NOT NULL,
  target_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  prompt TEXT NOT NULL DEFAULT '',
  said TEXT NOT NULL DEFAULT '',
  passed INTEGER NOT NULL,
  result TEXT,
  session_id TEXT,
  day TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS reps_target ON reps(plan_id, target_id);
-- Corrected sentences from feedback ("say this instead of this"), to practise out loud.
CREATE TABLE IF NOT EXISTS lines (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  wrong TEXT NOT NULL,
  right TEXT NOT NULL,
  why TEXT NOT NULL DEFAULT '',
  session_id TEXT,
  said_right INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(wrong, right)
);
-- Sentence workshops: one answer broken into pieces, each with the move that makes it stronger.
CREATE TABLE IF NOT EXISTS workshops (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  turn_idx INTEGER NOT NULL,
  data TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(session_id, turn_idx)
);
CREATE TABLE IF NOT EXISTS workouts (
  date TEXT PRIMARY KEY,
  plan TEXT NOT NULL
);
`);

// Columns added after the first release. CREATE TABLE IF NOT EXISTS won't add
// them to an existing database, so add any that are missing.
function addColumn(table: string, column: string, definition: string) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
  if (!cols.some((c) => c.name === column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
}
addColumn("turns", "audio", "TEXT"); // path of the recording under data/audio, relative
addColumn("sessions", "listened_at", "TEXT"); // when they listened back to their recordings
addColumn("lines", "target_id", "TEXT");
addColumn("sessions", "game_tape", "TEXT"); // conversation-level coaching (JSON)
addColumn("turns", "coaching", "TEXT"); // live coaching given right after this answer (JSON) // the plan target a practice line belongs to, if any

type Row = Record<string, unknown>;

export function all<T = Row>(sql: string, ...params: (string | number | null)[]): T[] {
  return db.prepare(sql).all(...params) as T[];
}
export function get<T = Row>(sql: string, ...params: (string | number | null)[]): T | undefined {
  return db.prepare(sql).get(...params) as T | undefined;
}
export function run(sql: string, ...params: (string | number | null)[]) {
  return db.prepare(sql).run(...params);
}
export function tx<T>(fn: () => T): T {
  db.exec("BEGIN");
  try {
    const out = fn();
    db.exec("COMMIT");
    return out;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}

export const json = <T>(s: unknown): T | null => (typeof s === "string" && s ? (JSON.parse(s) as T) : null);
