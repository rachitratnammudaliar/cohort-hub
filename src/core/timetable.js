'use strict';
const { slotRange } = require('./periods');

/**
 * Dates are plain 'YYYY-MM-DD' strings (calendar days in the campus time zone).
 * Times are 'HH:MM'. Day of week is ISO: 1 = Monday ... 7 = Sunday.
 */

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function assertDate(d) {
  // The round trip rejects impossible days such as 2026-02-31 (JavaScript would move them to March).
  if (!DATE_RE.test(d) || Number.isNaN(Date.parse(`${d}T00:00:00Z`)) || new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) !== d) {
    throw new RangeError(`Invalid date: ${d}`);
  }
}

function isoWeekday(date) {
  assertDate(date);
  const dow = new Date(`${date}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  return dow === 0 ? 7 : dow;
}

function addDays(date, n) {
  assertDate(date);
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function mondayOf(date) {
  return addDays(date, 1 - isoWeekday(date));
}

/** Expand a template entry into its concrete time slot. */
function slotOf(entry) {
  return slotRange(entry.firstPeriod, entry.lastPeriod);
}

/**
 * Occurrences on one day: the weekly template, then exceptions applied on top,
 * then one-off extra events. Every change records what it replaced, so the UI
 * can show "was 09:00, now 18:00" instead of silently overwriting.
 *
 * Each occurrence carries `updated`: when its latest change was saved (the
 * exception's `at`), else the timetable's `updatedAt`.
 *
 * @param {object} data { template: [], exceptions: [], extras: [], updatedAt?: ISO time }
 * @param {string} date 'YYYY-MM-DD'
 */
function resolveDay(data, date) {
  const dow = isoWeekday(date);
  const out = [];

  for (const t of data.template.filter((e) => e.day === dow)) {
    const base = slotOf(t);
    const occ = {
      id: `${t.id}@${date}`,
      course: t.course,
      lecturer: t.lecturer,
      date,
      start: base.start,
      end: base.end,
      room: t.room,
      online: null,
      status: 'normal',
      note: null,
      was: null,
      source: 'timetable',
      updated: data.updatedAt || null,
    };
    const ex = (data.exceptions || []).filter((x) => x.templateId === t.id && x.date === date);
    // Later exceptions win, so a correction can be recorded after the first one.
    for (const x of ex) {
      if (x.action === 'cancel') {
        occ.was = { start: occ.start, end: occ.end, room: occ.room };
        occ.status = 'cancelled';
      } else {
        occ.was = occ.was || { start: occ.start, end: occ.end, room: occ.room };
        if (x.start) occ.start = x.start;
        if (x.end) occ.end = x.end;
        if (x.room !== undefined) occ.room = x.room;
        if (x.online !== undefined) occ.online = x.online;
        occ.status = 'changed';
      }
      occ.note = x.note || occ.note;
      occ.source = x.source || 'rep';
      occ.updated = x.at || occ.updated;
    }
    out.push(occ);
  }

  for (const x of (data.extras || []).filter((e) => e.date === date)) {
    out.push({
      id: x.id,
      course: x.course,
      lecturer: x.lecturer || null,
      date,
      start: x.start,
      end: x.end,
      room: x.room || null,
      online: x.online || null,
      status: x.status === 'cancelled' ? 'cancelled' : 'extra',
      note: x.note || null,
      was: null,
      source: x.source || 'invite',
      updated: x.at || data.updatedAt || null,
    });
  }

  return out.sort((a, b) => a.start.localeCompare(b.start));
}

/** Monday-to-Sunday view for the week containing `date`. */
function resolveWeek(data, date) {
  const monday = mondayOf(date);
  const days = [];
  for (let i = 0; i < 7; i += 1) {
    const d = addDays(monday, i);
    days.push({ date: d, weekday: i + 1, items: resolveDay(data, d) });
  }
  return { monday, days };
}

/** Next lesson that has not ended yet (cancelled ones are skipped). */
function nextUp(data, date, time, lookaheadDays = 14) {
  for (let i = 0; i <= lookaheadDays; i += 1) {
    const d = addDays(date, i);
    const hit = resolveDay(data, d).find(
      (o) => o.status !== 'cancelled' && (i > 0 || o.end > time),
    );
    if (hit) return hit;
  }
  return null;
}

module.exports = { isoWeekday, addDays, mondayOf, resolveDay, resolveWeek, nextUp, slotOf };
