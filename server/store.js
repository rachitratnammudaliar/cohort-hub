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
    CREATE TABLE IF NOT EXISTS users (
      id       INTEGER PRIMARY KEY AUTOINCREMENT,
      email    TEXT NOT NULL UNIQUE,
      name     TEXT NOT NULL,
      role     TEXT NOT NULL CHECK (role IN ('student', 'lecturer')),
      hash     TEXT NOT NULL,
      status   TEXT NOT NULL CHECK (status IN ('pending', 'active', 'rejected', 'disabled')),
      courses  TEXT NOT NULL DEFAULT '[]',
      at       TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS done (
      user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      assignment_id INTEGER NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
      at            TEXT NOT NULL,
      PRIMARY KEY (user_id, assignment_id)
    );
  `);
  // Older databases: add the new columns once.
  const addColumn = (table, column, def) => {
    if (!db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${def}`);
  };
  addColumn('assignments', 'created_by', 'INTEGER');   // NULL = added by the admin
  addColumn('announcements', 'course', 'TEXT');
  addColumn('announcements', 'author', 'TEXT');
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
    getAssignment(id) { return db.prepare('SELECT id, course, title, due, note, created_by AS createdBy FROM assignments WHERE id = ?').get(id) || null; },
    addAssignment({ course, title, due, note, createdBy }) {
      const r = db.prepare('INSERT INTO assignments (course, title, due, note, at, created_by) VALUES (?, ?, ?, ?, ?, ?)').run(course, title, due, note || null, now(), createdBy ?? null);
      touch();
      return Number(r.lastInsertRowid);
    },
    deleteAssignment(id) { const r = db.prepare('DELETE FROM assignments WHERE id = ?').run(id); if (r.changes) touch(); return r.changes > 0; },

    // --- announcements (FR4.1) ---
    listAnnouncements(limit = 20) { return db.prepare('SELECT id, title, body, at, course, author FROM announcements ORDER BY id DESC LIMIT ?').all(limit); },
    getAnnouncement(id) { return db.prepare('SELECT id, course FROM announcements WHERE id = ?').get(id) || null; },
    addAnnouncement({ title, body, course, author }) {
      const r = db.prepare('INSERT INTO announcements (title, body, at, course, author) VALUES (?, ?, ?, ?, ?)').run(title, body, now(), course || null, author || null);
      touch();
      return Number(r.lastInsertRowid);
    },
    deleteAnnouncement(id) { const r = db.prepare('DELETE FROM announcements WHERE id = ?').run(id); if (r.changes) touch(); return r.changes > 0; },

    // --- accounts (FR1.1, FR1.2) ---
    /** Returns the new id, or null when the e-mail address is already registered. */
    createUser({ email, name, role, hash }) {
      try {
        const r = db.prepare("INSERT INTO users (email, name, role, hash, status, courses, at) VALUES (?, ?, ?, ?, 'pending', '[]', ?)").run(email, name, role, hash, now());
        return Number(r.lastInsertRowid);
      } catch (e) { if (/UNIQUE/i.test(String(e.message))) return null; throw e; }
    },
    userByEmail(email) { const r = db.prepare('SELECT id, email, name, role, hash, status, courses FROM users WHERE email = ?').get(email); return r ? { ...r, courses: JSON.parse(r.courses) } : null; },
    userById(id) { const r = db.prepare('SELECT id, email, name, role, status, courses FROM users WHERE id = ?').get(id); return r ? { ...r, courses: JSON.parse(r.courses) } : null; },
    listUsers() { return db.prepare('SELECT id, email, name, role, status, courses, at FROM users ORDER BY (status = \'pending\') DESC, id DESC').all().map((r) => ({ ...r, courses: JSON.parse(r.courses) })); },
    countPending() { return db.prepare("SELECT COUNT(*) AS n FROM users WHERE status = 'pending'").get().n; },
    setUserStatus(id, status, courses) {
      const r = courses === undefined
        ? db.prepare('UPDATE users SET status = ? WHERE id = ?').run(status, id)
        : db.prepare('UPDATE users SET status = ?, courses = ? WHERE id = ?').run(status, JSON.stringify(courses), id);
      return r.changes > 0;
    },
    deleteUser(id) { return db.prepare('DELETE FROM users WHERE id = ?').run(id).changes > 0; },

    // --- "mark as done" for students (FR3.4) ---
    setDone(userId, assignmentId, isDone) {
      if (isDone) db.prepare('INSERT OR IGNORE INTO done (user_id, assignment_id, at) VALUES (?, ?, ?)').run(userId, assignmentId, now());
      else db.prepare('DELETE FROM done WHERE user_id = ? AND assignment_id = ?').run(userId, assignmentId);
    },
    listDone(userId) { return db.prepare('SELECT assignment_id AS id FROM done WHERE user_id = ?').all(userId).map((r) => r.id); },

    close() { db.close(); },
  };
}

module.exports = { openStore };
