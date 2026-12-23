// Body Studio: photo sessions linked to body checks (BodyEntry), read the same way by every screen.
// Pure functions over the store's data; no file access (paths are resolved by storage.photoUri).
import { waistOf } from './body.ts';
import { addDays, dayOfWeek, daysBetween } from './dates.ts';
import type { BodyEntry, PhotoAsset, PhotoSession, PhotoView, PoseId } from './types.ts';

export const POSES: { id: PoseId; name: string; short: string }[] = [
  { id: 'front-relaxed', name: 'Front relaxed', short: 'Front' },
  { id: 'side-relaxed-right', name: 'Right side relaxed', short: 'Right side' },
  { id: 'side-relaxed-left', name: 'Left side relaxed', short: 'Left side' },
  { id: 'back-relaxed', name: 'Back relaxed', short: 'Back' },
  { id: 'front-double-biceps', name: 'Front double biceps', short: 'Front biceps' },
  { id: 'back-double-biceps', name: 'Back double biceps', short: 'Back biceps' },
  { id: 'unknown', name: 'Pose not labelled', short: 'Unlabelled' },
];
export const poseName = (p: PoseId) => POSES.find((x) => x.id === p)!.name;

/** A view with the asset it shows and the check it belongs to. */
export interface ShownView { session: PhotoSession; view: PhotoView; asset: PhotoAsset; entry: BodyEntry | undefined; date: string }

/** Every photo, newest first (by check date, then capture time). Views whose asset record is missing are left out. */
export function allViews(body: BodyEntry[], sessions: PhotoSession[], assets: PhotoAsset[]): ShownView[] {
  const entries = new Map(body.map((b) => [b.id, b]));
  const files = new Map(assets.map((a) => [a.id, a]));
  const out: ShownView[] = [];
  for (const session of sessions) {
    const entry = entries.get(session.entryId);
    for (const view of session.views) {
      const asset = files.get(view.assetId);
      if (asset) out.push({ session, view, asset, entry, date: entry?.date ?? (session.capturedAt ?? '').slice(0, 10) });
    }
  }
  return out.sort((a, b) => b.date.localeCompare(a.date) || (b.view.capturedAt ?? '').localeCompare(a.view.capturedAt ?? ''));
}

/** The photos of one body check, in the order they were taken. */
export const viewsOf = (entryId: string, body: BodyEntry[], sessions: PhotoSession[], assets: PhotoAsset[]) =>
  allViews(body, sessions.filter((s) => s.entryId === entryId), assets).reverse();

// ---------- Protocol and pose queue ----------

/** The standard capture protocol: relaxed views plus double biceps, rear camera at 1×, portrait. */
export const PROTOCOL = { id: 'relaxed-v1', name: 'Relaxed + double biceps', camera: 'rear', zoom: 1, orientation: 'portrait' } as const;

/** The default queue for a side: front, side, back relaxed, then the two double-biceps poses. */
export function defaultQueue(side: 'right' | 'left'): PoseId[] {
  return ['front-relaxed', side === 'right' ? 'side-relaxed-right' : 'side-relaxed-left', 'back-relaxed', 'front-double-biceps', 'back-double-biceps'];
}

// ---------- Baseline ----------

/** A session taken with the protocol whose photos were all accepted as standardized. */
export const standardized = (s: PhotoSession) => s.source === 'camera' && s.views.length > 0 && s.views.every((v) => v.standardized);

const sessionDate = (s: PhotoSession, body: BodyEntry[]) => body.find((b) => b.id === s.entryId)?.date ?? (s.capturedAt ?? '').slice(0, 10);

/**
 * The baseline: the session the person chose, else the first standardized one. `lost` is true when the
 * chosen one was deleted, so the screen can say the baseline changed (never silently swapped).
 */
export function baselineOf(chosen: string | null, sessions: PhotoSession[], body: BodyEntry[]): { session: PhotoSession | null; chosen: boolean; lost: boolean } {
  const pick = chosen ? sessions.find((s) => s.id === chosen) : undefined;
  if (pick) return { session: pick, chosen: true, lost: false };
  const first = sessions.filter(standardized).sort((a, b) => sessionDate(a, body).localeCompare(sessionDate(b, body)) || (a.capturedAt ?? '').localeCompare(b.capturedAt ?? ''))[0] ?? null;
  return { session: first, chosen: false, lost: !!chosen };
}

// ---------- Comparing two photos ----------

type MatchStatus = 'same' | 'different' | 'unknown';
export interface MatchItem { key: 'pose' | 'camera' | 'zoom' | 'orientation' | 'protocol' | 'framing' | 'scale'; label: string; status: MatchStatus; detail: string }

