// Training blocks (mesocycles): weeks with their own sets and reps in reserve, an optional deload,
// exercise priorities and a progression rule, laid over the workouts already planned.
//
// A block never touches history: only workouts not started are changed, and only from a chosen date,
// so a block can be revised part way through without rewriting the weeks done. Each workout keeps the
// plan as imported (Session.base) and a block is always applied to that, never to an already adjusted
// plan, so applying again (or a changed block) gives the same result instead of stacking changes.
// Nothing increases by itself week after week unless the block's weeks say so.
import { DAY } from './dates.ts';
import { keyOf } from './steps.ts';
import type { BlockWeek, Prescription, Session, SetTarget, TrainingBlock } from './types.ts';

const at = (date: string) => Date.parse(`${date}T12:00:00Z`);

/** The block's week a date falls in (0-based), or null outside the block. */
export function weekIndex(b: Pick<TrainingBlock, 'from' | 'weeks'>, date: string): number | null {
  const d = Math.floor((at(date) - at(b.from)) / DAY);
  if (d < 0) return null;
  const w = Math.floor(d / 7);
  return w < b.weeks.length ? w : null;
}

/** The last date of the block. */
export function blockEnd(b: Pick<TrainingBlock, 'from' | 'weeks'>) {
  return new Date(at(b.from) + (b.weeks.length * 7 - 1) * DAY).toISOString().slice(0, 10);
}

const clampRir = (v: number) => Math.max(0, Math.min(5, v));

/** One exercise for one week of the block. */
export function adjust(p: Prescription, w: BlockWeek, priority: 'essential' | 'high' | 'optional' | undefined, rule: TrainingBlock['progression']): Prescription | null {
  if (w.deload && priority === 'optional') return null;
  const want = w.deload ? Math.max(1, Math.ceil(p.sets / 2)) : Math.max(1, Math.min(10, p.sets + w.setsDelta));
  const rirShift = w.rirDelta + (w.deload ? 2 : 0);
  let setPlan: SetTarget[] | undefined;
  if (p.setPlan) {
    const base = p.setPlan;
    setPlan = Array.from({ length: want }, (_, i) => {
      // Extra sets copy the last one (as the plan's own last set, under a new id); a deload drops the
      // optional steps chained to its sets.
      const src = base[Math.min(i, base.length - 1)];
      const t: SetTarget = { ...src, ...(i >= base.length ? { id: `${src.id}-b${i + 1}` } : {}), rir: clampRir(src.rir + rirShift) };
      if (t.load.mode === 'relative' && i >= base.length) t.load = { ...t.load };
      if (w.deload && t.extensions) {
        const kept = t.extensions.filter((e) => !e.optional);
        if (kept.length) t.extensions = kept; else delete t.extensions;
      }
      return t;
    });
    // A relative load pointing at a set this week does not have becomes "from history".
    setPlan = setPlan.map((t, i) => (t.load.mode === 'relative' && setPlan!.findIndex((x) => x.id === (t.load as { ref: string }).ref) >= i ? { ...t, load: { mode: 'auto' } } : t));
  }
  const technique = w.deload && p.technique ? undefined : p.technique;
  return {
    ...p, sets: want, rir: clampRir(p.rir + rirShift),
    ...(setPlan ? { setPlan, rir: setPlan[0].rir } : {}),
    technique,
    ...(priority ? { priority } : {}),
    ...(rule !== 'rir' ? { progression: rule } : {}),
  };
}

export interface BlockChange { sessionId: string; date: string; name: string; week: number; detail: string }

/**
 * The block laid over the workouts in its weeks that are not started, from `fromDate` on: the new
 * sessions and what changed in each, in words. Workouts started, finished or with sets, and workouts
 * before `fromDate`, are left exactly as they are.
 */
export function applyBlock(sessions: Session[], b: TrainingBlock, fromDate: string): { sessions: Session[]; changes: BlockChange[] } {
  const out: Session[] = [];
  const changes: BlockChange[] = [];
  for (const s of sessions) {
    const w = weekIndex(b, s.date);
    if (w === null || s.date < fromDate || s.startedAt || s.finishedAt || s.sets.length || !s.plan.length) continue;
    const base = s.base ?? s.plan;
    const week = b.weeks[w];
    const plan = base.map((p) => adjust(p, week, b.priorities[p.exerciseId] ?? p.priority, b.progression)).filter((x): x is Prescription => !!x);
    const before = base.reduce((n, p) => n + p.sets, 0);
    const after = plan.reduce((n, p) => n + p.sets, 0);
    const left = base.length - plan.length;
    const next: Session = { ...s, base, plan, block: { id: b.id, week: w + 1 } };
    // Groups lose members that left (and break up below two members).
    if (s.groups?.length) {
      const keys = new Set(plan.map(keyOf));
      const ids = new Set(plan.map((p) => p.exerciseId));
      const groups = s.groups.map((g) => ({ ...g, members: g.members.filter((m) => keys.has(m) || ids.has(m)), rounds: Math.min(...plan.filter((p) => p.superset === g.id).map((p) => p.sets), g.rounds) })).filter((g) => g.members.length >= 2);
      next.groups = groups.length ? groups : undefined;
      next.plan = plan.map((p) => (p.superset && !groups.some((g) => g.id === p.superset) ? { ...p, superset: undefined } : p));
    }
    out.push(next);
    const parts = [
      `${after} sets${after !== before ? ` (was ${before})` : ''}`,
      week.rirDelta || week.deload ? `RIR ${week.rirDelta + (week.deload ? 2 : 0) > 0 ? '+' : ''}${week.rirDelta + (week.deload ? 2 : 0)}` : null,
      week.deload ? 'deload' : null,
      left ? `${left} optional left out` : null,
    ].filter(Boolean);
    changes.push({ sessionId: s.id, date: s.date, name: s.name, week: w + 1, detail: parts.join(' · ') });
  }
  return { sessions: out, changes: changes.sort((a, z) => a.date.localeCompare(z.date)) };
}

/** Puts a workout's imported plan back (the block's changes undone), when it has not been started. */
export function releaseBlock(s: Session): Session {
  if (!s.base || s.startedAt || s.finishedAt || s.sets.length) return s;
  const { base, block: _block, ...rest } = s;
  return { ...rest, plan: base };
}

/** A block with `n` weeks: accumulation weeks then, when asked, a deload week last. */
export function newBlock(id: string, name: string, from: string, n: number, deloadLast: boolean, now = new Date()): TrainingBlock {
  return {
    id, name, from, createdAt: now.toISOString(), priorities: {}, progression: 'rir',
    weeks: Array.from({ length: n }, (_, i) => ({ setsDelta: 0, rirDelta: 0, deload: deloadLast && i === n - 1 })),
  };
}
