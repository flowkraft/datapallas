import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { eq } from "drizzle-orm";
import * as schema from "./schema";
import path from "path";
import fs from "fs";

// Database file path - in data folder
const DATA_DIR = path.join(process.cwd(), "data");
const DB_PATH = path.join(DATA_DIR, "ai-crew.db");

// Lazy-initialized — no DB operations at import time (safe for `npm run build`)
let _sqlite: InstanceType<typeof Database> | null = null;
let _db: ReturnType<typeof drizzle> | null = null;
let _initialized = false;

/**
 * Lazy DB accessor — opens the connection and seeds defaults on first call.
 * This ensures zero side-effects at module import time so `npm run build`
 * never touches the database.
 */
function ensureDb() {
  if (_initialized) return { sqlite: _sqlite!, db: _db! };

  // Create data directory
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  // Open connection
  _sqlite = new Database(DB_PATH);
  _sqlite.pragma("journal_mode = WAL");
  _db = drizzle(_sqlite, { schema });

  // Create tables (idempotent)
  _sqlite.exec(`
    CREATE TABLE IF NOT EXISTS config (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      description TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `);

  _sqlite.exec(`
    CREATE TABLE IF NOT EXISTS canvases (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT,
      connection_id TEXT,
      state TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `);

  // The calls and meetings (src/services/voice/history.ts): their log, one row per event, and per room its title, minutes and todo list
  _sqlite.exec(`
    CREATE TABLE IF NOT EXISTS voice_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      room TEXT NOT NULL,
      ts INTEGER NOT NULL,
      type TEXT NOT NULL,
      agent TEXT NOT NULL,
      data TEXT NOT NULL
    )
  `);
  _sqlite.exec(`CREATE INDEX IF NOT EXISTS voice_log_room ON voice_log (room, id)`);
  _sqlite.exec(`
    CREATE TABLE IF NOT EXISTS voice_room (
      room TEXT PRIMARY KEY,
      data TEXT NOT NULL
    )
  `);
  // The sensitive-data pad went in 16.7.5 (with the db-query skill): a call's or meeting's pad and private values, kept by an older
  // install, go from the History (a no-op once none is left)
  _sqlite.exec(`UPDATE voice_room SET data = json_remove(data, '$.pad', '$.values')
    WHERE json_valid(data) AND (json_type(data, '$.pad') IS NOT NULL OR json_type(data, '$.values') IS NOT NULL)`);

  // The feedback on messages (src/services/feedback/feedback.ts): reactions and WhisperJunk marks per chat or room, the user's corrections of
  // their own messages, and what each agent is told at its next turn
  _sqlite.exec(`
    CREATE TABLE IF NOT EXISTS feedback_mark (scope TEXT NOT NULL, ref TEXT NOT NULL, data TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (scope, ref));
    CREATE TABLE IF NOT EXISTS feedback_edit (scope TEXT NOT NULL, key TEXT NOT NULL, data TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (scope, key));
    CREATE TABLE IF NOT EXISTS feedback_pending (id INTEGER PRIMARY KEY AUTOINCREMENT, agent TEXT NOT NULL, data TEXT NOT NULL, at INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS feedback_pending_agent ON feedback_pending (agent, id);
  `);
  // Actions (src/services/agent-actions/actions.ts): one send of actions to several agents, and each agent's row of it
  _sqlite.exec(`
    CREATE TABLE IF NOT EXISTS action_batch (id TEXT PRIMARY KEY, at INTEGER NOT NULL, data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS action_row (batch TEXT NOT NULL, agent TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY (batch, agent));
  `);
  // The agents' messages to each other (src/services/a2a/a2a.ts): one row per exchange, its request and its answer
  _sqlite.exec(`
    CREATE TABLE IF NOT EXISTS a2a_message (id TEXT PRIMARY KEY, at INTEGER NOT NULL, from_agent TEXT NOT NULL, to_agent TEXT NOT NULL, status TEXT NOT NULL, data TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS a2a_message_at ON a2a_message (at);
  `);
  _sqlite.pragma("busy_timeout = 5000");

  // Seed defaults (INSERT OR IGNORE — atomic, no race condition)
  const now = new Date().toISOString();
  for (const [key, data] of Object.entries(schema.DEFAULT_CONFIG)) {
    _sqlite.prepare(
      "INSERT OR IGNORE INTO config (key, value, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?)"
    ).run(key, data.value, data.description, now, now);
  }

  _initialized = true;
  return { sqlite: _sqlite, db: _db };
}

/**
 * Get a config value by key.
 * Falls back to DEFAULT_CONFIG if the key isn't in the DB.
 */
export function getConfig(key: string): string | null {
  const { db } = ensureDb();
  const result = db.select().from(schema.config).where(eq(schema.config.key, key)).get();
  if (result) return result.value;

  // Fallback to compiled defaults
  const def = schema.DEFAULT_CONFIG[key as keyof typeof schema.DEFAULT_CONFIG];
  return def?.value ?? null;
}

/**
 * Set a config value
 */
export function setConfig(key: string, value: string, description?: string): void {
  const { db } = ensureDb();
  const now = new Date().toISOString();
  const existing = db.select().from(schema.config).where(eq(schema.config.key, key)).get();

  if (existing) {
    db.update(schema.config)
      .set({ value, updatedAt: now })
      .where(eq(schema.config.key, key))
      .run();
  } else {
    db.insert(schema.config)
      .values({ key, value, description: description ?? null, createdAt: now, updatedAt: now })
      .run();
  }
}

