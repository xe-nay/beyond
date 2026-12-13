// Nutrient reference values for adults (final specification P4, N04–N06), versioned by authority. Never
// mixed silently: one profile at a time, each value with its kind, unit, scope and source.
//
// US (default): Food and Nutrition Board / NIH Office of Dietary Supplements, health-professional fact sheets
//   (ods.od.nih.gov/factsheets/<Nutrient>-HealthProfessional/), adults 19–50. RDA or AI, and the UL with its
//   scope: "total" (food and supplements), "supplemental" (supplements and fortified foods only: magnesium,
//   folic acid, niacin, vitamin E), or "form" (preformed vitamin A only: not evaluable from totals).
// EFSA: "Overview on Tolerable Upper Intake Levels as derived by the SCF and the EFSA NDA Panel", version 11,
//   August 2025 (efsa.europa.eu, ul-summary-report). Adult ULs only: EFSA's intake references (PRI/AI) were
//   not verified from an EFSA source, so none are given (null), and the screen says so.
import type { MicroUnit } from './micros.ts';

export type Authority = 'US' | 'EFSA';
type Scope = 'total' | 'supplemental' | 'form';
type Sex = 'male' | 'female';

export interface Reference {
  key: string;
  unit: MicroUnit;
  /** RDA/PRI or AI for the sex (null when not given by this profile). */
  intake: { kind: 'RDA' | 'AI' | 'PRI'; male: number; female: number } | null;
  /** Upper level: a UL, a "safe level" (EFSA, more limited), or a "chronic disease risk reduction" level (US sodium). */
  upper: { value: number; kind: 'UL' | 'safe' | 'CDRR'; scope: Scope; note?: string } | null;
  source: string;
}

const US = 'FNB / NIH ODS fact sheet, adults 19–50';
const EFSA = 'EFSA UL overview v11 (Aug 2025), adults';

const us: Reference[] = [
  { key: 'sodium', unit: 'mg', intake: { kind: 'AI', male: 1500, female: 1500 }, upper: { value: 2300, kind: 'CDRR', scope: 'total', note: 'Above it, lowering intake reduces chronic disease risk' }, source: US },
  { key: 'potassium', unit: 'mg', intake: { kind: 'AI', male: 3400, female: 2600 }, upper: null, source: US },
  { key: 'calcium', unit: 'mg', intake: { kind: 'RDA', male: 1000, female: 1000 }, upper: { value: 2500, kind: 'UL', scope: 'total' }, source: US },
  { key: 'magnesium', unit: 'mg', intake: { kind: 'RDA', male: 420, female: 320 }, upper: { value: 350, kind: 'UL', scope: 'supplemental', note: 'Supplements and medicines only, not food' }, source: `${US} (31–50 intake; 19–30: 400/310)` },
  { key: 'iron', unit: 'mg', intake: { kind: 'RDA', male: 8, female: 18 }, upper: { value: 45, kind: 'UL', scope: 'total' }, source: US },
  { key: 'zinc', unit: 'mg', intake: { kind: 'RDA', male: 11, female: 8 }, upper: { value: 40, kind: 'UL', scope: 'total' }, source: US },
  { key: 'phosphorus', unit: 'mg', intake: { kind: 'RDA', male: 700, female: 700 }, upper: { value: 4000, kind: 'UL', scope: 'total' }, source: US },
  { key: 'selenium', unit: 'µg', intake: { kind: 'RDA', male: 55, female: 55 }, upper: { value: 400, kind: 'UL', scope: 'total' }, source: US },
  { key: 'iodine', unit: 'µg', intake: { kind: 'RDA', male: 150, female: 150 }, upper: { value: 1100, kind: 'UL', scope: 'total' }, source: US },
  { key: 'vitaminA', unit: 'µg', intake: { kind: 'RDA', male: 900, female: 700 }, upper: { value: 3000, kind: 'UL', scope: 'form', note: 'Preformed vitamin A (retinol) only' }, source: US },
  { key: 'vitaminC', unit: 'mg', intake: { kind: 'RDA', male: 90, female: 75 }, upper: { value: 2000, kind: 'UL', scope: 'total' }, source: US },
  { key: 'vitaminD', unit: 'µg', intake: { kind: 'RDA', male: 15, female: 15 }, upper: { value: 100, kind: 'UL', scope: 'total' }, source: US },
  { key: 'vitaminE', unit: 'mg', intake: { kind: 'RDA', male: 15, female: 15 }, upper: { value: 1000, kind: 'UL', scope: 'supplemental', note: 'Supplemental alpha-tocopherol only' }, source: US },
  { key: 'vitaminK', unit: 'µg', intake: { kind: 'AI', male: 120, female: 90 }, upper: null, source: US },
  { key: 'b1', unit: 'mg', intake: { kind: 'RDA', male: 1.2, female: 1.1 }, upper: null, source: US },
  { key: 'b2', unit: 'mg', intake: { kind: 'RDA', male: 1.3, female: 1.1 }, upper: null, source: US },
  { key: 'b3', unit: 'mg', intake: { kind: 'RDA', male: 16, female: 14 }, upper: { value: 35, kind: 'UL', scope: 'supplemental', note: 'Supplements and fortified foods only' }, source: US },
  { key: 'b6', unit: 'mg', intake: { kind: 'RDA', male: 1.3, female: 1.3 }, upper: { value: 100, kind: 'UL', scope: 'total' }, source: US },
  { key: 'folate', unit: 'µg', intake: { kind: 'RDA', male: 400, female: 400 }, upper: { value: 1000, kind: 'UL', scope: 'supplemental', note: 'Folic acid from supplements and fortified foods only' }, source: US },
  { key: 'b12', unit: 'µg', intake: { kind: 'RDA', male: 2.4, female: 2.4 }, upper: null, source: US },
];

