'use strict';
// Pure helpers for scheduled detection.
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

// Is `now` (a Date, local time) inside the schedule's days and hours? from < to = same day window;
// from > to = overnight window (e.g. 22:00-06:00).
function inHours(schedule, now = new Date()) {
  const min = s => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
  const t = now.getHours() * 60 + now.getMinutes();
  const from = min(schedule.from), to = min(schedule.to);
  const day = DAYS[now.getDay()];
  if (from <= to) return schedule.days.includes(day) && t >= from && t < to;
  if (t >= from) return schedule.days.includes(day);
  const yesterday = DAYS[(now.getDay() + 6) % 7];
  return schedule.days.includes(yesterday) && t < to;
}

// Which tickets are new: not seen in an earlier check and without a task folder.
function newTickets(tickets, seenIds, taskFolders) {
  const seen = new Set(seenIds.map(String));
  return tickets.filter(t => {
    const id = String(t.id);
    if (seen.has(id)) return false;
    return !taskFolders.some(f => f === id || f.startsWith(id + '-'));
  });
}

// Work a reviewer sent back that the developer was not told about yet. current: [{ id, latest }];
// known: { id: latest } from the last check. A newer comment, or a second return, is news again.
function newReturned(current, known = {}) {
  return current.filter(r => known[r.id] !== r.latest);
}

module.exports = { inHours, newTickets, newReturned, DAYS };