/**
 * Whether two photos are fair to compare, item by item. Scale is never "same" from the photos alone: only
 * entered setups that agree make it "same setup", and even then nothing is measured from pixels.
 */
export function compareMatch(a: ShownView, b: ShownView): { items: MatchItem[]; comparable: boolean } {
  const sa = a.session.setup, sb = b.session.setup;
  const eq = (x: unknown, y: unknown): MatchStatus => (x === null || x === undefined || y === null || y === undefined ? 'unknown' : x === y ? 'same' : 'different');
  const pose: MatchStatus = a.view.pose === 'unknown' || b.view.pose === 'unknown' ? 'unknown' : a.view.pose === b.view.pose ? 'same' : 'different';
  const framed = a.view.quality?.framed, fb = b.view.quality?.framed;
  const framing: MatchStatus = framed === null || framed === undefined || fb === null || fb === undefined ? 'unknown' : framed && fb ? 'same' : 'different';
  const setupSame = sa && sb && sa.heightCm !== null && sb.heightCm !== null && sa.distanceCm !== null && sb.distanceCm !== null && sa.heightCm === sb.heightCm && sa.distanceCm === sb.distanceCm;
  const items: MatchItem[] = [
    { key: 'pose', label: 'Pose', status: pose, detail: pose === 'unknown' ? 'A photo is not labelled' : pose === 'same' ? poseName(a.view.pose) : `${poseName(a.view.pose)} vs ${poseName(b.view.pose)}` },
    { key: 'camera', label: 'Camera', status: eq(sa?.camera === 'unknown' ? null : sa?.camera, sb?.camera === 'unknown' ? null : sb?.camera), detail: 'Rear or front camera' },
    { key: 'zoom', label: 'Lens', status: eq(sa?.zoom, sb?.zoom), detail: 'Zoom factor' },
    { key: 'orientation', label: 'Portrait', status: eq(sa?.orientation === 'unknown' ? null : sa?.orientation, sb?.orientation === 'unknown' ? null : sb?.orientation), detail: 'Phone orientation' },
    { key: 'protocol', label: 'Protocol', status: eq(a.session.protocol === 'unknown' ? null : a.session.protocol, b.session.protocol === 'unknown' ? null : b.session.protocol), detail: 'How the session was taken' },
    { key: 'framing', label: 'Framing', status: framing, detail: 'Whole body inside the guide' },
    { key: 'scale', label: 'Scale', status: setupSame ? 'same' : 'unknown', detail: setupSame ? 'Same setup as entered (visual comparison only)' : 'Not known: visual comparison only, no sizes' },
  ];
  const comparable = items.every((i) => i.key === 'scale' || i.status === 'same') && a.view.standardized && b.view.standardized;
  return { items, comparable };
}

/** How a comparison photo is placed: moved, turned and zoomed evenly (one scale for both axes). */
export interface Placement { x: number; y: number; rotation: number; scale: number; /** The top leaned away (+) or closer (−), degrees: for a phone held higher or lower. */ tilt?: number }
export const IDENTITY: Placement = { x: 0, y: 0, rotation: 0, scale: 1 };

/**
 * Keeps a placement rigid: one scale for both axes (0.5 to 4), turned at most 15°. Each photo has its own,
 * set by hand to line them up (owner decision 2026-12-20: zoom each photo, not only with a known scale).
 */
export const SCALE = { min: 0.5, max: 4 };
/** The most a photo can be turned, and its top leaned, by hand (degrees). */
export const TURN = 15;
export const TILT = 25;
export function placement(p: Placement): Placement {
  return { x: p.x, y: p.y, rotation: Math.max(-TURN, Math.min(TURN, p.rotation)), scale: Math.min(SCALE.max, Math.max(SCALE.min, p.scale)), ...(p.tilt ? { tilt: Math.max(-TILT, Math.min(TILT, p.tilt)) } : {}) };
}

/**
 * Changed by hand so that the two are no longer like for like: zoomed to different sizes without a known common
 * scale, or leaned differently (a tilt narrows one end of the photo).
 */
export const sizedByHand = (a: Placement, b: Placement, scaleKnown: boolean) => (!scaleKnown && Math.abs(a.scale / b.scale - 1) > 0.01) || (a.tilt ?? 0) !== (b.tilt ?? 0);

// ---------- Evidence tracks and timeline ----------

export interface Checkpoint {
  entry: BodyEntry;
  sessions: PhotoSession[];
  views: number;
  standardizedViews: number;
  legacyOnly: boolean; // only older single photos, never labelled
  readings: number;
}

