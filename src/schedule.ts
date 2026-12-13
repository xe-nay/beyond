// What is planned on a date, shared by Today, the calendar, Train and the day screen.
// - A dated (imported) workout always wins on its own date.
// - A program with a period fills only the days inside it.
// - A program without a period (older ones) stays hidden while an imported plan covers the dates,
//   and takes over after the plan's last date.
// - A rest day from an imported plan has no program workout.
import { addDays } from './domain/dates';
import type { Session } from './domain/types';
import { programDayId, programDaySession } from './domain/program';
import { activeProgram, type State } from './store';

const weekdayOf = (date: string) => (new Date(`${date}T12:00:00`).getDay() + 6) % 7;

/** Last date an imported plan covers, or null when nothing is imported ahead. */
export function importedUntil(s: State) {
  const dates = [
    ...s.sessions.filter((x) => x.source === 'import' && !x.startedAt).map((x) => x.date),
    ...s.cardio.filter((c) => !c.completed && c.plan && c.id.startsWith('imp-')).map((c) => c.date),
    ...s.restDays,
  ];
  return dates.length ? dates.reduce((a, b) => (a > b ? a : b)) : null;
}

/** Whether the active program plans this date at all (its period, or after an imported plan). */
export function programCovers(s: State, date: string, until = importedUntil(s)) {
  const p = activeProgram(s);
  if (!p) return false;
  if (p.from || p.until) return (!p.from || date >= p.from) && (!p.until || date <= p.until);
  return !until || date > until;
}

/** An imported plan is running: it has workouts or cardio from today on, and no program period overrides it. */
export function planActive(s: State, today: string) {
  const until = importedUntil(s);
  return !!until && until >= today && !programCovers(s, today, until);
}

/**
 * Days of the active program that passed without their workout (the last `days` days before today): no
 * workout done that day for the program, not a rest day, not cleared by hand. Program workouts are not
 * stored until started, so a missed one is found here, never in the sessions.
 */
export function missedProgramDays(s: State, today: string, days = 7) {
  const program = activeProgram(s);
  if (!program) return [];
  const out: { date: string; dayId: string; name: string }[] = [];
  for (let i = days; i >= 1; i--) {
    const date = addDays(today, -i);
    // Not before the program existed: a program made today has missed nothing last week.
    if (date < program.createdAt.slice(0, 10) || !programCovers(s, date) || s.restDays.includes(date) || (s.offDays ?? []).includes(date)) continue;
    const day = program.days.find((x) => x.weekday === weekdayOf(date));
    if (!day || !day.exercises.length) continue;
    // Handled: done that day, or written down already (it may have been moved to another day since).
    if (s.sessions.some((x) => x.id === programDayId(program.id, day.id, date) || (x.date === date && (x.dayId === day.id || x.startedAt || x.finishedAt)))) continue;
    out.push({ date, dayId: day.id, name: day.name });
  }
  return out;
}

/** Dates from `from` to `to` that already hold something: a stored workout, a program workout, cardio, or a day cleared by hand. */
export function busyDates(s: State, from: string, to: string, today: string) {
  const out = new Set<string>();
  for (let date = from; date <= to; date = addDays(date, 1)) {
    const p = plannedFor(s, date, today);
    if (p.sessions.some((x) => x.plan.length) || p.programDay || p.cardio.length || p.done.length || p.off) out.add(date);
  }
  return out;
}

/**
 * The program's workouts from `from` to `to` (today on) as workouts of their dates, not stored: what the
 * missed-workout planner reads beside the stored ones. Written down (store.holdProgramDay) only when a
 * change is applied to one.
 */
export function programSessions(s: State, from: string, to: string, today: string): Session[] {
  const out: Session[] = [];
  for (let date = from; date <= to; date = addDays(date, 1)) {
    const p = plannedFor(s, date, today);
    if (!p.programDay || !p.program) continue;
    out.push(programDaySession(p.program.id, p.programDay, date));
  }
  return out;
}

export function plannedFor(s: State, date: string, today: string) {
  const program = activeProgram(s);
  const sessions = s.sessions.filter((x) => !x.startedAt && x.date === date);
  const done = s.sessions.filter((x) => x.finishedAt && x.date === date);
  // A rest day from an imported plan, or a day cleared by hand, keeps the program off that date.
  const rest = s.restDays.includes(date);
  const off = (s.offDays ?? []).includes(date);
  const programDay = date >= today && !sessions.length && !rest && !off && programCovers(s, date)
    ? program?.days.find((d) => d.weekday === weekdayOf(date) && !done.some((x) => x.dayId === d.id))
    : undefined;
  const cardio = s.cardio.filter((c) => !c.completed && c.plan && c.date === date);
  return { sessions, programDay, program, cardio, done, rest, off, cardioDone: s.cardio.filter((c) => c.completed && c.date === date) };
}
