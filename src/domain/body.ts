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
  { id: 'hips', name: 'Hips', kind: 'girth', sided: false },
  { id: 'sf-triceps', name: 'Triceps skinfold', kind: 'skinfold', sided: true },
  { id: 'sf-biceps', name: 'Biceps skinfold', kind: 'skinfold', sided: true },
  { id: 'sf-thigh', name: 'Front thigh skinfold', kind: 'skinfold', sided: true },
  { id: 'sf-calf', name: 'Medial calf skinfold', kind: 'skinfold', sided: true },
  { id: 'sf-abdominal', name: 'Abdominal skinfold', kind: 'skinfold', sided: false },
  { id: 'sf-subscapular', name: 'Subscapular skinfold', kind: 'skinfold', sided: false },
];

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

/**
 * Measurement error of a site from all its repeated readings (the first two of each time it was
 * measured): TEM and the smallest change worth reading as real. Null when fewer than 5 pairs.
 */
export function repeatability(entries: BodyEntry[], site: BodySite) {
  const d: number[] = [];
  for (const e of entries) for (const r of e.sites ?? []) if (r.site === site && r.values.length >= 2) d.push(r.values[0] - r.values[1]);
  if (d.length < 5) return { pairs: d.length, tem: null, change: null };
  const tem = Math.sqrt(d.reduce((n, x) => n + x * x, 0) / (2 * d.length));
  return { pairs: d.length, tem: Math.round(tem * 1000) / 1000, change: Math.round(1.96 * Math.SQRT2 * tem * 100) / 100 };
}

/** Reads typed readings: "34.2 34,0 / 34.1" → [34.2, 34, 34.1] (space, slash or semicolon between them). */
export function readReadings(text: string, lo: number, hi: number) {
  return text.split(/[\s/;]+/).map((t) => parseFloat(t.replace(',', '.'))).filter((v) => Number.isFinite(v) && v >= lo && v <= hi);
}
