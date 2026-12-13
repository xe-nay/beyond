// Left and right girths and skinfolds, read more than once, and what can honestly be said from them.
//
// - Each site keeps every reading taken; the value used is their median.
// - Corrected girth = girth (cm) − π × skinfold (mm) / 10, only where the skinfold is taken on the same
//   segment (upper arm with triceps, thigh with front thigh, calf with medial calf). It removes a ring of
//   skin and fat, not bone or water: an estimate of limb size, not "pure muscle".
// - Measurement error (technical error of measurement) from repeated readings of the same site:
//   TEM = √(Σd² / 2n) over pairs of readings; a change smaller than about 1.96 × √2 × TEM is within what
//   repeating the measurement alone can give. Below 5 pairs the error is not estimated.
// Weekly readings are best read as 4–8 week trends, not as proof of growth from one week to the next.
import type { BodyEntry, BodySite, SiteReading } from './types.ts';

export const SITES: { id: BodySite; name: string; kind: 'girth' | 'skinfold'; sided: boolean }[] = [
  { id: 'arm', name: 'Upper arm (relaxed)', kind: 'girth', sided: true },
  { id: 'arm-flexed', name: 'Upper arm (flexed)', kind: 'girth', sided: true },
  { id: 'forearm', name: 'Forearm', kind: 'girth', sided: true },
  { id: 'thigh', name: 'Mid thigh', kind: 'girth', sided: true },
  { id: 'calf', name: 'Calf', kind: 'girth', sided: true },
  { id: 'neck', name: 'Neck', kind: 'girth', sided: false },
  { id: 'shoulders', name: 'Shoulders', kind: 'girth', sided: false },
  { id: 'chest', name: 'Chest', kind: 'girth', sided: false },
  { id: 'waist', name: 'Waist (navel)', kind: 'girth', sided: false },
  { id: 'waist-iliac', name: 'Waist (hip bone)', kind: 'girth', sided: false },
  { id: 'hips', name: 'Hips', kind: 'girth', sided: false },
  { id: 'sf-triceps', name: 'Triceps skinfold', kind: 'skinfold', sided: true },
  { id: 'sf-biceps', name: 'Biceps skinfold', kind: 'skinfold', sided: true },
  { id: 'sf-thigh', name: 'Front thigh skinfold', kind: 'skinfold', sided: true },
  { id: 'sf-calf', name: 'Medial calf skinfold', kind: 'skinfold', sided: true },
  { id: 'sf-abdominal', name: 'Abdominal skinfold', kind: 'skinfold', sided: false },
  { id: 'sf-subscapular', name: 'Subscapular skinfold', kind: 'skinfold', sided: false },
];

type Side = SiteReading['side'];

/**
 * How each site is measured, versioned: a reading keeps its protocol id, and readings taken another way are
 * never paired or compared. Non-stretch tape, snug on the skin, read at the end of a normal breath out.
 */
const PROTOCOLS: Partial<Record<BodySite, { id: string; how: string }>> = {
  shoulders: { id: 'shoulders-deltoid-v1', how: 'Standing tall, arms relaxed at the sides: around both shoulders at the widest point of the deltoids, tape level. Easier with a helper.' },
  chest: { id: 'chest-nipple-v1', how: 'Standing, arms relaxed: around the chest at nipple level, tape level under the arms, at the end of a normal breath out.' },
  arm: { id: 'arm-mid-relaxed-v1', how: 'Arm hanging relaxed: halfway between the shoulder tip and the elbow (mark the midpoint), tape square to the arm.' },
  'arm-flexed': { id: 'arm-flexed-v1', how: 'Arm raised to the side, elbow bent, biceps tensed: around the peak, tape square to the arm. A separate measure from the relaxed arm.' },
  forearm: { id: 'forearm-max-relaxed-v1', how: 'Arm hanging relaxed, palm forward: at the widest point below the elbow. Move the tape up and down to find it.' },
  waist: { id: 'waist-navel-v1', how: 'Standing, belly relaxed: around the waist at the navel, tape level, at the end of a normal breath out.' },
  'waist-iliac': { id: 'waist-iliac-v1', how: 'Standing: just above the top of the hip bones (iliac crest), tape level, after a normal breath out. Never mixed with the navel waist.' },
  thigh: { id: 'thigh-mid-v1', how: 'Standing, weight on both legs: halfway between the hip crease and the top of the kneecap (mark it), tape level.' },
  calf: { id: 'calf-max-v1', how: 'Standing, weight on both feet: at the widest point of the calf. Move the tape up and down to find it.' },
  neck: { id: 'neck-v1', how: 'Just below the Adam\'s apple, tape slightly sloping down to the front.' },
  hips: { id: 'hips-max-v1', how: 'Feet together: around the widest point of the buttocks, tape level.' },
};
export const protocolOf = (site: BodySite) => PROTOCOLS[site] ?? { id: `${site}-v1`, how: 'Same spot, same posture, tape snug and level.' };

