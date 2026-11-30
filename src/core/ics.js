'use strict';
const { slotOf, resolveDay } = require('./timetable');

/**
 * Minimal iCalendar reader for lecturer invitations (Google Calendar sends an
 * invite.ics with every invite and every update).
 *
 * Privacy: only event facts are kept (what, when, where, online link, status).
 * ATTENDEE and ORGANIZER lines, which hold names and e-mail addresses of
 * classmates, are never read into the result.
 */

function unfold(text) {
  return text.replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '').split('\n');
}

function unescapeText(v) {
  return v.replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1');
}

function parseLine(line) {
  const i = line.indexOf(':');
  if (i < 0) return null;
  const head = line.slice(0, i);
  const value = line.slice(i + 1);
  const [name, ...rawParams] = head.split(';');
  const params = {};
  for (const p of rawParams) {
    const [k, v] = p.split('=');
    if (k) params[k.toUpperCase()] = (v || '').replace(/^"|"$/g, '');
  }
  return { name: name.toUpperCase(), params, value };
}

/** Wall-clock parts of a UTC instant in a given IANA zone. */
function localParts(ms, tz) {
  const f = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz, hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  });
  const p = Object.fromEntries(f.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}

function wallToUtcMs(y, mo, d, h, mi, tz) {
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  const asLocal = (ms) => {
    const l = localParts(ms, tz);
    return Date.parse(`${l.date}T${l.time}:00Z`);
  };
  let utc = guess - (asLocal(guess) - guess);
  utc = guess - (asLocal(utc) - utc); // second pass settles DST edges
  return utc;
}

/** Parse DTSTART/DTEND/DTSTAMP to UTC milliseconds. */
function parseDate(value, params, defaultTz) {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?)?(Z)?$/.exec(value);
  if (!m) throw new Error(`Unreadable date: ${value}`);
  const [, y, mo, d, h = '0', mi = '0', , z] = m;
  if (z) return Date.UTC(+y, +mo - 1, +d, +h, +mi);
  return wallToUtcMs(+y, +mo, +d, +h, +mi, params.TZID || defaultTz);
}

/**
 * @param {string} text contents of an .ics file
 * @param {string} tz campus time zone, used for floating times
 * @returns {Array} events: { uid, sequence, method, status, summary, startMs, endMs,
 *                            stampMs, location, url, description }
 */
function parseIcs(text, tz = 'Europe/Vilnius') {
  const lines = unfold(String(text));
  let method = 'PUBLISH';
  let cur = null;
  const events = [];
  const rejected = []; // events that could not be read; the rest of the file is still used

  for (const raw of lines) {
    const line = raw.trimEnd();
    if (line === 'BEGIN:VEVENT') { cur = {}; continue; }
    if (line === 'END:VEVENT') {
      if (cur && cur.error) {
        rejected.push({ uid: cur.uid || null, reason: cur.error });
      } else if (cur && cur.uid && cur.start != null) {
        events.push({
          uid: cur.uid,
          sequence: cur.sequence || 0,
          method,
          status: (cur.status || 'CONFIRMED').toUpperCase(),
          summary: cur.summary || '',
          startMs: cur.start,
          endMs: cur.end != null ? cur.end : cur.start + 60 * 60 * 1000,
          stampMs: cur.stamp || 0,
          location: cur.location || '',
          url: cur.url || '',
          description: cur.description || '',
        });
      }
      cur = null;
      continue;
    }
    const prop = parseLine(line);
    if (!prop) continue;
    if (!cur) {
      if (prop.name === 'METHOD') method = prop.value.toUpperCase();
      continue;
    }
    try {
    switch (prop.name) {
      case 'UID': cur.uid = prop.value; break;
      case 'SEQUENCE': cur.sequence = parseInt(prop.value, 10) || 0; break;
      case 'STATUS': cur.status = prop.value; break;
      case 'SUMMARY': cur.summary = unescapeText(prop.value); break;
      case 'LOCATION': cur.location = unescapeText(prop.value); break;
      case 'DESCRIPTION': cur.description = unescapeText(prop.value); break;
      case 'DTSTART': cur.start = parseDate(prop.value, prop.params, tz); break;
      case 'DTEND': cur.end = parseDate(prop.value, prop.params, tz); break;
      case 'DTSTAMP': cur.stamp = parseDate(prop.value, prop.params, tz); break;
      case 'X-GOOGLE-CONFERENCE': cur.url = prop.value; break;
      // ATTENDEE, ORGANIZER and everything else is deliberately ignored.
      default: break;
    }
    } catch (err) { cur.error = err.message; }
  }
  events.rejected = rejected;
  return events;
}

