// The export for an AI coach (ChatGPT, Claude...): one JSON file with what was planned and what was
// done, set by set, so the next plan can be written from facts. Format "beyond-coach-export" version 1
// (docs/beyond-v2/schemas/coach-export-v1.schema.json).
//
// Every value says where it comes from (entered by you, imported, or worked out by the app); anything
// unknown is null or left out, never made up. No photos, no name, no keys: only training data and the
// modules chosen. Nothing is sent anywhere by the app; the file is shared by you.
import { coverage, fractional, MUSCLES, TAXONOMY_VERSION, weekOf, type Muscle } from './taxonomy.ts';
import type { BodyEntry, CardioSession, Exercise, FoodEntry, Profile, RecoveryCheck, Session, SetTarget } from './types.ts';
import type { PlanFile } from './planV2.ts';

export type Module = 'plans' | 'workouts' | 'cardio' | 'body' | 'readiness' | 'nutrition' | 'coverage';
export const MODULES: { id: Module; label: string; detail: string }[] = [
  { id: 'plans', label: 'Plan ahead', detail: 'Workouts planned in the range, as an editable version 2 plan' },
  { id: 'workouts', label: 'Workouts done', detail: 'Every set with its target, weight, reps, RIR and rest' },
  { id: 'cardio', label: 'Cardio', detail: 'Sessions, minutes, distance, effort' },
  { id: 'coverage', label: 'Muscle coverage', detail: 'Weekly direct and secondary sets per muscle' },
  { id: 'body', label: 'Body measurements', detail: 'Weight and girths (photos are never included)' },
  { id: 'readiness', label: 'Check-ins', detail: 'Sleep, energy, soreness, stress' },
  { id: 'nutrition', label: 'Nutrition', detail: 'Daily calories and macros' },
];

export const FEATURES = [
  'strength.perSetTargets', 'strength.topSet', 'strength.backOff', 'load.auto', 'load.fixedKg', 'load.relative',
  'extension.dropSet', 'extension.restPause', 'group.superset', 'group.giantSet', 'group.circuit',
  'warmups.percent', 'exercise.setup', 'exercise.alternatives', 'exercise.priority', 'rules.suggestOnly',
  'patch.replaceExercise', 'patch.replaceSet', 'patch.addExtension', 'patch.removeExtension',
  'cardio.machines', 'cardio.segments', 'cardio.gpsPace', 'rest.days', 'history.v1Performed', 'unilateral.sides',
];

const ID = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/;
const safeId = (s: string) => (ID.test(s) ? s : s.replace(/[^A-Za-z0-9_.:-]/g, '-').replace(/^[^A-Za-z0-9]+/, 'x').slice(0, 128));
const r1 = (v: number) => Math.round(v * 10) / 10;

interface Input {
  profile: Profile; sessions: Session[]; cardio: CardioSession[]; body: BodyEntry[]; checks: RecoveryCheck[]; entries: FoodEntry[];
  planFiles: Record<string, PlanFile>; exercises: Exercise[];
}

/** The imported plan file a session came from (its id starts with "imp-<file>-"), with the entry id inside it. */
function origin(id: string, files: Record<string, PlanFile>) {
  const f = Object.keys(files).filter((k) => id.startsWith(`imp-${k}-`)).sort((a, b) => b.length - a.length)[0];
  return f ? { programId: f, entryId: id.slice(`imp-${f}-`.length), revision: files[f].revision } : { programId: 'app', entryId: id, revision: 1 };
}

const workingSet = (t: SetTarget) => ({
  id: t.id, type: t.kind, minReps: t.minReps, maxReps: t.maxReps, rir: t.rir, restSeconds: Math.max(15, t.restSeconds),
  load: t.load.mode === 'relative' ? { mode: 'relative', referenceSetId: t.load.ref, percent: t.load.percent } : t.load,
  ...(t.extensions?.length ? { extensions: t.extensions.map((e) => (e.kind === 'drop'
    ? { id: e.id, type: 'dropSet', loadPercent: e.loadPercent ?? 80, restBeforeSeconds: 0, rir: e.rir, maxReps: e.maxReps, optional: e.optional }
    : { id: e.id, type: 'restPause', restBeforeSeconds: Math.min(60, Math.max(5, e.restBeforeSeconds)), rir: e.rir, maxReps: e.maxReps, optional: e.optional })) } : {}),
});

