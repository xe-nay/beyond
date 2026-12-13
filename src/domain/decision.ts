// Decision files (final specification P5, I02–I03): what an outside coach (an AI chat) sends back after a
// coach export. Format "beyond-decision" version 1 wraps what the existing formats cannot say:
//   training   a plan patch exactly as "beyond-training-patch" v1 (planV2.readPatch: stale revisions, history,
//              unknown fields and invalid references refused; applied whole, all or nothing)
//   nutrition  new daily targets, only if the targets are still the ones the coach saw, your own review would
//              be allowed now (energy.ts: every 14 days, enough complete days and weigh-ins, at most 150 kcal),
//              macros add up (4/4/9) and stay within safety bounds; the screen asks about illness, as the review does
//   reminders  suggestions to check in or measure: never observations, never history
// Groups are independent and ticked one by one. Applying is atomic; a decision id already applied is
// refused (idempotent); there is no code, script or link to run.
import { ENERGY_DEFAULTS, energyReview, macroKcal } from './energy.ts';
import { readPatch, type PatchPreview, type PlanFile } from './planV2.ts';
import type { BodyEntry, Exercise, FoodEntry, NutritionTargets, Session } from './types.ts';

export type GroupKey = 'training' | 'nutrition' | 'reminders';
export interface DecisionPreview {
  id: string;
  rationale: string;
  basedOn: string;
  training: PatchPreview | null;
  nutrition: { from: NutritionTargets; to: NutritionTargets; why: string } | null;
  reminders: { kind: 'bodyCheck' | 'checkIn'; text: string }[];
  errors: string[];
}

const ID = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/;
/** Macros may differ from the calorie target by rounding only (whole grams: under 10 kcal; 25 allowed). */
const MACRO_SLACK = 25;
/** Safety bounds per kg of bodyweight when it is known: never an extreme intake (product bounds, see the log). */
const PROTEIN_G_PER_KG: [number, number] = [1.2, 3];
const FAT_MIN_G_PER_KG = 0.5;