/**
 * Keep one version of each event. A higher SEQUENCE wins; on a tie the later
 * DTSTAMP wins. This is what makes re-importing the same invite harmless and
 * lets an "Updated invitation" replace the original.
 */
function latestPerUid(events) {
  const best = new Map();
  for (const e of events) {
    const old = best.get(e.uid);
    if (!old || e.sequence > old.sequence || (e.sequence === old.sequence && e.stampMs > old.stampMs)) {
      best.set(e.uid, e);
    }
  }
  return [...best.values()];
}

function findCourse(summary, template) {
  const s = summary.toLowerCase();
  let hit = null;
  for (const t of template) {
    const names = [t.course.toLowerCase(), ...(t.aliases || [])];
    for (const n of names) {
      if (s.includes(n) && (!hit || n.length > hit.len)) hit = { course: t.course, len: n.length };
    }
  }
  return hit ? hit.course : null;
}

function meetLink(e) {
  const m = /https?:\/\/meet\.google\.com\/[a-z0-9-]+/i.exec(`${e.url} ${e.location} ${e.description}`)
    || /\bmeet\.google\.com\/[a-z0-9-]+/i.exec(`${e.url} ${e.location} ${e.description}`);
  if (!m) return null;
  return m[0].startsWith('http') ? m[0] : `https://${m[0]}`;
}

/**
 * Turn invites into timetable changes.
 *  - Overlaps a regular lesson of the same course that day -> "changed" (e.g. now online).
 *  - Cancelled and overlapping -> "cancelled".
 *  - Anything else -> an extra event (e.g. an online consultation).
 * Ids are derived from the invite UID, so importing again never duplicates.
 *
 * A change that contradicts a manual edit is not applied; it is returned in `conflicts`.
 *
 * @returns {{ exceptions: Array, extras: Array, unmatched: Array, conflicts: Array }}
 */
function invitesToChanges(events, data, tz = 'Europe/Vilnius') {
  const exceptions = [];
  const extras = [];
  const unmatched = [];
  const conflicts = [];

  for (const e of latestPerUid(events)) {
    const course = findCourse(e.summary, data.template);
    const s = localParts(e.startMs, tz);
    const f = localParts(e.endMs, tz);
    const cancelled = e.method === 'CANCEL' || e.status === 'CANCELLED';
    const online = meetLink(e);
    const base = { course: course || e.summary, date: s.date, start: s.time, end: f.time, online };

    if (!course) {
      unmatched.push({ uid: e.uid, summary: e.summary, date: s.date, start: s.time });
      continue;
    }

    const regular = data.template
      .filter((t) => t.course === course)
      .map((t) => ({ t }))
      .find(({ t }) => resolveDay({ template: [t] }, s.date).some((o) => {
        const slot = slotOf(t);
        return o.id.startsWith(t.id) && s.time < slot.end && f.time > slot.start;
      }));

    if (regular) {
      const change = {
        id: `ics:${e.uid}`,
        templateId: regular.t.id,
        date: s.date,
        action: cancelled ? 'cancel' : 'move',
        start: s.time,
        end: f.time,
        online,
        note: cancelled ? 'Cancelled by lecturer' : (online ? 'Online' : 'Changed by lecturer'),
        source: 'invite',
      };
      // A manual edit by the rep is never overwritten: a different import is flagged for review.
      const manual = (data.exceptions || []).find((x) => x.templateId === regular.t.id
        && x.date === s.date && (x.source || 'rep') !== 'invite');
      if (manual && ['action', 'start', 'end', 'online'].some((k) => (manual[k] || null) !== (change[k] || null))) {
        conflicts.push({ uid: e.uid, templateId: regular.t.id, date: s.date, manual, incoming: change });
      } else {
        exceptions.push(change);
      }
    } else {
      extras.push({
        id: `ics:${e.uid}`,
        ...base,
        lecturer: null,
        status: cancelled ? 'cancelled' : 'extra',
        note: online ? 'Online' : null,
        source: 'invite',
      });
    }
  }
  return { exceptions, extras, unmatched, conflicts };
}

module.exports = { parseIcs, latestPerUid, invitesToChanges, localParts, findCourse };
