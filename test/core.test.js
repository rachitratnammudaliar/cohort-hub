'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { PERIODS, slotRange } = require('../src/core/periods');
const tt = require('../src/core/timetable');
const ics = require('../src/core/ics');

const load = (f) => fs.readFileSync(path.join(__dirname, 'fixtures', f), 'utf8');
const seed = () => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'timetable.pse6.json'), 'utf8'));

test('periods: 16 periods, spans match the Edupage grid', () => {
  assert.equal(PERIODS.length, 16);
  assert.deepEqual(slotRange(1, 3), { start: '09:00', end: '11:35' });
  assert.deepEqual(slotRange(10, 12), { start: '17:05', end: '19:30' });
  assert.throws(() => slotRange(5, 2), RangeError);
});

test('dates: weekday, week start, bad input', () => {
  assert.equal(tt.isoWeekday('2026-11-08'), 7); // Sunday
  assert.equal(tt.isoWeekday('2026-11-09'), 1); // Monday
  assert.equal(tt.mondayOf('2026-11-15'), '2026-11-09');
  assert.equal(tt.addDays('2026-12-31', 1), '2027-01-01');
  assert.throws(() => tt.isoWeekday('9 Nov'), RangeError);
});

test('week 9-15 Nov matches the screenshot', () => {
  const w = tt.resolveWeek(seed(), '2026-11-11');
  assert.equal(w.monday, '2026-11-09');
  const line = (d) => w.days[d].items.map((o) => `${o.start}-${o.end} ${o.course} ${o.room}`);
  assert.deepEqual(line(0), [
    '09:00-11:35 Professional English PR20 3-45',
    '12:40-15:15 Software Systems Engineering PR20 3-2',
  ]);
  assert.deepEqual(line(1), ['09:00-11:35 Algorithms and Data Structures PR20 2-18']);
  assert.deepEqual(line(2), [
    '14:30-17:00 Mathematics PR20 3-53',
    '17:05-19:30 Programming Java PR22A 4-408',
  ]);
  assert.deepEqual(line(3), ['11:45-14:20 Data Management Technology PR20 3-2']);
  assert.deepEqual(line(4), []);
  assert.deepEqual(line(5), []);
});

test('exceptions: room change, cancellation, and the original is kept in `was`', () => {
  const d = seed();
  d.exceptions.push({ templateId: 'sse-mon', date: '2026-11-09', action: 'move', room: 'PR20 3-10', note: 'Room change' });
  d.exceptions.push({ templateId: 'eng-mon', date: '2026-11-09', action: 'cancel', note: 'Lecturer ill' });
  const [eng, sse] = tt.resolveDay(d, '2026-11-09');
  assert.equal(eng.status, 'cancelled');
  assert.equal(sse.status, 'changed');
  assert.equal(sse.room, 'PR20 3-10');
  assert.equal(sse.was.room, 'PR20 3-2');
  // Next week is untouched.
  assert.equal(tt.resolveDay(d, '2026-11-16')[1].room, 'PR20 3-2');
});

test('nextUp skips cancelled and finished lessons', () => {
  const d = seed();
  d.exceptions.push({ templateId: 'eng-mon', date: '2026-11-09', action: 'cancel' });
  assert.equal(tt.nextUp(d, '2026-11-09', '08:00').course, 'Software Systems Engineering');
  assert.equal(tt.nextUp(d, '2026-11-09', '16:00').course, 'Algorithms and Data Structures');
});

test('ics: reads facts, converts UTC to Vilnius, never keeps attendee data', () => {
  const [e] = ics.parseIcs(load('java-invite.ics'));
  assert.equal(e.summary, 'Java programming');
  assert.equal(e.sequence, 0);
  assert.deepEqual(ics.localParts(e.startMs, 'Europe/Vilnius'), { date: '2026-11-05', time: '17:05' });
  assert.deepEqual(ics.localParts(e.endMs, 'Europe/Vilnius'), { date: '2026-11-05', time: '19:35' });
  assert.ok(!JSON.stringify(e).includes('example.test'));
  assert.ok(!JSON.stringify(e).includes('Example'));
});

