import { create } from 'zustand';

import { byId } from './catalog';
import { bodyKg, fillBodyKg, refillBodyKg } from './domain/bodyweight';
import { scale, sum } from './domain/nutrition';
import { generateProgram, TEMPLATES } from './domain/program';
import { doseNutrients, formatDose } from './domain/supplements';
import { applyBlock, releaseBlock } from './domain/mesocycle';
import { newKey } from './domain/steps';
import type {
  EquipmentProfile, ProfileUse, TrainingBlock,
  BodyEntry, CardioSession, Food, FoodEntry, Intake, InboxItem, IntervalPlan, Meal, MealItem, SavedCardio, SavedMeal, NutritionTargets, Prescription, Profile, Program,
  RecoveryCheck, Session, Supplement, TimerSettings, WorkoutSet,
} from './domain/types';
import type { PlanFile } from './domain/planV2';
import { loadJson, saveJson } from './storage';

export const today = (d = new Date()) => {
  const x = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return x.toISOString().slice(0, 10);
};
/** Local time as "HH:MM". */
export const clock = (d = new Date()) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
/** A food entry set later than now is a planned meal: shown, reminded, not yet counted. */
export const isPlanned = (e: Pick<FoodEntry, 'date' | 'time'>, now = new Date()) => `${e.date}T${e.time ?? '00:00'}` > `${today(now)}T${clock(now)}`;
export const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

export interface Period { from: string; until: string | null }

export interface Rest { endsAt: number | null; total: number; paused: number | null; exerciseId: string | null; sessionId: string | null }

interface Data {
  version: 1;
  profile: Profile;
  timer: TimerSettings;
  programs: Program[];
  activeProgram: string | null;
  sessions: Session[];
  cardio: CardioSession[];
  foods: Record<string, Food>;
  entries: FoodEntry[];
  targets: NutritionTargets;
  body: BodyEntry[];
  checks: RecoveryCheck[];
  activeSession: string | null;
  rest: Rest;
  analyticsLevel: 'beginner' | 'intermediate' | 'advanced' | 'expert';
  cardioRun: { id: string; date: string; plan: IntervalPlan; banked: number; resumedAt: number | null; gpsMeters?: number } | null;
  cardioPlans: IntervalPlan[];
  savedCardio: SavedCardio[];
  supplements: Supplement[];
  intakes: Intake[];
  skipped: { supplementId: string; date: string }[]; // doses answered "Skip" in a reminder
  inbox: InboxItem[];
  restDays: string[]; // dates an imported plan leaves empty on purpose: no program workout there
  offDays: string[]; // dates cleared by hand (a planned workout removed, a program day skipped): no program workout there
  mealPick: { date: string; meal: Meal } | null; // the meal chosen by hand: new foods that day go there until another is chosen
  savedMeals: SavedMeal[]; // foods eaten together, saved under a name to log again in one go
  /** Logged workouts and cardio the last import that took any away replaced or removed, to bring back. */
  importUndo: { at: string; sessions: Session[]; cardio: CardioSession[] } | null;
  /** Plan files imported, by file id: their revision and content hash (for later revisions and patches). */
  planFiles: Record<string, PlanFile>;
  /** Your setup per exercise (seat, pad, pulley, angle...), shown each time you train it. */
  setups: Record<string, string>;
  /** Machines and equipment with the weights they can be set to (domain/equipment.ts). */
  equipmentProfiles: EquipmentProfile[];
  /** Which profile each exercise uses, by exercise id. */
  profileUse: Record<string, ProfileUse>;
  /** Training blocks (domain/mesocycle.ts). */
  blocks: TrainingBlock[];
  /** The plans the last block apply replaced, to put back. */
  blockUndo: { at: string; blockId: string; sessions: Session[] } | null;
}

