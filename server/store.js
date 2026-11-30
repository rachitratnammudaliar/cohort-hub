'use strict';
// Data store: SQLite (built into Node, no packages). One file in the server's state folder.
// Every query uses placeholders (?), so input can never change the SQL (SQL injection).
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

function openStore(dir) {
  let file = ':memory:';
  if (dir) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    file = path.join(dir, 'cohort-hub.sqlite');
  }
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS exceptions (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      template_id TEXT NOT NULL,
      date        TEXT NOT NULL,
      action      TEXT NOT NULL CHECK (action IN ('move', 'cancel')),
      room        TEXT,
      note        TEXT NOT NULL,
      at          TEXT NOT NULL,
      UNIQUE (template_id, date)
    );
    CREATE TABLE IF NOT EXISTS assignments (
      id      INTEGER PRIMARY KEY AUTOINCREMENT,
      course  TEXT NOT NULL,
      title   TEXT NOT NULL,
      due     TEXT NOT NULL,
      note    TEXT,
      at      TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS announcements (
      id    INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      body  TEXT NOT NULL,
      at    TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  `);
  const now = () => new Date().toISOString();
  const touch = () => db.prepare("INSERT INTO meta (key, value) VALUES ('updated_at', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(now());

  return {
    updatedAt() { const r = db.prepare("SELECT value FROM meta WHERE key = 'updated_at'").get(); return r ? r.value : null; },

    // --- room changes and cancellations (FR2.3) ---
    listExceptions() {
      return db.prepare('SELECT id, template_id AS templateId, date, action, room, note, at FROM exceptions ORDER BY date, id').all()
        .map((r) => ({ ...r, source: 'rep' }));
    },
    /** One entry per lesson and date: saving again replaces the earlier change. */
    setException({ templateId, date, action, room, note }) {
      db.prepare(`INSERT INTO exceptions (template_id, date, action, room, note, at) VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(template_id, date) DO UPDATE SET action = excluded.action, room = excluded.room, note = excluded.note, at = excluded.at`)
        .run(templateId, date, action, room || null, note, now());
      touch();
      return db.prepare('SELECT id FROM exceptions WHERE template_id = ? AND date = ?').get(templateId, date).id;
    },
    deleteException(id) { const r = db.prepare('DELETE FROM exceptions WHERE id = ?').run(id); if (r.changes) touch(); return r.changes > 0; },

    // --- deadlines (FR3.1) ---
    listAssignments() { return db.prepare('SELECT id, course, title, due, note FROM assignments ORDER BY due, id').all(); },
    addAssignment({ course, title, due, note }) {
      const r = db.prepare('INSERT INTO assignments (course, title, due, note, at) VALUES (?, ?, ?, ?, ?)').run(course, title, due, note || null, now());
      touch();
      return Number(r.lastInsertRowid);
    },
    deleteAssignment(id) { const r = db.prepare('DELETE FROM assignments WHERE id = ?').run(id); if (r.changes) touch(); return r.changes > 0; },

    // --- announcements (FR4.1) ---
    listAnnouncements(limit = 20) { return db.prepare('SELECT id, title, body, at FROM announcements ORDER BY id DESC LIMIT ?').all(limit); },
    addAnnouncement({ title, body }) {
      const r = db.prepare('INSERT INTO announcements (title, body, at) VALUES (?, ?, ?)').run(title, body, now());
      touch();
      return Number(r.lastInsertRowid);
    },
    deleteAnnouncement(id) { const r = db.prepare('DELETE FROM announcements WHERE id = ?').run(id); if (r.changes) touch(); return r.changes > 0; },

    close() { db.close(); },
  };
}

module.exports = { openStore };