test('ics: DST is handled (summer is UTC+3)', () => {
  const [e] = ics.parseIcs(load('java-invite.ics').replace(/20261105T/g, '20260705T'));
  assert.equal(ics.localParts(e.startMs, 'Europe/Vilnius').time, '18:05');
});

test('ics: TZID and folded lines', () => {
  const text = [
    'BEGIN:VCALENDAR', 'METHOD:REQUEST', 'BEGIN:VEVENT', 'UID:x1',
    'DTSTART;TZID=Europe/Vilnius:20261110T090000', 'DTEND;TZID=Europe/Vilnius:20261110T113500',
    'SUMMARY:Algorithms and', ' Data Structures', 'END:VEVENT', 'END:VCALENDAR',
  ].join('\r\n');
  const [e] = ics.parseIcs(text);
  // RFC 5545: the single space that starts a folded line is dropped, nothing else is added.
  assert.equal(e.summary, 'Algorithms andData Structures');
  assert.deepEqual(ics.localParts(e.startMs, 'Europe/Vilnius'), { date: '2026-11-10', time: '09:00' });
});

test('invites: an update replaces the original (higher SEQUENCE wins), in any order', () => {
  const orig = ics.parseIcs(load('alg-invite-original.ics'));
  const upd = ics.parseIcs(load('alg-invite-updated.ics'));
  for (const list of [[...orig, ...upd], [...upd, ...orig]]) {
    const r = ics.invitesToChanges(list, seed());
    assert.equal(r.extras.length, 1);
    assert.equal(r.extras[0].date, '2026-11-04'); // moved from Tue 3 Nov to Wed 4 Nov
    assert.equal(r.extras[0].start, '18:00');
    assert.equal(r.extras[0].course, 'Algorithms and Data Structures');
    assert.equal(r.extras[0].online, 'https://meet.google.com/aaa-bbbb-ccc');
  }
});

test('invites: online session on a day the course does not normally meet is an extra', () => {
  const r = ics.invitesToChanges(ics.parseIcs(load('java-invite.ics')), seed());
  assert.equal(r.exceptions.length, 0);
  assert.equal(r.extras[0].course, 'Programming Java');
  assert.equal(r.extras[0].date, '2026-11-05'); // Thursday, while the regular lesson is Wednesday
  const d = seed();
  d.extras.push(...r.extras);
  const thu = tt.resolveDay(d, '2026-11-05').map((o) => o.course);
  assert.deepEqual(thu, ['Data Management Technology', 'Programming Java']);
});

test('invites: an invite overlapping the regular lesson changes it; a cancel cancels it', () => {
  // Same Java invite moved onto the regular Wednesday slot.
  const text = load('java-invite.ics').replace(/20261105T/g, '20261111T');
  const r = ics.invitesToChanges(ics.parseIcs(text), seed());
  assert.equal(r.extras.length, 0);
  assert.equal(r.exceptions[0].templateId, 'java-wed');
  assert.equal(r.exceptions[0].online, 'https://meet.google.com/aaa-bbbb-ccc');

  const cancel = ics.parseIcs(text.replace('SEQUENCE:0', 'SEQUENCE:3').replace('METHOD:REQUEST', 'METHOD:CANCEL'));
  const rc = ics.invitesToChanges(cancel, seed());
  assert.equal(rc.exceptions[0].action, 'cancel');
  const d = seed();
  d.exceptions.push(...rc.exceptions);
  assert.equal(tt.resolveDay(d, '2026-11-11').find((o) => o.course === 'Programming Java').status, 'cancelled');
});

test('invites: importing twice does not duplicate; unknown courses are reported, not guessed', () => {
  const once = ics.invitesToChanges(ics.parseIcs(load('java-invite.ics')), seed());
  const twice = ics.invitesToChanges([...ics.parseIcs(load('java-invite.ics')), ...ics.parseIcs(load('java-invite.ics'))], seed());
  assert.deepEqual(once, twice);
  const odd = load('java-invite.ics').replace('SUMMARY:Java programming', 'SUMMARY:Chess club');
  const r = ics.invitesToChanges(ics.parseIcs(odd), seed());
  assert.equal(r.extras.length, 0);
  assert.equal(r.unmatched[0].summary, 'Chess club');
});