/** The guided measurement's sites, in order, with their sides; optional ones are hidden until asked for. */
export const GUIDED: { site: BodySite; sides: Side[]; optional?: boolean }[] = [
  { site: 'shoulders', sides: ['center'] },
  { site: 'chest', sides: ['center'] },
  { site: 'arm', sides: ['left', 'right'] },
  { site: 'forearm', sides: ['left', 'right'] },
  { site: 'waist', sides: ['center'] },
  { site: 'thigh', sides: ['left', 'right'] },
  { site: 'calf', sides: ['left', 'right'] },
  { site: 'arm-flexed', sides: ['left', 'right'], optional: true },
  { site: 'waist-iliac', sides: ['center'], optional: true },
];

/** Largest minus smallest reading (null with fewer than two). */
export const spreadOf = (v: number[]) => (v.length < 2 ? null : Math.round((Math.max(...v) - Math.min(...v)) * 100) / 100);
/** Two readings further apart than the setting: a third is suggested (never required). */
export const thirdSuggested = (v: number[], threshold: number) => v.length === 2 && spreadOf(v)! > threshold;

/** Girth and the skinfold taken on the same segment (only these pairs are corrected). */
export const PAIRS: Partial<Record<BodySite, BodySite>> = { arm: 'sf-triceps', thigh: 'sf-thigh', calf: 'sf-calf' };