/**
 * Get all config entries (DB rows merged with any unseeded defaults)
 */
export function getAllConfig(): schema.Config[] {
  const { db } = ensureDb();
  const rows = db.select().from(schema.config).all();

  // Merge: if a DEFAULT_CONFIG key is missing from DB, include it
  const dbKeys = new Set(rows.map((r) => r.key));
  const now = new Date().toISOString();
  for (const [key, data] of Object.entries(schema.DEFAULT_CONFIG)) {
    if (!dbKeys.has(key)) {
      rows.push({
        key,
        value: data.value,
        description: data.description,
        createdAt: now,
        updatedAt: now,
      });
    }
  }

  return rows;
}

// --- Canvas CRUD ---

export function getAllCanvases(): schema.Canvas[] {
  const { db } = ensureDb();
  return db.select().from(schema.canvases).all();
}

export function getCanvas(id: string): schema.Canvas | undefined {
  const { db } = ensureDb();
  return db.select().from(schema.canvases).where(eq(schema.canvases.id, id)).get();
}

export function createCanvas(canvas: schema.NewCanvas): schema.Canvas {
  const { db } = ensureDb();
  db.insert(schema.canvases).values(canvas).run();
  return db.select().from(schema.canvases).where(eq(schema.canvases.id, canvas.id)).get()!;
}

export function updateCanvas(id: string, data: Partial<Pick<schema.Canvas, 'name' | 'description' | 'connectionId' | 'state'>>): schema.Canvas | undefined {
  const { db } = ensureDb();
  const now = new Date().toISOString();
  db.update(schema.canvases)
    .set({ ...data, updatedAt: now })
    .where(eq(schema.canvases.id, id))
    .run();
  return db.select().from(schema.canvases).where(eq(schema.canvases.id, id)).get();
}

export function deleteCanvas(id: string): void {
  const { db } = ensureDb();
  db.delete(schema.canvases).where(eq(schema.canvases.id, id)).run();
}

// --- Calls and meetings (src/services/voice/history.ts) ---

export type VoiceLogRow = { ts: number; type: string; agent: string; data: string };

export function appendVoiceLog(room: string, ts: number, type: string, agent: string, data: string): void {
  ensureDb().sqlite.prepare("INSERT INTO voice_log (room, ts, type, agent, data) VALUES (?, ?, ?, ?, ?)").run(room, ts, type, agent, data);
}

/** The log of one room, oldest first. */
export function voiceLogOf(room: string): VoiceLogRow[] {
  return ensureDb().sqlite.prepare("SELECT ts, type, agent, data FROM voice_log WHERE room = ? ORDER BY id").all(room) as VoiceLogRow[];
}

/** Every room with a log: its first and last moment, newest first. */
export function voiceLogRooms(): { room: string; first: number; last: number }[] {
  return ensureDb().sqlite.prepare("SELECT room, MIN(ts) AS first, MAX(ts) AS last FROM voice_log GROUP BY room ORDER BY last DESC").all() as { room: string; first: number; last: number }[];
}

export function getVoiceRoom(room: string): string | null {
  const r = ensureDb().sqlite.prepare("SELECT data FROM voice_room WHERE room = ?").get(room) as { data: string } | undefined;
  return r?.data ?? null;
}

export function setVoiceRoom(room: string, data: string): void {
  ensureDb().sqlite.prepare("INSERT INTO voice_room (room, data) VALUES (?, ?) ON CONFLICT(room) DO UPDATE SET data = excluded.data").run(room, data);
}

/** Removes the rooms named (all of them without a list): their log, title, minutes, todo list and feedback marks. How many rooms were removed. */
export function deleteVoiceRooms(rooms?: string[]): number {
  const { sqlite } = ensureDb();
  if (!rooms) {
    const n = (sqlite.prepare("SELECT COUNT(*) AS n FROM (SELECT room FROM voice_log UNION SELECT room FROM voice_room)").get() as { n: number }).n;
    sqlite.exec("DELETE FROM voice_log; DELETE FROM voice_room; DELETE FROM feedback_mark WHERE scope LIKE 'room:%';");
    return n;
  }
  const del = sqlite.transaction((list: string[]) => { for (const r of list) { sqlite.prepare("DELETE FROM voice_log WHERE room = ?").run(r); sqlite.prepare("DELETE FROM voice_room WHERE room = ?").run(r); sqlite.prepare("DELETE FROM feedback_mark WHERE scope = ?").run(`room:${r}`); } });
  del(rooms);
  return rooms.length;
}

// --- Plain statements, for the services that keep their own small tables (feedback, Actions, agent-to-agent messages) ---

type Param = string | number | null;
export const dbRun = (sql: string, ...params: Param[]) => ensureDb().sqlite.prepare(sql).run(...params);
export const dbGet = <T>(sql: string, ...params: Param[]) => ensureDb().sqlite.prepare(sql).get(...params) as T | undefined;
export const dbAll = <T>(sql: string, ...params: Param[]) => ensureDb().sqlite.prepare(sql).all(...params) as T[];
/** `fn` in one transaction: all of it or nothing. */
export const dbTx = <T>(fn: () => T): T => ensureDb().sqlite.transaction(fn)();

// Export db path for debugging
export const DATABASE_PATH = DB_PATH;