const initial: Data = {
  version: 1,
  profile: {
    name: '', unit: 'kg', goal: 'hypertrophy', experience: 'intermediate', days: 4, minutes: 60,
    equipment: ['barbell', 'dumbbell', 'cable', 'machine', 'bodyweight', 'kettlebell', 'band'],
    sex: null, birthYear: null, heightCm: null, onboarded: false,
  },
  timer: { autoStart: true, sound: true, volume: 0.8, countdown: 5, haptics: true, cue: 'beeps', defaultRest: 120 },
  programs: [],
  activeProgram: null,
  sessions: [],
  cardio: [],
  foods: {},
  entries: [],
  targets: { kcal: 2400, protein: 150, carbs: 260, fat: 75 },
  body: [],
  checks: [],
  activeSession: null,
  rest: { endsAt: null, total: 0, paused: null, exerciseId: null, sessionId: null },
  analyticsLevel: 'intermediate',
  cardioRun: null,
  cardioPlans: [],
  savedCardio: [],
  supplements: [],
  intakes: [],
  skipped: [],
  inbox: [],
  restDays: [],
  offDays: [],
  mealPick: null,
  savedMeals: [],
  importUndo: null,
  planFiles: {},
  setups: {},
  equipmentProfiles: [],
  profileUse: {},
  blocks: [],
  blockUndo: null,
};

interface Actions {
  hydrate(): void;
  set(patch: Partial<Data>): void;
  setProfile(patch: Partial<Profile>): void;
  setTimer(patch: Partial<TimerSettings>): void;
  useTemplate(templateId: string, period?: Period): void;
  generate(period?: Period): void;
  /** Removes workouts planned (not started) between two dates, for a new program to take over. */
  clearPlanned(from: string, until: string | null): void;
  saveProgram(p: Program): void;
  updatePrescription(programId: string, dayId: string, index: number, patch: Partial<Prescription> | null): void;
  addToDay(programId: string, dayId: string, exerciseId: string): void;
  startSession(input: { dayId?: string; sessionId?: string; empty?: boolean }): string;
  /**
   * Logs a set. The same set twice (same exercise instance and values within 1.5 s: a double tap, a
   * repeated Lock Screen action) is logged once: the set already there is returned, nothing is added.
   */
  logSet(sessionId: string, set: Omit<WorkoutSet, 'id' | 'completedAt' | 'restSeconds'>): WorkoutSet;
  updateSet(sessionId: string, setId: string, patch: Partial<WorkoutSet>): void;
  /** Moves sets logged on the wrong exercise to another one (another instance), keeping their time, rest, weight and reps. */
  moveSets(sessionId: string, setIds: string[], exerciseId: string, instanceId?: string): void;
  saveProfile(p: EquipmentProfile): void;
  deleteProfile(id: string): void;
  /** Sets (or with null clears) the profile an exercise uses. */
  useProfile(exerciseId: string, use: ProfileUse | null): void;
  saveBlock(b: TrainingBlock): void;
  deleteBlock(id: string): void;
  /** Lays a block over the workouts not started from a date on; history is never touched. */
  applyBlock(blockId: string, fromDate: string): number;
  /** Puts back the plans the last block apply changed (those still not started). */
  undoBlock(): void;
  deleteSet(sessionId: string, setId: string): void;
  /** Adds a set to a workout after the fact, right after the set it copies. */
  addSet(sessionId: string, after: WorkoutSet): void;
  patchPlan(sessionId: string, index: number, patch: Partial<Prescription> | null): void;
  addPlanExercise(sessionId: string, exerciseId: string): void;
  patchSession(sessionId: string, patch: Partial<Session>): void;
  finishSession(sessionId: string, rpe: number | null): void;
  discardSession(sessionId: string): void;
  startRest(seconds: number, exerciseId: string | null, sessionId: string | null): void;
  pauseRest(): void;
  resumeRest(): void;
  addRest(seconds: number): void;
  stopRest(): void;
  saveFood(food: Food): void;
  toggleFavorite(id: string): void;
  /** Removes a food from the library; meals already logged keep their own name and nutrients. */
  deleteFood(id: string): void;
  logFood(food: Food, amount: number, meal: Meal, date: string, nutrients: FoodEntry['nutrients'], time?: string): void;
  deleteEntry(id: string): void;
  /** Sets (or with null removes) a food's own serving, kept for every later log. */
  setServing(foodId: string, serving: { size: number; label: string | null } | null): void;
  saveMeal(m: SavedMeal): void;
  deleteMeal(id: string): void;
  /** Logs a saved meal's foods (at the amounts given, the saved ones by default) into one meal of a day. */
  logMeal(m: SavedMeal, items: MealItem[], meal: Meal, date: string, time?: string): void;
  saveSupplement(x: Supplement): void;
  deleteSupplement(id: string): void;
  /** Ticks or unticks a supplement as taken on a date. */
  toggleIntake(supplementId: string, date: string): void;
  saveCardio(c: CardioSession): void;
  deleteCardio(id: string): void;
  saveBody(b: BodyEntry): void;
  deleteBody(id: string): void;
  saveCheck(c: RecoveryCheck): void;
  /** Adds imported entries next to everything else; only same ids and the ids in remove are replaced. */
  importData(sessions: Session[], cardio: CardioSession[], remove?: string[], rest?: { from: string | null; until: string | null; days: string[] }, source?: Omit<PlanFile, 'at'>): void;
  /** Puts a previewed patch in place (only plans not started) and moves the plan to its next revision. */
  applyPatch(programId: string, to: number, sessions: Session[]): void;
  /** Plans a workout or a cardio session on its date. */
  /** Puts back the logged workouts and cardio the last import replaced or removed. */
  undoImport(): void;
  planOn(item: { session?: Session; cardio?: CardioSession }): void;
  /** Removes a planned (not started) workout or cardio session; the program does not fill the day back in. */
  removePlanned(id: string): void;
  /** Skips the program's workout on a date, or plans it again. */
  setOffDay(date: string, off: boolean): void;
  replaceAll(data: Partial<Data>): void;
  reset(): void;
}