export const median = (v: number[]) => {
  if (!v.length) return null;
  const s = [...v].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Girth (cm) less a ring of skinfold (mm): C − π·S/10. */
export const correctedGirth = (cm: number, mm: number) => cm - (Math.PI * mm) / 10;

/** A site's median on one side in one entry. */
export function reading(e: BodyEntry, site: BodySite, side: SiteReading['side']) {
  const r = e.sites?.find((x) => x.site === site && x.side === side);
  return r ? median(r.values) : null;
}

/** Waist at the navel: the median of its readings, else the quick value typed before readings existed. */
export const waistOf = (e: BodyEntry) => reading(e, 'waist', 'center') ?? e.waistCm ?? null;

/** Corrected girths of an entry, per side, where both the girth and its skinfold were taken. */
export function corrected(e: BodyEntry) {
  const out: { site: BodySite; side: SiteReading['side']; cm: number }[] = [];
  for (const [girth, fold] of Object.entries(PAIRS) as [BodySite, BodySite][]) {
    for (const side of ['left', 'right'] as const) {
      const c = reading(e, girth, side);
      const s = reading(e, fold, side);
      if (c !== null && s !== null) out.push({ site: girth, side, cm: Math.round(correctedGirth(c, s) * 100) / 100 });
    }
  }
  return out;
}

/** The measuring context of a site's latest reading (side as asked): what its error must be estimated within. */
export function latestContext(entries: BodyEntry[], site: BodySite, side?: Side): Context | null {
  const r = [...entries].sort((a, b) => b.date.localeCompare(a.date)).flatMap((e) => e.sites ?? []).find((x) => x.site === site && (side === undefined || x.side === side));
  return r ? { side: r.side, protocol: r.protocol, instrument: r.instrument, measurer: r.measurer } : null;
}

/** What must match for two readings to be paired or compared. Older readings without it form their own group. */
export interface Context { side?: Side; protocol?: string; instrument?: string; measurer?: 'self' | 'helper' }
export const sameContext = (r: SiteReading, c: Context) =>
  (c.side === undefined || r.side === c.side) && r.protocol === c.protocol && r.instrument === c.instrument && r.measurer === c.measurer;

const TEM_VERSION = 'tem-v1';

/**
 * Measurement error of a site from its repeated readings (the first two of each time it was measured):
 * TEM = √(Σd² / 2n), and MDC95 = 1.96 × √2 × TEM, the smallest change between two single readings worth
 * reading as real under independent, equal errors. Pairs are formed only within one context (side,
 * protocol, instrument, measurer) when one is given. Five pairs is a product minimum, not proof of
 * reliability; below it nothing is estimated. Applied to medians of several readings, MDC95 is a
 * provisional reference, not an exact interval.
 */
export function repeatability(entries: BodyEntry[], site: BodySite, context?: Context) {
  const d: number[] = [];
  for (const e of entries) for (const r of e.sites ?? []) if (r.site === site && r.values.length >= 2 && (!context || sameContext(r, context))) d.push(r.values[0] - r.values[1]);
  if (d.length < 5) return { pairs: d.length, tem: null, change: null, version: TEM_VERSION };
  const tem = Math.sqrt(d.reduce((n, x) => n + x * x, 0) / (2 * d.length));
  return { pairs: d.length, tem: Math.round(tem * 1000) / 1000, change: Math.round(1.96 * Math.SQRT2 * tem * 100) / 100, version: TEM_VERSION };
}

export interface SiteChange {
  site: BodySite;
  side: Side;
  first: { date: string; cm: number };
  last: { date: string; cm: number };
  delta: number;
  /** The change needed to be read as real (MDC95); null when not estimated. */
  limit: number | null;
  pairs: number;
  verdict: 'beyond' | 'within' | 'notEstimated';
  why: string;
}

/**
 * The change at a site and side over the entries given (a window), against the measurement error of the
 * same context (protocol, instrument, measurer as the latest reading). Readings taken another way are left
 * out, never mixed. Null when there is no reading.
 */
export function changeOf(range: BodyEntry[], all: BodyEntry[], site: BodySite, side: Side): SiteChange | null {
  const rows = range.flatMap((e) => (e.sites ?? []).filter((r) => r.site === site && r.side === side && r.values.length).map((r) => ({ date: e.date, r }))).sort((a, b) => a.date.localeCompare(b.date));
  if (!rows.length) return null;
  const lastRow = rows[rows.length - 1];
  const ctx: Context = { side, protocol: lastRow.r.protocol, instrument: lastRow.r.instrument, measurer: lastRow.r.measurer };
  const same = rows.filter((x) => sameContext(x.r, ctx));
  const first = same[0];
  const cm = (r: SiteReading) => median(r.values)!;
  const rep = repeatability(all, site, ctx);
  const delta = Math.round((cm(lastRow.r) - cm(first.r)) * 100) / 100;
  const base = { site, side, first: { date: first.date, cm: cm(first.r) }, last: { date: lastRow.date, cm: cm(lastRow.r) }, delta, limit: rep.change, pairs: rep.pairs };
  if (same.length < 2) return { ...base, verdict: 'notEstimated', why: rows.length > same.length ? 'Earlier readings were taken another way: not compared' : 'One measurement so far' };
  if (rep.change === null) return { ...base, verdict: 'notEstimated', why: `Measurement error not known yet (${rep.pairs} of 5 repeat pairs)` };
  return Math.abs(delta) <= rep.change
    ? { ...base, verdict: 'within', why: `Within the provisional measurement error (±${rep.change} cm, from ${rep.pairs} repeat pairs)` }
    : { ...base, verdict: 'beyond', why: `Beyond the provisional measurement error (±${rep.change} cm, from ${rep.pairs} repeat pairs)` };
}

/**
 * The left–right difference worth reading as real: 1.96 × √(TEM_left² + TEM_right²), both sides' errors
 * counted. Null unless both sides have enough pairs in the given context.
 */
export function sidesLimit(entries: BodyEntry[], site: BodySite, context: Omit<Context, 'side'> = {}) {
  const l = repeatability(entries, site, { ...context, side: 'left' });
  const r = repeatability(entries, site, { ...context, side: 'right' });
  if (l.tem === null || r.tem === null) return null;
  return Math.round(1.96 * Math.sqrt(l.tem ** 2 + r.tem ** 2) * 100) / 100;
}

/** Reads typed readings: "34.2 34,0 / 34.1" → [34.2, 34, 34.1] (space, slash or semicolon between them). */
export function readReadings(text: string, lo: number, hi: number) {
  return text.split(/[\s/;]+/).map((t) => parseFloat(t.replace(',', '.'))).filter((v) => Number.isFinite(v) && v >= lo && v <= hi);
}
