import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";

function safeJsonParse(value, fallback) {
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

function rowToSession(row) {
  if (!row) {
    return null;
  }

  return {
    id: row.id,
    title: row.title,
    source: row.source,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function rowToMessage(row) {
  return {
    id: row.id,
    sessionId: row.session_id,
    sessionTitle: row.session_title,
    role: row.role,
    source: row.source,
    content: row.content,
    createdAt: row.created_at,
    analysis: safeJsonParse(row.analysis_json, {})
  };
}

function formatSessionTitle(date) {
  return `Capsule ${new Intl.DateTimeFormat("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric"
  }).format(date)}`;
}

export class TimeCapsuleDatabase {
  constructor(dbPath) {
    mkdirSync(dirname(dbPath), { recursive: true });
    this.db = new DatabaseSync(dbPath);
    this.initialize();
  }

  initialize() {
    this.db.exec(`
      PRAGMA foreign_keys = ON;

      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        source TEXT NOT NULL DEFAULT 'live',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS messages (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        role TEXT NOT NULL,
        source TEXT NOT NULL DEFAULT 'live',
        content TEXT NOT NULL,
        created_at TEXT NOT NULL,
        analysis_json TEXT NOT NULL,
        FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS signals (
        id TEXT PRIMARY KEY,
        message_id TEXT NOT NULL,
        signal_type TEXT NOT NULL,
        signal_value TEXT NOT NULL,
        weight REAL NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        FOREIGN KEY (message_id) REFERENCES messages(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS profile_snapshots (
        id TEXT PRIMARY KEY,
        created_at TEXT NOT NULL,
        message_count INTEGER NOT NULL,
        conversation_count INTEGER NOT NULL,
        glow_level INTEGER NOT NULL,
        communication_match_score INTEGER NOT NULL,
        growth_rate INTEGER NOT NULL,
        snapshot_json TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_messages_created_at ON messages(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_messages_session_created ON messages(session_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_signals_lookup ON signals(signal_type, signal_value);
    `);
  }

  close() {
    this.db.close();
  }

  getConversationCount() {
    return this.db.prepare("SELECT COUNT(*) AS count FROM sessions").get().count || 0;
  }

  getSession(sessionId) {
    return rowToSession(this.db.prepare("SELECT * FROM sessions WHERE id = ?").get(sessionId));
  }

  getOrCreateTodaySession(referenceDate = new Date()) {
    const dayKey = referenceDate.toISOString().slice(0, 10);
    const existing = this.db
      .prepare(
        "SELECT * FROM sessions WHERE source = 'live' AND substr(created_at, 1, 10) = ? ORDER BY created_at DESC LIMIT 1"
      )
      .get(dayKey);

    if (existing) {
      return rowToSession(existing);
    }

    const now = referenceDate.toISOString();
    const session = {
      id: randomUUID(),
      title: formatSessionTitle(referenceDate),
      source: "live",
      createdAt: now,
      updatedAt: now
    };

    this.db
      .prepare("INSERT INTO sessions (id, title, source, created_at, updated_at) VALUES (?, ?, ?, ?, ?)")
      .run(session.id, session.title, session.source, session.createdAt, session.updatedAt);

    return session;
  }

  touchSession(sessionId, timestamp) {
    this.db.prepare("UPDATE sessions SET updated_at = ? WHERE id = ?").run(timestamp, sessionId);
  }

  addMessage({ sessionId, role, source = "live", content, analysis = {} }) {
    const id = randomUUID();
    const createdAt = new Date().toISOString();

    this.db
      .prepare(
        "INSERT INTO messages (id, session_id, role, source, content, created_at, analysis_json) VALUES (?, ?, ?, ?, ?, ?, ?)"
      )
      .run(id, sessionId, role, source, content, createdAt, JSON.stringify(analysis));

    this.touchSession(sessionId, createdAt);

    if (role === "user" || source === "import") {
      const insertSignal = this.db.prepare(
        "INSERT INTO signals (id, message_id, signal_type, signal_value, weight, created_at) VALUES (?, ?, ?, ?, ?, ?)"
      );

      for (const signal of analysis.signalList || []) {
        insertSignal.run(randomUUID(), id, signal.type, signal.value, signal.weight || 1, createdAt);
      }
    }

    return {
      id,
      sessionId,
      role,
      source,
      content,
      createdAt,
      analysis
    };
  }

  getUserMessages() {
    const rows = this.db
      .prepare(
        `
          SELECT m.*, s.title AS session_title
          FROM messages m
          JOIN sessions s ON s.id = m.session_id
          WHERE m.role = 'user'
          ORDER BY m.created_at ASC
        `
      )
      .all();

    return rows.map(rowToMessage);
  }

  getTranscript(limit = 60) {
    const rows = this.db
      .prepare(
        `
          SELECT m.*, s.title AS session_title
          FROM messages m
          JOIN sessions s ON s.id = m.session_id
          ORDER BY m.created_at DESC
          LIMIT ?
        `
      )
      .all(limit);

    return rows.reverse().map(rowToMessage);
  }

  searchMemories(query = "", limit = 60) {
    let rows;

    if (query.trim()) {
      const needle = `%${query.trim().toLowerCase()}%`;
      rows = this.db
        .prepare(
          `
            SELECT DISTINCT m.*, s.title AS session_title
            FROM messages m
            JOIN sessions s ON s.id = m.session_id
            LEFT JOIN signals sg ON sg.message_id = m.id
            WHERE LOWER(m.content) LIKE ? OR LOWER(sg.signal_value) LIKE ?
            ORDER BY m.created_at DESC
            LIMIT ?
          `
        )
        .all(needle, needle, limit);
    } else {
      rows = this.db
        .prepare(
          `
            SELECT m.*, s.title AS session_title
            FROM messages m
            JOIN sessions s ON s.id = m.session_id
            ORDER BY m.created_at DESC
            LIMIT ?
          `
        )
        .all(limit);
    }

    return rows.map(rowToMessage);
  }

  storeProfileSnapshot(profile) {
    const createdAt = new Date().toISOString();
    this.db
      .prepare(
        `
          INSERT INTO profile_snapshots (
            id,
            created_at,
            message_count,
            conversation_count,
            glow_level,
            communication_match_score,
            growth_rate,
            snapshot_json
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `
      )
      .run(
        randomUUID(),
        createdAt,
        profile.messageCount,
        profile.conversationCount,
        profile.glowLevel,
        profile.communicationMatchScore,
        profile.growthRate,
        JSON.stringify(profile)
      );
  }
}