export type State = Data & Actions & { ready: boolean };

let saveTimer: ReturnType<typeof setTimeout> | null = null;
const persist = (s: State) => {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const { ready, ...rest } = s;
    const data = Object.fromEntries(Object.entries(rest).filter(([, v]) => typeof v !== 'function'));
    saveJson('state.json', data);
  }, 250);
};

const mapSession = (sessions: Session[], id: string, fn: (s: Session) => Session) => sessions.map((s) => (s.id === id ? fn(s) : s));

export const useStore = create<State>((set, get) => ({
  ...initial,
  ready: false,

  hydrate() {
    const saved = loadJson<Partial<Data>>('state.json');
    const data = { ...initial, ...saved };
    // Bodyweight sets logged before body weight counted in their load get it from the weight on their day.
    set({ ...data, sessions: fillBodyKg(data.sessions, data.body, byId), profile: { ...initial.profile, ...saved?.profile }, timer: { ...initial.timer, ...saved?.timer }, ready: true });
  },
  set(patch) { set(patch); },
  setProfile(patch) { set((s) => ({ profile: { ...s.profile, ...patch } })); },
  setTimer(patch) { set((s) => ({ timer: { ...s.timer, ...patch } })); },

  useTemplate(templateId, period) {
    const t = TEMPLATES.find((x) => x.id === templateId)!;
    const profile = { ...get().profile, ...t.profile };
    const p = { ...generateProgram(profile, byId), ...period };
    p.name = t.name;
    set((s) => ({ programs: [p, ...s.programs], activeProgram: p.id }));
  },
  generate(period) {
    const p = { ...generateProgram(get().profile, byId), ...period };
    set((s) => ({ programs: [p, ...s.programs], activeProgram: p.id }));
  },
  clearPlanned(from, until) {
    set((s) => ({ sessions: s.sessions.filter((x) => x.startedAt || x.finishedAt || x.date < from || (until !== null && x.date > until)) }));
  },
  saveProgram(p) {
    set((s) => ({ programs: s.programs.some((x) => x.id === p.id) ? s.programs.map((x) => (x.id === p.id ? p : x)) : [p, ...s.programs] }));
  },
  updatePrescription(programId, dayId, index, patch) {
    set((s) => ({
      programs: s.programs.map((p) => p.id !== programId ? p : {
        ...p,
        days: p.days.map((d) => d.id !== dayId ? d : {
          ...d,
          exercises: patch === null ? d.exercises.filter((_, i) => i !== index) : d.exercises.map((x, i) => (i === index ? { ...x, ...patch } : x)),
        }),
      }),
    }));
  },
  addToDay(programId, dayId, exerciseId) {
    set((s) => ({
      programs: s.programs.map((p) => p.id !== programId ? p : {
        ...p,
        days: p.days.map((d) => d.id !== dayId ? d : { ...d, exercises: [...d.exercises, { exerciseId, sets: 3, minReps: 8, maxReps: 12, rir: 2, restSeconds: s.timer.defaultRest ?? 120, loadKg: null }] }),
      }),
    }));
  },

  startSession({ dayId, sessionId, empty }) {
    const s = get();
    const open = s.sessions.find((x) => x.id === (sessionId ?? s.activeSession) && !x.finishedAt);
    // No day and not "empty" means "resume"; an empty workout is always a new one.
    if (open && (sessionId || (!dayId && !empty))) {
      set({ activeSession: open.id, sessions: mapSession(s.sessions, open.id, (x) => ({ ...x, startedAt: x.startedAt ?? new Date().toISOString() })) });
      return open.id;
    }
    // Starting something else: an untouched open workout is dropped, one with sets is saved.
    if (open) {
      if (open.sets.length) get().finishSession(open.id, open.sessionRpe);
      else get().discardSession(open.id);
    }
    const program = s.programs.find((p) => p.id === s.activeProgram);
    const day = program?.days.find((d) => d.id === dayId);
    const session: Session = {
      id: uid(), programId: program?.id ?? null, dayId: day?.id ?? null, name: empty || !day ? 'Free workout' : day.name,
      date: today(), plan: empty || !day ? [] : day.exercises.map((x) => ({ ...x })), sets: [],
      startedAt: new Date().toISOString(), finishedAt: null, sessionRpe: null, notes: '', source: 'app',
    };
    set({ sessions: [...get().sessions, session], activeSession: session.id });
    return session.id;
  },
  logSet(sessionId, input) {
    const s = get();
    const session = s.sessions.find((x) => x.id === sessionId)!;
    const last = [...session.sets].reverse()[0];
    // The same set again within a moment is a repeat, not a new set.
    const same = (x: WorkoutSet) => x.exerciseId === input.exerciseId && (x.instanceId ?? '') === (input.instanceId ?? '') && x.loadKg === input.loadKg && x.reps === input.reps
      && x.warmup === input.warmup && (x.technique ?? '') === (input.technique ?? '') && (x.seconds ?? 0) === (input.seconds ?? 0) && (x.target?.setId ?? x.target?.extensionId ?? '') === (input.target?.setId ?? input.target?.extensionId ?? '');
    if (last && same(last) && Date.now() - Date.parse(last.completedAt) < 1500) return last;
    // Rest is the time since the previous set, whether the timer ran out, was skipped or never
    // started; over 30 minutes it was a break, not rest.
    const since = last ? Math.round((Date.now() - Date.parse(last.completedAt)) / 1000) : null;
    const rest = since !== null && since > 0 && since <= 1800 ? since : null;
    // A bodyweight exercise counts the share of body weight it moves, at today's weight.
    const body = input.bodyKg ?? bodyKg(byId[input.exerciseId], latestWeight(s));
    const entry: WorkoutSet = { ...input, ...(body !== null ? { bodyKg: body } : {}), id: uid(), completedAt: new Date().toISOString(), restSeconds: rest };
    set({ sessions: mapSession(s.sessions, sessionId, (x) => ({ ...x, sets: [...x.sets, entry] })) });
    return entry;
  },
  updateSet(sessionId, setId, patch) {
    set((s) => ({ sessions: mapSession(s.sessions, sessionId, (x) => ({ ...x, sets: x.sets.map((y) => (y.id === setId ? { ...y, ...patch } : y)) })) }));
  },
  moveSets(sessionId, setIds, exerciseId, instanceId) {
    const ids = new Set(setIds);
    set((s) => ({ sessions: mapSession(s.sessions, sessionId, (x) => ({ ...x, sets: x.sets.map((y) => {
      if (!ids.has(y.id)) return y;
      const { instanceId: _was, ...rest } = y;
      return { ...rest, exerciseId, ...(instanceId ? { instanceId } : {}) };
    }) })) }));
  },
  saveProfile(p) { set((s) => ({ equipmentProfiles: [...s.equipmentProfiles.filter((x) => x.id !== p.id), p] })); },
  deleteProfile(id) {
    // Sets keep the id they were logged with (history is not rewritten); exercises stop using it.
    set((s) => ({ equipmentProfiles: s.equipmentProfiles.filter((x) => x.id !== id), profileUse: Object.fromEntries(Object.entries(s.profileUse).filter(([, u]) => u.profileId !== id)) }));
  },
  useProfile(exerciseId, use) {
    set((s) => {
      const next = { ...s.profileUse };
      if (use) next[exerciseId] = use; else delete next[exerciseId];
      return { profileUse: next };
    });
  },
  saveBlock(b) { set((s) => ({ blocks: [...s.blocks.filter((x) => x.id !== b.id), b] })); },
  deleteBlock(id) {
    // The workouts it shaped and that are not started go back to their imported plan.
    set((s) => ({ blocks: s.blocks.filter((x) => x.id !== id), sessions: s.sessions.map((x) => (x.block?.id === id ? releaseBlock(x) : x)) }));
  },
  applyBlock(blockId, fromDate) {
    const s = get();
    const b = s.blocks.find((x) => x.id === blockId);
    if (!b) return 0;
    const r = applyBlock(s.sessions, b, fromDate);
    const by = new Map(r.sessions.map((x) => [x.id, x]));
    set({
      blockUndo: { at: new Date().toISOString(), blockId, sessions: s.sessions.filter((x) => by.has(x.id)) },
      sessions: s.sessions.map((x) => by.get(x.id) ?? x),
      blocks: s.blocks.map((x) => (x.id === blockId ? { ...x, appliedFrom: fromDate } : x)),
    });
    return r.sessions.length;
  },
  undoBlock() {
    set((s) => {
      const u = s.blockUndo;
      if (!u) return {};
      const by = new Map(u.sessions.map((x) => [x.id, x]));
      // Only workouts still untouched go back; one started since keeps what it was run with.
      return { sessions: s.sessions.map((x) => (by.has(x.id) && !x.startedAt && !x.finishedAt && !x.sets.length ? by.get(x.id)! : x)), blockUndo: null };
    });
  },
  deleteSet(sessionId, setId) {
    set((s) => ({ sessions: mapSession(s.sessions, sessionId, (x) => ({ ...x, sets: x.sets.filter((y) => y.id !== setId) })) }));
  },
  addSet(sessionId, after) {
    const copy: WorkoutSet = { ...after, id: uid(), warmup: false, restSeconds: null, completedAt: new Date(Date.parse(after.completedAt) + 1000).toISOString() };
    set((s) => ({
      sessions: mapSession(s.sessions, sessionId, (x) => {
        const i = x.sets.findIndex((y) => y.id === after.id);
        return { ...x, sets: [...x.sets.slice(0, i + 1), copy, ...x.sets.slice(i + 1)] };
      }),
    }));
  },
  patchPlan(sessionId, index, patch) {
    set((s) => ({
      sessions: mapSession(s.sessions, sessionId, (x) => ({
        ...x,
        plan: patch === null ? x.plan.filter((_, i) => i !== index) : x.plan.map((p, i) => (i === index ? { ...p, ...patch } : p)),
      })),
    }));
  },
  addPlanExercise(sessionId, exerciseId) {
    // Added again: a new instance with its own key, so its sets stay apart from the first one's.
    set((s) => ({ sessions: mapSession(s.sessions, sessionId, (x) => {
      const occurrence = newKey(x.plan, exerciseId);
      return { ...x, plan: [...x.plan, { exerciseId, sets: 3, minReps: 8, maxReps: 12, rir: 2, restSeconds: s.timer.defaultRest ?? 120, loadKg: null, ...(occurrence ? { occurrence } : {}) }] };
    }) }));
  },
  patchSession(sessionId, patch) {
    set((s) => ({ sessions: mapSession(s.sessions, sessionId, (x) => ({ ...x, ...patch })) }));
  },
  finishSession(sessionId, rpe) {
    set((s) => ({
      sessions: mapSession(s.sessions, sessionId, (x) => ({ ...x, finishedAt: new Date().toISOString(), sessionRpe: rpe, startedAt: x.startedAt ?? new Date().toISOString() })),
      activeSession: null,
      rest: initial.rest,
    }));
  },
  discardSession(sessionId) {
    // A planned (imported) workout is the plan itself: discarding it puts it back as planned, untouched.
    set((s) => ({
      sessions: s.sessions.flatMap((x) => (x.id !== sessionId ? [x] : x.source === 'import' && !x.finishedAt ? [{ ...x, startedAt: null, sets: [], drafts: undefined }] : [])),
      activeSession: s.activeSession === sessionId ? null : s.activeSession,
      rest: initial.rest,
    }));
  },

  startRest(seconds, exerciseId, sessionId) {
    set({ rest: { endsAt: Date.now() + seconds * 1000, total: seconds, paused: null, exerciseId, sessionId } });
  },
  pauseRest() {
    const r = get().rest;
    if (r.endsAt) set({ rest: { ...r, paused: Math.max(0, r.endsAt - Date.now()), endsAt: null } });
  },
  resumeRest() {
    const r = get().rest;
    if (r.paused !== null) set({ rest: { ...r, endsAt: Date.now() + r.paused, paused: null } });
  },
  addRest(seconds) {
    const r = get().rest;
    if (r.endsAt) set({ rest: { ...r, endsAt: Math.max(Date.now(), r.endsAt + seconds * 1000), total: Math.max(1, r.total + seconds) } });
    else if (r.paused !== null) set({ rest: { ...r, paused: Math.max(0, r.paused + seconds * 1000), total: Math.max(1, r.total + seconds) } });
  },
  stopRest() { set({ rest: initial.rest }); },

  saveFood(food) { set((s) => ({ foods: { ...s.foods, [food.id]: { ...s.foods[food.id], ...food, favorite: s.foods[food.id]?.favorite ?? food.favorite } } })); },
  deleteFood(id) { set((s) => { const foods = { ...s.foods }; delete foods[id]; return { foods }; }); },
  toggleFavorite(id) { set((s) => (s.foods[id] ? { foods: { ...s.foods, [id]: { ...s.foods[id], favorite: !s.foods[id].favorite } } } : {})); },
  logFood(food, amount, meal, date, nutrients, time = clock()) {
    get().saveFood({ ...food, lastUsed: new Date().toISOString() });
    const entry: FoodEntry = { id: uid(), date, meal, foodId: food.id, name: food.name, brand: food.brand, image: food.image, amount, basis: food.basis, nutrients, loggedAt: new Date().toISOString(), time };
    set((s) => ({ entries: [...s.entries, entry] }));
  },
  deleteEntry(id) { set((s) => ({ entries: s.entries.filter((e) => e.id !== id) })); },
  setServing(foodId, serving) {
    set((s) => {
      const f = s.foods[foodId];
      if (!f) return {};
      const { myServing: _old, ...rest } = f;
      return { foods: { ...s.foods, [foodId]: serving && serving.size > 0 ? { ...rest, myServing: serving } : rest } };
    });
  },
  saveMeal(m) { set((s) => ({ savedMeals: [...s.savedMeals.filter((x) => x.id !== m.id), m] })); },
  deleteMeal(id) { set((s) => ({ savedMeals: s.savedMeals.filter((x) => x.id !== id) })); },
  logMeal(m, items, meal, date, time = clock()) {
    const at = new Date().toISOString();
    const add: FoodEntry[] = items.filter((x) => x.amount > 0).map((x) => ({
      id: uid(), date, meal, foodId: x.foodId, name: x.name, brand: x.brand, image: x.image, amount: Math.round(x.amount * 10) / 10, basis: x.basis,
      nutrients: scale(x.per100, x.amount), loggedAt: at, time, from: m.name,
    }));
    set((s) => {
      const foods = { ...s.foods };
      for (const x of items) if (foods[x.foodId]) foods[x.foodId] = { ...foods[x.foodId], lastUsed: at };
      return { entries: [...s.entries, ...add], foods, savedMeals: s.savedMeals.map((x) => (x.id === m.id ? { ...x, lastUsed: at } : x)) };
    });
  },
  saveSupplement(x) {
    // Today's and later ticks take the new dose and label values; earlier days keep what was recorded.
    const from = today();
    set((s) => ({
      supplements: [...s.supplements.filter((y) => y.id !== x.id), x],
      intakes: s.intakes.map((i) => (i.supplementId === x.id && i.date >= from ? { ...i, name: x.name, dose: formatDose(x), nutrients: doseNutrients(x) } : i)),
    }));
  },
  deleteSupplement(id) { set((s) => ({ supplements: s.supplements.filter((y) => y.id !== id), intakes: s.intakes.filter((i) => i.supplementId !== id || i.date < today()) })); },
  toggleIntake(supplementId, date) {
    const s = get();
    const had = s.intakes.find((i) => i.supplementId === supplementId && i.date === date);
    if (had) return set({ intakes: s.intakes.filter((i) => i !== had) });
    const x = s.supplements.find((y) => y.id === supplementId);
    if (!x) return;
    set({
      intakes: [...s.intakes, { id: uid(), date, supplementId, name: x.name, dose: formatDose(x), takenAt: new Date().toISOString(), nutrients: doseNutrients(x) }],
      // Taken after all: no longer skipped.
      skipped: s.skipped.filter((k) => k.supplementId !== supplementId || k.date !== date),
    });
  },

  saveCardio(c) { set((s) => ({ cardio: s.cardio.some((x) => x.id === c.id) ? s.cardio.map((x) => (x.id === c.id ? c : x)) : [...s.cardio, c] })); },
  deleteCardio(id) { set((s) => ({ cardio: s.cardio.filter((x) => x.id !== id) })); },
  saveBody(b) {
    set((s) => {
      const body = [...s.body.filter((x) => x.id !== b.id), b].sort((a, z) => a.date.localeCompare(z.date));
      // A corrected weigh-in moves the bodyweight sets of its days with it; a new one fills those missing.
      const corrected = s.body.some((x) => x.id === b.id);
      return { body, sessions: corrected ? refillBodyKg(s.sessions, body, byId) : fillBodyKg(s.sessions, body, byId) };
    });
  },
  deleteBody(id) {
    set((s) => {
      const body = s.body.filter((x) => x.id !== id);
      return { body, sessions: refillBodyKg(s.sessions, body, byId) };
    });
  },
  saveCheck(c) { set((s) => ({ checks: [...s.checks.filter((x) => x.date !== c.date), c] })); },

  applyPatch(programId, to, sessions) {
    set((s) => {
      const by = new Map(sessions.map((x) => [x.id, x]));
      // Only what is still untouched: a workout started meanwhile keeps its own plan.
      return {
        sessions: s.sessions.map((x) => (by.has(x.id) && !x.startedAt && !x.sets.length ? by.get(x.id)! : x)),
        planFiles: s.planFiles[programId] ? { ...s.planFiles, [programId]: { ...s.planFiles[programId], revision: to, at: new Date().toISOString() } } : s.planFiles,
      };
    });
  },
  importData(sessions, cardio, remove = [], rest, source) {
    const out = new Set([...remove, ...sessions.map((x) => x.id), ...cardio.map((x) => x.id)]);
    set((s) => {
      // Replacing a period also replaces its rest days.
      const kept = rest?.from && rest.until ? s.restDays.filter((d) => d < rest.from! || d > rest.until!) : s.restDays;
      // Anything logged that goes is kept aside, so it can be brought back.
      const lost = { sessions: s.sessions.filter((x) => out.has(x.id) && (x.sets.length > 0 || !!x.finishedAt)), cardio: s.cardio.filter((x) => out.has(x.id) && x.completed) };
      return {
        ...(lost.sessions.length || lost.cardio.length ? { importUndo: { at: new Date().toISOString(), ...lost } } : {}),
        ...(source ? { planFiles: { ...s.planFiles, [source.id]: { ...source, at: new Date().toISOString() } } } : {}),
        sessions: [...s.sessions.filter((x) => !out.has(x.id)), ...sessions],
        cardio: [...s.cardio.filter((x) => !out.has(x.id)), ...cardio],
        restDays: [...new Set([...kept, ...(rest?.days ?? [])])].sort(),
      };
    });
  },
  undoImport() {
    set((s) => {
      const u = s.importUndo;
      if (!u) return {};
      const ids = new Set([...u.sessions.map((x) => x.id), ...u.cardio.map((x) => x.id)]);
      const dates = new Set([...u.sessions.map((x) => x.date), ...u.cardio.map((x) => x.date)]);
      return {
        sessions: [...s.sessions.filter((x) => !ids.has(x.id)), ...u.sessions],
        cardio: [...s.cardio.filter((x) => !ids.has(x.id)), ...u.cardio],
        restDays: s.restDays.filter((d) => !dates.has(d)),
        importUndo: null,
      };
    });
  },
  planOn({ session, cardio }) {
    const date = session?.date ?? cardio?.date;
    set((s) => ({
      sessions: session ? [...s.sessions, session] : s.sessions,
      cardio: cardio ? [...s.cardio, cardio] : s.cardio,
      offDays: s.offDays.filter((d) => d !== date),
    }));
  },
  removePlanned(id) {
    set((s) => {
      const x = s.sessions.find((y) => y.id === id && !y.startedAt) ?? s.cardio.find((c) => c.id === id && !c.completed);
      if (!x) return {};
      return {
        sessions: s.sessions.filter((y) => y.id !== id || y.startedAt),
        cardio: s.cardio.filter((c) => c.id !== id || c.completed),
        offDays: [...new Set([...s.offDays, x.date])].sort(),
      };
    });
  },
  setOffDay(date, off) {
    set((s) => ({ offDays: off ? [...new Set([...s.offDays, date])].sort() : s.offDays.filter((d) => d !== date) }));
  },
  replaceAll(data) { set({ ...initial, ...data, ready: true }); },
  reset() { set({ ...initial, ready: true }); },
}));

