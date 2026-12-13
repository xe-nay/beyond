// Body evidence (final specification P2, B18–B20): per body region, four independent streams, read apart.
//   size        girth readings in the window, change judged against the measurement error (body.ts)
//   photos      comparable standardized photo sessions: availability only (photos give no measured direction)
//   training    direct working sets per week on the region, each set counted once (by its identity)
//   performance comparable strength (same exercise, same machine profile), first vs last session
// Dots mean "available", never "strong". Agree / mixed only when two measured directions exist; anything
// else is "not enough to say". No growth score, no muscle-mass percentage, no body-fat estimate.
import { changeOf, type SiteChange } from './body.ts';
import { standardized } from './bodyStudio.ts';
import { estimateOf, straight } from './calc.ts';
import { comparable } from './equipment.ts';
import { regionRoles } from './taxonomy.ts';
import type { BodyEntry, BodySite, Exercise, PhotoSession, ProfileUse, Region, Session } from './types.ts';

export type BodyRegion = 'shoulders' | 'chest' | 'upper-arms' | 'forearms' | 'waist' | 'thighs' | 'calves';

/**
 * Measured body regions and their documented links: the tape sites that measure them and the training
 * regions (taxonomy) that load them. A girth cannot isolate a muscle head; the link is to the region.
 */
export const BODY_REGIONS: { id: BodyRegion; name: string; sites: BodySite[]; trains: Region[] }[] = [
  { id: 'shoulders', name: 'Shoulders', sites: ['shoulders'], trains: ['deltoids'] },
  { id: 'chest', name: 'Chest', sites: ['chest'], trains: ['chest'] },
  { id: 'upper-arms', name: 'Upper arms', sites: ['arm'], trains: ['biceps', 'triceps'] },
  { id: 'forearms', name: 'Forearms', sites: ['forearm'], trains: ['forearm'] },
  { id: 'waist', name: 'Waist', sites: ['waist'], trains: [] },
  { id: 'thighs', name: 'Thighs', sites: ['thigh'], trains: ['quadriceps', 'hamstring', 'adductors'] },
  { id: 'calves', name: 'Calves', sites: ['calf'], trains: ['calves'] },
];

type Direction = 'up' | 'down' | 'flat';
export interface Stream { available: boolean; direction: Direction | null; detail: string }
export interface RegionEvidence {
  region: BodyRegion;
  size: Stream & { changes: SiteChange[] };
  photos: Stream & { sessions: number };
  training: Stream & { directPerWeek: number | null };
  performance: Stream & { exercises: { exerciseId: string; first: number; last: number }[] };
  /** Only from measured directions (size and performance); photos and exposure never decide it. */
  reading: 'agree' | 'mixed' | 'insufficient';
}

const days = (from: string, to: string) => Math.max(1, Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86400000) + 1);

/** Direct working sets on the region per week, each set once even when it loads two of the region's parts. */
export function exposure(sessions: Session[], byId: Record<string, Exercise>, trains: Region[], from: string, to: string): number | null {
  if (!trains.length) return null;
  let n = 0;
  for (const s of sessions) {
    if (!s.finishedAt || s.date < from || s.date > to) continue;
    for (const x of straight(s.sets)) {
      const roles = regionRoles(byId[x.exerciseId], x.attachment);
      if (trains.some((r) => roles.get(r) === 'primary')) n++;
    }
  }
  return Math.round((n / (days(from, to) / 7)) * 10) / 10;
}

/**
 * Comparable performance: for each exercise that loads the region directly and was done at least twice in
 * the window, the best strength estimate of its first and last session, on the machine profile in use now.
 * A change under `flat` (share, default 2%) is flat. Different machines are never compared.
 */