/** Planned sessions as a version 2 plan an AI can edit and send back (same ids: it updates, not doubles). */
export function planSnapshot(sessions: Session[], cardio: CardioSession[], from: string, to: string, files: Record<string, PlanFile>, byId: Record<string, Exercise>) {
  const entries: unknown[] = [];
  for (const s of sessions) {
    if (s.date < from || s.date > to || s.startedAt || s.finishedAt || !s.plan.length) continue;
    const used = new Set<string>();
    const occ = (p: Session['plan'][number]) => {
      let id = safeId(p.occurrence ?? p.exerciseId);
      while (used.has(id)) id = `${id}-2`;
      used.add(id);
      return id;
    };
    const ids = s.plan.map(occ);
    entries.push({
      id: safeId(origin(s.id, files).entryId), date: s.date, type: 'strength', name: s.name,
      ...(s.notes ? { notes: s.notes } : {}), ...(s.objective ? { objective: s.objective } : {}), ...(s.durationTargetMinutes ? { durationTargetMinutes: s.durationTargetMinutes } : {}),
      exercises: s.plan.map((p, k) => {
        const sets: SetTarget[] = p.setPlan ?? Array.from({ length: p.sets }, (_, i) => ({ id: `${ids[k]}-s${i + 1}`, kind: 'working' as const, minReps: p.minReps, maxReps: p.maxReps, rir: p.rir, restSeconds: p.restSeconds, load: p.loadKg !== null ? { mode: 'fixedKg' as const, kg: p.loadKg } : { mode: 'auto' as const } }));
        // A version 1 technique becomes explicit steps on the sets it applies to.
        const withTech = !p.setPlan && p.technique ? sets.map((t, i) => (p.technique!.on === 'all' || i === sets.length - 1 ? { ...t, extensions: Array.from({ length: p.technique!.count }, (_, q) => (p.technique!.kind === 'drop'
          ? { id: `${t.id}-d${q + 1}`, kind: 'drop' as const, loadPercent: 100 - (p.technique!.dropPercent ?? 20), restBeforeSeconds: 0, rir: 0, maxReps: 30, optional: true }
          : { id: `${t.id}-rp${q + 1}`, kind: 'restPause' as const, restBeforeSeconds: p.technique!.restSeconds ?? 15, rir: 0, maxReps: 15, optional: true })) } : t)) : sets;
        return {
          id: ids[k], name: byId[p.exerciseId]?.name ?? p.exerciseId, exerciseId: p.exerciseId,
          ...(p.priority ? { priority: p.priority } : {}),
          ...(p.setup || p.attachment ? { setup: { ...p.setup, ...(p.attachment ? { attachment: p.attachment } : {}) } } : {}),
          ...(p.notes ? { notes: p.notes } : {}),
          ...(p.warmups?.length ? { warmups: p.warmups.map((w) => ({ percent: Math.round(w.share * 100), reps: w.reps, restSeconds: w.rest ?? 60 })) } : {}),
          workingSets: withTech.map(workingSet),
          ...(p.alternatives?.length ? { alternatives: p.alternatives.map((a) => ({ name: byId[a.exerciseId]?.name ?? a.exerciseId, reason: a.reason, loadMode: 'independent' })) } : {}),
        };
      }),
      ...(s.groups?.length ? { groups: s.groups.map((g) => ({ id: safeId(g.id), type: g.type === 'giant' ? 'giantSet' : g.type, members: g.members.map((m) => ids[s.plan.findIndex((p) => p.exerciseId === m)]).filter(Boolean), rounds: g.rounds, transitionSeconds: g.transitionSeconds, restBetweenRoundsSeconds: g.roundRestSeconds })) } : {}),
    });
  }
  for (const c of cardio) {
    if (c.date < from || c.date > to || c.completed || !c.plan) continue;
    const p = c.plan;
    entries.push({ id: safeId(origin(c.id, files).entryId), date: c.date, type: 'cardio', ...(c.name ? { name: c.name } : {}), intervals: {
      activityType: p.activity, ...(p.machine ? { machine: p.machine } : {}), rounds: p.rounds, warmupSeconds: p.warmupSeconds, workSeconds: p.workSeconds, recoverySeconds: p.recoverySeconds, cooldownSeconds: p.cooldownSeconds,
      ...(p.segments ? { segments: p.segments } : {}),
    } });
  }
  entries.sort((a: any, b: any) => a.date.localeCompare(b.date));
  return { format: 'beyond-training', version: 2, id: 'beyond-export', revision: 1, name: `Plan ${from} to ${to}`, entries };
}