useStore.subscribe((s) => s.ready && persist(s));

export const activeProgram = (s: State) => s.programs.find((p) => p.id === s.activeProgram) ?? null;
/** What a ticked supplement added; ticks saved before label values existed use the supplement's values now. */
export const intakeNutrients = (s: Pick<Data, 'supplements'>, i: Intake) => {
  if (i.nutrients) return i.nutrients;
  const x = s.supplements.find((y) => y.id === i.supplementId);
  return x ? doseNutrients(x) : null;
};

/** Everything eaten on a date: logged food plus supplements ticked as taken. */
export const eatenOn = (s: Data, date: string) =>
  sum([
    ...s.entries.filter((e) => e.date === date && !isPlanned(e)).map((e) => e.nutrients),
    ...s.intakes.filter((i) => i.date === date).map((i) => intakeNutrients(s, i)).filter((n): n is NonNullable<typeof n> => !!n),
  ]);
export const finished = (s: State) => s.sessions.filter((x) => x.finishedAt);
export const latestWeight = (s: State) => [...s.body].reverse().find((b) => b.weightKg)?.weightKg ?? null;

/** Seconds left on the rest timer now (0 when none is running). */
export function restLeft() {
  const r = useStore.getState().rest;
  return r.endsAt ? Math.max(0, (r.endsAt - Date.now()) / 1000) : 0;
}

/** The time now in ms, and whole seconds since a time (a hold timer): kept out of screens' render code. */
export const nowMs = () => Date.now();
export const secondsSince = (ms: number) => Math.max(0, Math.round((Date.now() - ms) / 1000));
