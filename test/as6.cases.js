'use strict';
/**
 * AS6 test cases (black-box, system level) for three functional requirements
 * of the Software Systems Engineering AS2 specification:
 *   FR2.6 View timetable, FR2.3 Record room change or cancellation,
 *   FR5.6 Detect schedule changes.
 * Each case names its Test Case ID (S<action>.<n>) so the Testing Plan report
 * and this file always match. `check()` throws when the result is wrong.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const tt = require('../src/core/timetable');
const ics = require('../src/core/ics');

const seed = () => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'timetable.pse6.json'), 'utf8'));
const load = (f) => fs.readFileSync(path.join(__dirname, 'fixtures', f), 'utf8');
const row = (o) => `${o.start}-${o.end} ${o.course} ${o.room}`;

const FR = {
  'FR2.6': 'View timetable',
  'FR2.3': 'Record room change or cancellation',
  'FR5.6': 'Detect schedule changes',
};

const cases = [
  // ---------------- FR2.6 View timetable ----------------
  { fr: 'FR2.6', id: 'S1.1', desc: 'Day view of a day with two lessons (Monday).',
    input: 'Date 2026-11-09',
    expected: 'Two entries in time order: 09:00 English, 12:40 Software Systems.',
    check() {
      const r = tt.resolveDay(seed(), '2026-11-09').map(row);
      assert.deepEqual(r, ['09:00-11:35 Professional English PR20 3-45', '12:40-15:15 Software Systems Engineering PR20 3-2']);
    } },
  { fr: 'FR2.6', id: 'S1.2', desc: 'Day view of a day with no lessons (Friday).',
    input: 'Date 2026-11-13',
    expected: 'Empty list, no error.',
    check() { assert.deepEqual(tt.resolveDay(seed(), '2026-11-13'), []); } },
  { fr: 'FR2.6', id: 'S1.3', desc: 'Day view with an invalid date.',
    input: 'Date "9 Nov"',
    expected: 'The date is rejected with an error; no timetable is shown.',
    check() { assert.throws(() => tt.resolveDay(seed(), '9 Nov'), RangeError); } },

  { fr: 'FR2.6', id: 'S2.1', desc: 'Week view starts on Monday and has seven days.',
    input: 'Date 2026-11-11 (Wednesday)',
    expected: 'Week starts 2026-11-09 and has 7 days.',
    check() { const w = tt.resolveWeek(seed(), '2026-11-11'); assert.equal(w.monday, '2026-11-09'); assert.equal(w.days.length, 7); } },
  { fr: 'FR2.6', id: 'S2.2', desc: 'Week view lists every lesson of the week.',
    input: 'Date 2026-11-11',
    expected: '6 entries: Mon 2, Tue 1, Wed 2, Thu 1.',
    check() {
      const w = tt.resolveWeek(seed(), '2026-11-11');
      assert.deepEqual(w.days.map((d) => d.items.length), [2, 1, 2, 1, 0, 0, 0]);
    } },
  { fr: 'FR2.6', id: 'S2.3', desc: 'A Sunday belongs to the week that started on the Monday before it.',
    input: 'Date 2026-11-15 (Sunday)',
    expected: 'Week starts 2026-11-09.',
    check() { assert.equal(tt.resolveWeek(seed(), '2026-11-15').monday, '2026-11-09'); } },

  { fr: 'FR2.6', id: 'S3.1', desc: 'Each entry shows date, time, subject, room and status.',
    input: 'Date 2026-11-10',
    expected: 'Entry has date, start, end, course, room and status "normal".',
    check() {
      const [o] = tt.resolveDay(seed(), '2026-11-10');
      assert.deepEqual([o.date, o.start, o.end, o.course, o.room, o.status],
        ['2026-11-10', '09:00', '11:35', 'Algorithms and Data Structures', 'PR20 2-18', 'normal']);
    } },
  { fr: 'FR2.6', id: 'S3.2', desc: 'Each entry shows its last-update time.',
    input: 'Date 2026-11-10; timetable updated 2026-11-09 08:00 UTC',
    expected: 'Entry carries the last-update time 2026-11-09T08:00:00Z.',
    check() {
      const d = seed(); d.updatedAt = '2026-11-09T08:00:00Z';
      const [o] = tt.resolveDay(d, '2026-11-10');
      assert.equal(o.updated, '2026-11-09T08:00:00Z');
    } },

  // ---------------- FR2.3 Record room change or cancellation ----------------
  { fr: 'FR2.3', id: 'S1.1', desc: 'Record a room change with new room and reason.',
    input: 'Software Systems, 2026-11-09, move to room PR20 3-10, reason "Room change"',
    expected: 'Entry shows status "changed", room PR20 3-10 and the reason.',
    check() {
      const d = seed(); d.exceptions.push({ templateId: 'sse-mon', date: '2026-11-09', action: 'move', room: 'PR20 3-10', note: 'Room change' });
      const o = tt.resolveDay(d, '2026-11-09')[1];
      assert.deepEqual([o.status, o.room, o.note], ['changed', 'PR20 3-10', 'Room change']);
    } },
  { fr: 'FR2.3', id: 'S1.2', desc: 'The original room is kept so students see what changed.',
    input: 'Same room change as S1.1',
    expected: 'Entry keeps the original room PR20 3-2 in "was".',
    check() {
      const d = seed(); d.exceptions.push({ templateId: 'sse-mon', date: '2026-11-09', action: 'move', room: 'PR20 3-10', note: 'Room change' });
      assert.equal(tt.resolveDay(d, '2026-11-09')[1].was.room, 'PR20 3-2');
    } },
  { fr: 'FR2.3', id: 'S1.3', desc: 'A room change affects only its own date.',
    input: 'Same room change; view 2026-11-16 (next Monday)',
    expected: 'Next Monday still shows room PR20 3-2, status "normal".',
    check() {
      const d = seed(); d.exceptions.push({ templateId: 'sse-mon', date: '2026-11-09', action: 'move', room: 'PR20 3-10', note: 'Room change' });
      const o = tt.resolveDay(d, '2026-11-16')[1];
      assert.deepEqual([o.room, o.status], ['PR20 3-2', 'normal']);
    } },

  { fr: 'FR2.3', id: 'S2.1', desc: 'Record a cancellation with a reason.',
    input: 'English, 2026-11-09, cancel, reason "Lecturer ill"',
    expected: 'Entry shows status "cancelled" and the reason.',
    check() {
      const d = seed(); d.exceptions.push({ templateId: 'eng-mon', date: '2026-11-09', action: 'cancel', note: 'Lecturer ill' });
      const o = tt.resolveDay(d, '2026-11-09')[0];
      assert.deepEqual([o.status, o.note], ['cancelled', 'Lecturer ill']);
    } },
  { fr: 'FR2.3', id: 'S2.2', desc: 'A cancelled lesson is not offered as the next lesson.',
    input: 'English cancelled 2026-11-09; time 08:00',
    expected: 'Next lesson is Software Systems Engineering.',
    check() {
      const d = seed(); d.exceptions.push({ templateId: 'eng-mon', date: '2026-11-09', action: 'cancel', note: 'Lecturer ill' });
      assert.equal(tt.nextUp(d, '2026-11-09', '08:00').course, 'Software Systems Engineering');
    } },

  { fr: 'FR2.3', id: 'S3.1', desc: 'A later correction replaces an earlier one.',
    input: 'Room change to 3-10, then a correction to 3-11',
    expected: 'Entry shows room PR20 3-11; original room still PR20 3-2.',
    check() {
      const d = seed();
      d.exceptions.push({ templateId: 'sse-mon', date: '2026-11-09', action: 'move', room: 'PR20 3-10' });
      d.exceptions.push({ templateId: 'sse-mon', date: '2026-11-09', action: 'move', room: 'PR20 3-11' });
      const o = tt.resolveDay(d, '2026-11-09')[1];
      assert.deepEqual([o.room, o.was.room], ['PR20 3-11', 'PR20 3-2']);
    } },
  { fr: 'FR2.3', id: 'S3.2', desc: 'Changes appear in the week view as well as the day view.',
    input: 'Cancellation of English on 2026-11-09; week view of 2026-11-11',
    expected: 'Monday of the week lists English with status "cancelled".',
    check() {
      const d = seed(); d.exceptions.push({ templateId: 'eng-mon', date: '2026-11-09', action: 'cancel', note: 'Lecturer ill' });
      assert.equal(tt.resolveWeek(d, '2026-11-11').days[0].items[0].status, 'cancelled');
    } },

  // ---------------- FR5.6 Detect schedule changes ----------------
  { fr: 'FR5.6', id: 'S1.1', desc: 'Read an invite and convert its time to Vilnius time.',
    input: 'java-invite.ics (15:05 UTC, 5 Nov 2026)',
    expected: 'Date 2026-11-05, 17:05 to 19:35 Vilnius time.',
    check() {
      const [e] = ics.parseIcs(load('java-invite.ics'));
      assert.deepEqual(ics.localParts(e.startMs, 'Europe/Vilnius'), { date: '2026-11-05', time: '17:05' });
      assert.deepEqual(ics.localParts(e.endMs, 'Europe/Vilnius'), { date: '2026-11-05', time: '19:35' });
    } },
  { fr: 'FR5.6', id: 'S1.2', desc: 'Classmates\' names and e-mail addresses are never kept.',
    input: 'java-invite.ics with ATTENDEE and ORGANIZER lines',
    expected: 'The stored event contains no name or e-mail address.',
    check() {
      const s = JSON.stringify(ics.parseIcs(load('java-invite.ics')));
      assert.ok(!s.includes('example.test') && !s.includes('Example'));
    } },
  { fr: 'FR5.6', id: 'S1.3', desc: 'One unreadable event does not stop the import.',
    input: 'File with one good event and one with DTSTART:garbage',
    expected: 'The good event is read; the bad one is listed as rejected.',
    check() {
      const text = load('java-invite.ics').replace('END:VCALENDAR',
        'BEGIN:VEVENT\r\nUID:bad@x\r\nDTSTART:garbage\r\nSUMMARY:Broken\r\nEND:VEVENT\r\nEND:VCALENDAR');
      const events = ics.parseIcs(text);
      assert.equal(events.length, 1);
      assert.equal(events.rejected.length, 1);
    } },

  { fr: 'FR5.6', id: 'S2.1', desc: 'A cancellation in an import is applied.',
    input: 'Java invite on its regular Wednesday (11 Nov), METHOD:CANCEL',
    expected: 'The Java lesson on 2026-11-11 has status "cancelled".',
    check() {
      const text = load('java-invite.ics').replace(/20261105T/g, '20261111T').replace('SEQUENCE:0', 'SEQUENCE:3').replace('METHOD:REQUEST', 'METHOD:CANCEL');
      const r = ics.invitesToChanges(ics.parseIcs(text), seed());
      const d = seed(); d.exceptions.push(...r.exceptions);
      assert.equal(tt.resolveDay(d, '2026-11-11').find((o) => o.course === 'Programming Java').status, 'cancelled');
    } },
  { fr: 'FR5.6', id: 'S2.2', desc: 'An updated invite replaces the original, in either order.',
    input: 'Algorithms original (Tue 3 Nov) and update (Wed 4 Nov), both orders',
    expected: 'One extra lesson on 2026-11-04 at 18:00.',
    check() {
      const a = ics.parseIcs(load('alg-invite-original.ics'));
      const b = ics.parseIcs(load('alg-invite-updated.ics'));
      for (const list of [[...a, ...b], [...b, ...a]]) {
        const r = ics.invitesToChanges(list, seed());
        assert.deepEqual([r.extras.length, r.extras[0].date, r.extras[0].start], [1, '2026-11-04', '18:00']);
      }
    } },
  { fr: 'FR5.6', id: 'S2.3', desc: 'Importing the same invite twice creates no duplicate.',
    input: 'java-invite.ics imported twice',
    expected: 'Same result as importing once.',
    check() {
      const one = ics.parseIcs(load('java-invite.ics'));
      assert.deepEqual(ics.invitesToChanges(one, seed()), ics.invitesToChanges([...one, ...one], seed()));
    } },

  { fr: 'FR5.6', id: 'S3.1', desc: 'An invite for an unknown course is reported, not guessed.',
    input: 'Invite titled "Chess club"',
    expected: 'No change is made; the invite is listed as unmatched.',
    check() {
      const odd = load('java-invite.ics').replace('SUMMARY:Java programming', 'SUMMARY:Chess club');
      const r = ics.invitesToChanges(ics.parseIcs(odd), seed());
      assert.deepEqual([r.extras.length, r.exceptions.length, r.unmatched.length], [0, 0, 1]);
    } },
  { fr: 'FR5.6', id: 'S3.2', desc: 'An invite that contradicts a manual edit is not applied and raises an exception.',
    input: 'Manual room change for Java on 2026-11-11, then an invite moving the same lesson',
    expected: 'The invite is not applied; it is listed in "conflicts" for review.',
    check() {
      const d = seed();
      d.exceptions.push({ templateId: 'java-wed', date: '2026-11-11', action: 'move', room: 'PR22A 4-100', note: 'Room change', source: 'rep' });
      const text = load('java-invite.ics').replace(/20261105T/g, '20261111T');
      const r = ics.invitesToChanges(ics.parseIcs(text), d);
      assert.equal(r.exceptions.length, 0);
      assert.equal(r.conflicts.length, 1);
    } },
  { fr: 'FR5.6', id: 'S3.3', desc: 'Only a Google Meet link is accepted as the online link.',
    input: 'Invite whose location is "javascript:alert(1)"',
    expected: 'No online link is stored.',
    check() {
      const text = load('java-invite.ics')
        .replace('DESCRIPTION:Join with Google Meet\\nhttps://meet.google.com/aaa-bbbb-ccc', 'DESCRIPTION:x')
        .replace('LOCATION:', 'LOCATION:javascript:alert(1)');
      const r = ics.invitesToChanges(ics.parseIcs(text), seed());
      assert.equal(r.extras[0].online, null);
    } },
];

module.exports = { cases, FR };