/** Builds the export for the dates from `from` to `to` (both included) with the chosen modules. */
export function buildCoachExport(x: Input, from: string, to: string, modules: Module[], now = new Date()) {
  const byId = Object.fromEntries(x.exercises.map((e) => [e.id, e]));
  const on = (m: Module) => modules.includes(m);
  const inRange = (d: string) => d >= from && d <= to;
  const done = x.sessions.filter((s) => inRange(s.date) && (s.finishedAt || s.sets.length));
  const out: Record<string, unknown> = {
    format: 'beyond-coach-export', version: 1, exportedAt: now.toISOString(),
    capabilities: { planVersions: [1, 2], features: FEATURES, catalogVersion: `beyond-catalog-${x.exercises.length}` },
    profile: { goal: x.profile.goal, priorityMuscles: [], excludedExercises: [], equipment: x.profile.equipment, experience: x.profile.experience, unit: x.profile.unit, trainingDaysPerWeek: x.profile.days, minutesPerSession: x.profile.minutes },
    range: { from, to, modules, taxonomy: TAXONOMY_VERSION },
    planSnapshots: on('plans') ? [planSnapshot(x.sessions, x.cardio, from, to, x.planFiles, byId)] : [],
    sessions: on('workouts') ? done.map((s) => {
      const o = origin(s.id, x.planFiles);
      return {
        id: safeId(s.id), entryId: safeId(o.entryId), programId: safeId(o.programId), revision: o.revision,
        startedAt: s.startedAt ?? `${s.date}T12:00:00.000Z`, finishedAt: s.finishedAt ?? s.startedAt ?? `${s.date}T12:00:00.000Z`,
        date: s.date, name: s.name, sessionRpe: s.sessionRpe, notes: s.notes || null, timesEstimated: !s.startedAt,
        skipped: s.skipped ?? [], adjustments: s.adjustments ?? [],
        sets: s.sets.map((y) => ({
          id: safeId(y.id), setId: safeId(y.target?.setId ?? y.target?.extensionId ?? y.id), exerciseId: y.exerciseId, exerciseName: byId[y.exerciseId]?.name ?? y.exerciseId,
          type: y.warmup ? 'warmup' : y.technique === 'drop' ? 'dropSet' : y.technique === 'restPause' ? 'restPause' : 'working',
          ...(y.target?.kind && y.target.kind !== 'extension' ? { role: y.target.kind } : {}),
          loadKg: y.loadKg, reps: y.reps, rir: y.rir, implements: y.implements ?? 1,
          ...(y.sides ? { side: 'bilateral', sides: { left: { kg: y.sides.l.kg, reps: y.sides.l.reps }, right: { kg: y.sides.r.kg, reps: y.sides.r.reps } } } : {}),
          ...(y.bodyKg !== undefined ? { bodyKg: y.bodyKg } : {}), ...(y.attachment ? { attachment: y.attachment } : {}),
          actualRestSeconds: y.restSeconds === null ? null : Math.round(y.restSeconds), completedAt: y.completedAt,
          ...(y.target ? { target: { minReps: Math.max(1, y.target.minReps), maxReps: Math.max(1, Math.min(50, y.target.maxReps)), rir: y.target.rir, ...(y.target.kg !== undefined && y.target.kg !== null ? { kg: r1(y.target.kg) } : {}) } } : {}),
          source: s.source === 'import' ? 'imported' : 'userReported',
        })),
      };
    }) : [],
  };
  if (on('cardio')) out.cardio = x.cardio.filter((c) => inRange(c.date)).map((c) => ({ id: safeId(c.id), date: c.date, activity: c.activity, name: c.name ?? null, completed: c.completed, minutes: c.minutes, distanceKm: c.distanceKm, rpe: c.rpe, avgHr: c.avgHr, notes: c.notes || null, source: 'userReported' }));
  if (on('body')) out.bodyMeasurements = x.body.filter((b) => inRange(b.date)).map(({ photo: _photo, ...b }) => ({ ...b, source: 'userReported' }));
  if (on('readiness')) out.readiness = x.checks.filter((c) => inRange(c.date)).map((c) => ({ ...c, source: 'userReported' }));
  if (on('nutrition')) {
    const days = new Map<string, { kcal: number; protein: number; carbs: number; fat: number; entries: number }>();
    for (const e of x.entries) {
      if (!inRange(e.date) || (e.time && `${e.date}T${e.time}` > now.toISOString().slice(0, 16))) continue;
      const d = days.get(e.date) ?? { kcal: 0, protein: 0, carbs: 0, fat: 0, entries: 0 };
      d.kcal += e.nutrients.kcal; d.protein += e.nutrients.protein; d.carbs += e.nutrients.carbs; d.fat += e.nutrients.fat; d.entries += 1;
      days.set(e.date, d);
    }
    out.nutrition = [...days].sort().map(([date, d]) => ({ date, kcal: Math.round(d.kcal), proteinG: r1(d.protein), carbsG: r1(d.carbs), fatG: r1(d.fat), foodsLogged: d.entries, source: 'userReported' }));
  }
  if (on('coverage')) {
    const weeks: unknown[] = [];
    for (let w = weekOf(from); w.from <= to; ) {
      const c = coverage(x.sessions, x.cardio, w.from, w.to, byId, 'actual');
      weeks.push({
        weekOf: w.from, workingSets: c.workingSets, extensionSets: c.extensionSets, setsWithoutRir: c.unrated,
        muscles: Object.fromEntries(Object.entries(c.byMuscle).map(([m, v]) => [m, { name: MUSCLES[m as Muscle].name, direct: v!.direct, secondary: v!.secondary, fractionalHalf: fractional(v, 0.5), extensions: v!.extensions }])),
        unmappedSets: c.unknown.sets, provenance: 'derived',
      });
      const next = new Date(`${w.from}T12:00:00`);
      next.setDate(next.getDate() + 7);
      w = weekOf(next.toISOString().slice(0, 10));
    }
    out.muscleCoverage = { taxonomy: TAXONOMY_VERSION, note: 'Estimates from exercise-to-muscle mapping, not growth measurements. Secondary sets are listed apart; fractionalHalf = direct + 0.5 × secondary.', weeks };
  }
  return out;
}
