'use strict';
/**
 * Kauno kolegija class periods (as shown on the Edupage timetable).
 * Period 0 starts 08:05; each period is 45 minutes with a 5 or 10 minute break.
 */
const PERIODS = [
  ['08:05', '08:50'], ['09:00', '09:45'], ['09:55', '10:40'], ['10:50', '11:35'],
  ['11:45', '12:30'], ['12:40', '13:25'], ['13:35', '14:20'], ['14:30', '15:15'],
  ['15:25', '16:10'], ['16:15', '17:00'], ['17:05', '17:50'], ['17:55', '18:40'],
  ['18:45', '19:30'], ['19:35', '20:20'], ['20:25', '21:10'], ['21:15', '22:00'],
].map(([start, end], n) => ({ n, start, end }));

/** Start and end time for a block spanning period `first` to `last` (inclusive). */
function slotRange(first, last) {
  const a = PERIODS[first];
  const b = PERIODS[last];
  if (!a || !b || last < first) {
    throw new RangeError(`Invalid period range ${first}-${last}`);
  }
  return { start: a.start, end: b.end };
}

module.exports = { PERIODS, slotRange };