/** Every body check with what it holds, newest first. A check needs neither a weight nor photos. */
export function checkpoints(body: BodyEntry[], sessions: PhotoSession[]): Checkpoint[] {
  return [...body].sort((a, b) => b.date.localeCompare(a.date) || (b.time ?? '').localeCompare(a.time ?? '')).map((entry) => {
    const own = sessions.filter((s) => s.entryId === entry.id);
    const views = own.flatMap((s) => s.views);
    return {
      entry, sessions: own, views: views.length, standardizedViews: views.filter((v) => v.standardized).length,
      legacyOnly: own.length > 0 && own.every((s) => s.source === 'legacy'),
      readings: (entry.sites ?? []).reduce((n, r) => n + r.values.length, 0),
    };
  });
}

export interface TimelineFilter { kind: 'all' | 'photos' | 'measures'; comparableOnly: boolean; pose: PoseId | null; from: string | null; to: string | null }
export const NO_FILTER: TimelineFilter = { kind: 'all', comparableOnly: false, pose: null, from: null, to: null };

/** Filters are independent: each narrows the list on its own, and NO_FILTER puts it back. */
export function filterCheckpoints(list: Checkpoint[], f: TimelineFilter): Checkpoint[] {
  return list.filter((c) => {
    if (f.from && c.entry.date < f.from) return false;
    if (f.to && c.entry.date > f.to) return false;
    if (f.kind === 'photos' && !c.views) return false;
    if (f.kind === 'measures' && !c.readings && c.entry.waistCm === null && c.entry.armCm === null && c.entry.chestCm === null && c.entry.thighCm === null) return false;
    if (f.pose && !c.sessions.some((s) => s.views.some((v) => v.pose === f.pose))) return false;
    if (f.comparableOnly && !c.sessions.some(standardized)) return false;
    return true;
  });
}

/** One evidence track: dated points (or marks), gaps left as gaps. */
export interface Track { key: 'weight' | 'waist' | 'photos'; label: string; points: { date: string; value: number | null; standardized?: boolean }[] }

export function tracks(body: BodyEntry[], sessions: PhotoSession[], from: string): Track[] {
  const inRange = body.filter((b) => b.date >= from).sort((a, b) => a.date.localeCompare(b.date));
  return [
    { key: 'weight', label: 'Weight', points: inRange.filter((b) => b.weightKg !== null).map((b) => ({ date: b.date, value: b.weightKg })) },
    { key: 'waist', label: 'Waist', points: inRange.map((b) => ({ date: b.date, value: waistOf(b) })).filter((p) => p.value !== null) },
    { key: 'photos', label: 'Photos', points: inRange.flatMap((b) => sessions.filter((s) => s.entryId === b.id).map((s) => ({ date: b.date, value: null, standardized: standardized(s) }))) },
  ];
}

// ---------- Fortnightly reminder ----------


/**
 * The next body-check day on the chosen weekday, every `weeks` weeks counted from the anchor (the first such
 * day on or after it), on or after today. A snooze moves only the next reminder.
 */
export function nextCheckDay(anchor: string, day: number, weeks: number, today: string, snoozedUntil: string | null = null): string {
  // A snooze (or a skip) stands for the occurrence it moved, until its own day has passed.
  if (snoozedUntil && snoozedUntil >= today) return snoozedUntil;
  let first = anchor;
  while (dayOfWeek(first) !== day) first = addDays(first, 1);
  const period = 7 * Math.max(1, weeks);
  let due = first;
  if (due < today) {
    due = addDays(first, Math.ceil(daysBetween(first, today) / period) * period);
  }
  return due;
}

/** The body check of a date, if there is one (one check a day: photos, weight and readings join it). */
export const checkOn = (body: BodyEntry[], date: string) => body.find((b) => b.date === date);

type Reminder = { on: boolean; weekday: number; weeks: number; anchor: string | null; snoozedUntil: string | null };

/** The next day a check is due (null when the reminder is off). A day that already has a check counts as done. */
export function nextCheck(r: Reminder, body: BodyEntry[], today: string): string | null {
  if (!r.on) return null;
  let from = today;
  for (let i = 0; i < 3; i++) {
    const due = nextCheckDay(r.anchor ?? today, r.weekday, r.weeks, from, r.snoozedUntil && r.snoozedUntil >= from ? r.snoozedUntil : null);
    if (!checkOn(body, due)) return due;
    from = addDays(due, 1);
  }
  return null;
}

/** Skipping the coming check: the reminder moves to the regular one after it. */
export function skipCheck(r: Reminder, today: string): string {
  const due = nextCheckDay(r.anchor ?? today, r.weekday, r.weeks, today, r.snoozedUntil);
  return nextCheckDay(r.anchor ?? today, r.weekday, r.weeks, addDays(due, 1));
}
