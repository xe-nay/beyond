// Weekly volume per muscle (final specification P3, T04 and T06). Counting is the taxonomy's (each set once
// per muscle and once per parent region); this module only reads it for a week and for recent weeks.
// No universal target: a range is the person's own, or suggested from the volume they recently trained
// and tolerated (marked as such), or absent. Helper sets are shown apart; their weight (0, ½, 1) changes
// the display only, never the sets done.
import { addDays } from './dates.ts';
import { coverage, MUSCLES, type Count, type Muscle } from './taxonomy.ts';
import type { Exercise, Region, Session } from './types.ts';


export interface MuscleWeek { muscle: Muscle; done: Count; remaining: Count; projectedDirect: number }
/** A whole region (overall chest, shoulders…): each set counted once for the region, however many of its parts it works. */
export interface RegionWeek { region: Region; done: Count; remaining: Count; projectedDirect: number }

export function weekRegions(sessions: Session[], byId: Record<string, Exercise>, week: { from: string; to: string }): RegionWeek[] {
  const done = coverage(sessions, [], week.from, week.to, byId, 'actual').byRegion;
  const rest = coverage(sessions, [], week.from, week.to, byId, 'remaining').byRegion;
  const zero: Count = { direct: 0, secondary: 0, extensions: 0, stabilizer: 0 };
  const regions = [...new Set(Object.values(MUSCLES).map((m) => m.parent))];
  return regions.map((r) => { const d = done[r] ?? zero, x = rest[r] ?? zero; return { region: r, done: d, remaining: x, projectedDirect: d.direct + x.direct }; });
}

/** This week per muscle: done (logged) and still planned, direct and helper apart. */
export function weekVolume(sessions: Session[], byId: Record<string, Exercise>, week: { from: string; to: string }): MuscleWeek[] {
  const done = coverage(sessions, [], week.from, week.to, byId, 'actual').byMuscle;
  const rest = coverage(sessions, [], week.from, week.to, byId, 'remaining').byMuscle;
  const zero: Count = { direct: 0, secondary: 0, extensions: 0, stabilizer: 0 };
  return (Object.keys(MUSCLES) as Muscle[]).map((m) => {
    const d = done[m] ?? zero, r = rest[m] ?? zero;
    return { muscle: m, done: d, remaining: r, projectedDirect: d.direct + r.direct };
  });
}

/** A displayed total: direct plus `w` times helper sets (display only). */
export const shown = (c: Count, w: 0 | 0.5 | 1) => c.direct + w * c.secondary;

/**
 * A range suggested from the last four full weeks: the direct sets a week actually done (nothing here
 * checks how well it was tolerated: the person decides), one set either side. Null with fewer than three weeks that trained the muscle (not enough to calibrate).
 */
export function suggestedRange(sessions: Session[], byId: Record<string, Exercise>, target: Muscle | { region: Region }, weekFrom: string): { min: number; max: number; weeks: number } | null {
  const per: number[] = [];
  for (let k = 1; k <= 4; k++) {
    const from = addDays(weekFrom, -7 * k);
    const c = coverage(sessions, [], from, addDays(from, 6), byId, 'actual');
    per.push((typeof target === 'string' ? c.byMuscle[target] : c.byRegion[target.region])?.direct ?? 0);
  }
  const trained = per.filter((n) => n > 0);
  if (trained.length < 3) return null;
  const avg = Math.round(trained.reduce((a, b) => a + b, 0) / trained.length);
  return { min: Math.max(0, avg - 1), max: avg + 1, weeks: trained.length };
}