export function readDecision(text: string, all: Exercise[], x: { sessions: Session[]; planFiles: Record<string, PlanFile>; targets: NutritionTargets; exports: string[]; receipts: { id: string }[]; lastReviewAt: string | null; weightKg: number | null; today: string; food: { entries: FoodEntry[]; complete: Record<string, boolean>; body: BodyEntry[]; bandPct: [number, number] } }): DecisionPreview {
  const errors: string[] = [];
  const out: DecisionPreview = { id: '', rationale: '', basedOn: '', training: null, nutrition: null, reminders: [], errors };
  let f: any;
  try { f = JSON.parse(text); } catch { errors.push('$: not valid JSON'); return out; }
  const keys = ['format', 'version', 'id', 'createdAt', 'basedOn', 'rationale', 'training', 'nutrition', 'reminders'];
  for (const k of Object.keys(f ?? {})) if (!keys.includes(k)) errors.push(`$.${k}: unknown field (remove it)`);
  if (f?.format !== 'beyond-decision') errors.push('$.format: expected "beyond-decision"');
  if (f?.version !== 1) errors.push('$.version: expected 1');
  if (typeof f?.id !== 'string' || !ID.test(f.id)) errors.push('$.id: an id (letters, digits, . _ : -)');
  else if (x.receipts.some((r) => r.id === f.id)) errors.push(`$.id: decision ${f.id} was already applied`);
  if (typeof f?.createdAt !== 'string' || Number.isNaN(Date.parse(f.createdAt))) errors.push('$.createdAt: an ISO date-time');
  // Made from an export this iPhone produced (its exportedAt): a decision about someone else's data is refused.
  if (typeof f?.basedOn !== 'string' || !x.exports.includes(f.basedOn)) errors.push('$.basedOn: the exportedAt of a coach export made on this iPhone');
  if (typeof f?.rationale !== 'string' || !f.rationale.trim() || f.rationale.length > 2000) errors.push('$.rationale: why, in words (up to 2000 characters)');
  if (f?.training === undefined && f?.nutrition === undefined && f?.reminders === undefined) errors.push('$: nothing to decide (training, nutrition or reminders)');
  out.id = String(f?.id ?? '');
  out.rationale = String(f?.rationale ?? '');
  out.basedOn = String(f?.basedOn ?? '');

  if (f?.training !== undefined) {
    const p = readPatch(JSON.stringify(f.training), all, { sessions: x.sessions, planFiles: x.planFiles });
    if (p.errors.length) errors.push(...p.errors.map((e) => `$.training: ${e}`));
    else out.training = p;
  }
  if (f?.nutrition !== undefined) {
    const n = f.nutrition;
    const nk = ['expectCurrent', 'kcal', 'protein', 'carbs', 'fat', 'why'];
    for (const k of Object.keys(n ?? {})) if (!nk.includes(k)) errors.push(`$.nutrition.${k}: unknown field`);
    const num = (v: unknown, lo: number, hi: number, path: string) => { if (typeof v !== 'number' || !Number.isFinite(v) || v < lo || v > hi) { errors.push(`${path}: a number from ${lo} to ${hi}`); return null; } return Math.round(v); };
    const to = { kcal: num(n?.kcal, 1200, 6000, '$.nutrition.kcal'), protein: num(n?.protein, 40, 400, '$.nutrition.protein'), carbs: num(n?.carbs, 0, 900, '$.nutrition.carbs'), fat: num(n?.fat, 30, 300, '$.nutrition.fat') };
    // Stale unless all four targets are still the ones in the export the coach read.
    const e = n?.expectCurrent;
    if (!e || ['kcal', 'protein', 'carbs', 'fat'].some((k) => e[k] !== x.targets[k as keyof NutritionTargets])) errors.push(`$.nutrition.expectCurrent: your targets are now ${x.targets.kcal} kcal, P ${x.targets.protein}, C ${x.targets.carbs}, F ${x.targets.fat} (the decision is stale or incomplete)`);
    // The same gate as your own review (energy.ts): 14 days apart, enough complete days and spread weigh-ins.
    for (const r of energyReview(x.food.entries, x.food.complete, x.food.body, x.targets, x.today, { ...ENERGY_DEFAULTS, bandPct: x.food.bandPct }, { lastReviewAt: x.lastReviewAt, ill: null }).reasons) errors.push(`$.nutrition: ${r}`);
    if (to.kcal !== null && Math.abs(to.kcal - x.targets.kcal) > ENERGY_DEFAULTS.maxKcal) errors.push(`$.nutrition.kcal: a change of at most ${ENERGY_DEFAULTS.maxKcal} kcal a day per review`);
    if (to.kcal !== null && to.protein !== null && to.carbs !== null && to.fat !== null && Math.abs(macroKcal(to as NutritionTargets) - to.kcal) > MACRO_SLACK) errors.push(`$.nutrition: protein, carbs and fat make ${macroKcal(to as NutritionTargets)} kcal (4/4/9), not ${to.kcal}`);
    if (x.weightKg && to.protein !== null && (to.protein < PROTEIN_G_PER_KG[0] * x.weightKg || to.protein > PROTEIN_G_PER_KG[1] * x.weightKg)) errors.push(`$.nutrition.protein: ${PROTEIN_G_PER_KG[0]}–${PROTEIN_G_PER_KG[1]} g per kg of bodyweight`);
    if (x.weightKg && to.fat !== null && to.fat < FAT_MIN_G_PER_KG * x.weightKg) errors.push(`$.nutrition.fat: at least ${FAT_MIN_G_PER_KG} g per kg of bodyweight`);
    if (typeof n?.why !== 'string' || !n.why.trim()) errors.push('$.nutrition.why: why, in words');
    if (Object.values(to).every((v) => v !== null) && !errors.some((e) => e.startsWith('$.nutrition'))) out.nutrition = { from: x.targets, to: to as NutritionTargets, why: n.why };
  }
  if (f?.reminders !== undefined) {
    if (!Array.isArray(f.reminders) || f.reminders.length > 5) errors.push('$.reminders: a list of up to 5');
    else f.reminders.forEach((r: any, i: number) => {
      for (const k of Object.keys(r ?? {})) if (!['kind', 'text'].includes(k)) errors.push(`$.reminders[${i}].${k}: unknown field`);
      if (r?.kind !== 'bodyCheck' && r?.kind !== 'checkIn') errors.push(`$.reminders[${i}].kind: "bodyCheck" or "checkIn"`);
      if (typeof r?.text !== 'string' || !r.text.trim() || r.text.length > 200) errors.push(`$.reminders[${i}].text: up to 200 characters`);
      else if (r.kind === 'bodyCheck' || r.kind === 'checkIn') out.reminders.push({ kind: r.kind, text: r.text });
    });
  }
  return out;
}

/** The groups that can be ticked (each one whole). Nothing is applicable while the file has errors. */
export const groupsOf = (d: DecisionPreview): GroupKey[] => (d.errors.length ? [] : ([d.training && 'training', d.nutrition && 'nutrition', d.reminders.length && 'reminders'].filter(Boolean) as GroupKey[]));
