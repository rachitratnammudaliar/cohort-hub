'use strict';
// Test mode: a made-up class (sample courses, rooms, deadlines, news) so the page can be shown without signing in.
// It never contains real names, rooms or deadlines, and it cannot change anything.
function buildDemo(template, today, tt) {
  const names = [...new Set(template.template.map((t) => t.course))];
  const fake = new Map(names.map((c, i) => [c, `Sample course ${i + 1}`]));
  const tpl = template.template.map((t, i) => ({ ...t, course: fake.get(t.course), lecturer: 'Sample Lecturer', room: `Room ${101 + i}`, aliases: [] }));
  const exceptions = [];
  for (let i = 0; i < 7 && exceptions.length < 2; i += 1) {
    const d = tt.addDays(today, i), dow = tt.isoWeekday(d);
    for (const t of tpl.filter((x) => x.day === dow)) {
      if (exceptions.length === 0) exceptions.push({ id: 1, templateId: t.id, date: d, action: 'move', room: 'Room 999', note: 'Sample room change', at: `${today}T08:00:00.000Z`, source: 'rep' });
      else if (exceptions.length === 1 && d !== exceptions[0].date) exceptions.push({ id: 2, templateId: t.id, date: d, action: 'cancel', room: null, note: 'Sample cancellation', at: `${today}T08:00:00.000Z`, source: 'rep' });
    }
  }
  const c = [...fake.values()];
  return {
    data: { ...template, template: tpl, exceptions, extras: [], updatedAt: `${today}T08:00:00.000Z` },
    assignments: [
      { id: 1, course: c[0], title: 'Sample task 1', due: tt.addDays(today, 2), note: '23:59' },
      { id: 2, course: c[1] || c[0], title: 'Sample task 2', due: tt.addDays(today, 6), note: null },
    ],
    announcements: [{ id: 1, title: 'Test mode', body: 'This is sample data. Nothing here is real and nothing can be changed.', at: `${today}T08:00:00.000Z`, course: null, author: null }],
    lessons: tpl.map((t) => ({ id: t.id, course: t.course, lecturer: t.lecturer, day: t.day, room: t.room })),
    courses: c,
    updated: `${today}T08:00:00.000Z`,
  };
}
module.exports = { buildDemo };