export function performance(sessions: Session[], byId: Record<string, Exercise>, trains: Region[], from: string, to: string, use: Record<string, ProfileUse> = {}, flat = 0.02) {
  const series = new Map<string, { date: string; best: number }[]>();
  for (const s of [...sessions].filter((x) => x.finishedAt && x.date >= from && x.date <= to).sort((a, b) => a.date.localeCompare(b.date))) {
    const best = new Map<string, number>();
    for (const x of s.sets) {
      const roles = regionRoles(byId[x.exerciseId], x.attachment);
      if (!trains.some((r) => roles.get(r) === 'primary') || !comparable(x, use[x.exerciseId])) continue;
      const v = estimateOf(x);
      if (v && v > (best.get(x.exerciseId) ?? 0)) best.set(x.exerciseId, v);
    }
    for (const [id, v] of best) series.set(id, [...(series.get(id) ?? []), { date: s.date, best: v }]);
  }
  const exercises = [...series].filter(([, v]) => v.length >= 2).map(([exerciseId, v]) => ({ exerciseId, first: v[0].best, last: v[v.length - 1].best }));
  const dirs = new Set(exercises.map((e) => (e.last > e.first * (1 + flat) ? 'up' : e.last < e.first * (1 - flat) ? 'down' : 'flat') as Direction));
  return { exercises, direction: dirs.size === 1 ? [...dirs][0] : null, mixed: dirs.size > 1 };
}

export function regionEvidence(
  region: BodyRegion,
  x: { body: BodyEntry[]; sessions: Session[]; photoSessions: PhotoSession[]; byId: Record<string, Exercise>; profileUse?: Record<string, ProfileUse> },
  from: string, to: string,
): RegionEvidence {
  const def = BODY_REGIONS.find((r) => r.id === region)!;
  const inRange = x.body.filter((b) => b.date >= from && b.date <= to);
  // Size: every site and side of the region with a change judged against its own measurement error.
  const changes = def.sites.flatMap((site) => (['left', 'right', 'center'] as const).map((side) => changeOf(inRange, x.body, site, side)).filter((c): c is SiteChange => c !== null));
  const judged = changes.filter((c) => c.verdict !== 'notEstimated');
  const sizeDirs = new Set(judged.map((c) => (c.verdict === 'within' ? 'flat' : c.delta > 0 ? 'up' : 'down') as Direction));
  const sizeDir: Direction | null = sizeDirs.size === 1 ? [...sizeDirs][0] : null;
  const size = {
    available: changes.length > 0, direction: sizeDir, changes,
    detail: !changes.length ? 'No readings in this period' : !judged.length ? 'Readings, but the measurement error is not known yet (5 repeat pairs)' : sizeDirs.size > 1 ? 'Sides or sites disagree' : sizeDir === 'flat' ? 'Within the provisional measurement error' : `Girth ${sizeDir === 'up' ? 'larger' : 'smaller'}, beyond the provisional measurement error`,
  };
  const comparablePhotos = x.photoSessions.filter((s) => {
    const date = x.body.find((b) => b.id === s.entryId)?.date;
    return date && date >= from && date <= to && standardized(s);
  }).length;
  const photos = { available: comparablePhotos >= 2, direction: null, sessions: comparablePhotos, detail: comparablePhotos >= 2 ? `${comparablePhotos} comparable sessions to look at` : comparablePhotos === 1 ? 'One comparable session: nothing to compare yet' : 'No comparable photos in this period' };
  const perWeek = exposure(x.sessions, x.byId, def.trains, from, to);
  const training = { available: perWeek !== null && perWeek > 0, direction: null, directPerWeek: perWeek, detail: perWeek === null ? 'Not a trained region' : perWeek > 0 ? `${perWeek} direct sets a week` : 'No direct sets in this period' };
  const perf = performance(x.sessions, x.byId, def.trains, from, to, x.profileUse);
  const performanceStream = {
    available: perf.exercises.length > 0, direction: perf.direction, exercises: perf.exercises,
    detail: !perf.exercises.length ? 'No exercise done twice on the same equipment' : perf.mixed ? 'Exercises disagree' : perf.direction === 'up' ? 'Improving' : perf.direction === 'down' ? 'Lower' : 'Stable',
  };
  const measured = [size.direction, performanceStream.direction].filter((d): d is Direction => d !== null);
  const reading = measured.length < 2 ? 'insufficient' : measured[0] === measured[1] ? 'agree' : 'mixed';
  return { region, size, photos, training, performance: performanceStream, reading };
}