const efsa: Reference[] = [
  { key: 'calcium', unit: 'mg', intake: null, upper: { value: 2500, kind: 'UL', scope: 'total' }, source: EFSA },
  { key: 'iodine', unit: 'µg', intake: null, upper: { value: 600, kind: 'UL', scope: 'total' }, source: EFSA },
  { key: 'iron', unit: 'mg', intake: null, upper: { value: 40, kind: 'safe', scope: 'total', note: 'A safe level of intake, not a UL' }, source: EFSA },
  { key: 'magnesium', unit: 'mg', intake: null, upper: { value: 250, kind: 'UL', scope: 'supplemental', note: 'Readily dissociable salts and MgO in supplements, water or added to foods; not magnesium naturally in food' }, source: EFSA },
  { key: 'selenium', unit: 'µg', intake: null, upper: { value: 255, kind: 'UL', scope: 'total' }, source: EFSA },
  { key: 'zinc', unit: 'mg', intake: null, upper: { value: 25, kind: 'UL', scope: 'total' }, source: EFSA },
  { key: 'folate', unit: 'µg', intake: null, upper: { value: 1000, kind: 'UL', scope: 'supplemental', note: 'Added folic acid and methylfolate salts only; not folate naturally in food' }, source: EFSA },
  { key: 'vitaminA', unit: 'µg', intake: null, upper: { value: 3000, kind: 'UL', scope: 'form', note: 'Preformed vitamin A (retinol and retinyl esters) only' }, source: EFSA },
  { key: 'b6', unit: 'mg', intake: null, upper: { value: 12, kind: 'UL', scope: 'total' }, source: EFSA },
  { key: 'vitaminE', unit: 'mg', intake: null, upper: { value: 300, kind: 'UL', scope: 'total', note: 'Under review by EFSA' }, source: EFSA },
  { key: 'vitaminD', unit: 'µg', intake: null, upper: { value: 100, kind: 'UL', scope: 'total' }, source: EFSA },
  { key: 'b3', unit: 'mg', intake: null, upper: { value: 10, kind: 'UL', scope: 'form', note: 'Nicotinic acid 10 mg; nicotinamide 900 mg: the form is not known here' }, source: EFSA },
];

export const REFERENCE_VERSION = { US: 'fnb-ods-2025', EFSA: 'efsa-ul-v11-2025-08' } as const;
const referencesOf = (a: Authority) => (a === 'US' ? us : efsa);
export const referenceOf = (a: Authority, key: string) => referencesOf(a).find((r) => r.key === key) ?? null;
export const intakeFor = (r: Reference | null, sex: Sex | null) => (r?.intake && sex ? r.intake[sex] : null);
