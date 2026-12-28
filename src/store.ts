import { create } from 'zustand';
import { counted, countInTime, programsInTime } from './domain/timed';

import { byId } from './catalog';
import { dayOf } from './domain/dates';
import { bodyKg, fillBodyKg, helpUnderZero, refillBodyKg } from './domain/bodyweight';
import { scale, sum } from './domain/nutrition';
import { completeDays } from './domain/energy';
import { generateProgram, TEMPLATES } from './domain/program';
import { doseNutrients, formatDose } from './domain/supplements';
import { applyBlock, releaseBlock } from './domain/mesocycle';
import { newKey } from './domain/steps';
import { eased, easeOn, type YondMemory } from './domain/yond';
import { settleMachines } from './domain/equipment';
import { migrate, STATE_VERSION } from './domain/migrate';
import { checkOn, defaultQueue } from './domain/bodyStudio';
import { sameContext } from './domain/body';
import { applyOption, undoable, type Option } from './domain/reschedule';
import { programDaySession } from './domain/program';
import type { DecisionPreview, GroupKey } from './domain/decision';
import type {
  BarSetup, EquipmentProfile, ProfileUse, TrainingBlock,
  BodyEntry, BodyPrefs, CardioSession, NutritionPrefs, Food, FoodEntry, Intake, InboxItem, IntervalPlan, Meal, MealItem, SavedCardio, SavedMeal, NutritionTargets, PhotoAsset, PhotoSession, Prescription, Profile, Program,
  RecoveryCheck, Session, SiteReading, Supplement, TimerSettings, WorkoutSet,
} from './domain/types';
import type { PatchPreview, PlanFile } from './domain/planV2';
import { clearStaging, deleteAllPhotos, deletePhoto, loadJson, movePhotosToPrivate, saveJson, saveJsonOnce, unlinkedPhotos } from './storage';

export const today = (d = new Date()) => dayOf(d);
/** Local time as "HH:MM". */
export const clock = (d = new Date()) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
/** A food entry set later than now is a planned meal: shown, reminded, not yet counted. */
export const isPlanned = (e: Pick<FoodEntry, 'date' | 'time'>, now = new Date()) => `${e.date}T${e.time ?? '00:00'}` > `${today(now)}T${clock(now)}`;
export const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

export interface Period { from: string; until: string | null }

export interface Rest { endsAt: number | null; total: number; paused: number | null; exerciseId: string | null; sessionId: string | null }

interface Data {
  /** Format of the saved file (domain/migrate.ts brings older files up to date when they load). */
  version: number;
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
  /** The bar per exercise (equipment.barKey), when set by hand; else equipment.barOf decides. */
  bars?: Record<string, BarSetup>;
  /** What Yond remembers, and how much he may say (domain/yond.ts). */
  yond?: YondMemory;
  /** Machines and equipment with the weights they can be set to (domain/equipment.ts). */
  equipmentProfiles: EquipmentProfile[];
  /** Which profile each exercise uses, by exercise id. */
  profileUse: Record<string, ProfileUse>;
  /** Training blocks (domain/mesocycle.ts). */
  blocks: TrainingBlock[];
  /** The plans the last block apply replaced, to put back. */
  blockUndo: { at: string; blockId: string; sessions: Session[] } | null;
  /** The workouts a missed-session change touched, as they were, to put back while none has started. */
  /** `held`: program workouts the change wrote down; undo takes them out again (the program shows its own). */
  rescheduleUndo: { at: string; before: Session[]; after: Session[]; held?: string[] } | null;
  /** Body Studio: photo sessions linked to body checks, and the original files they show. */
  photoSessions: PhotoSession[];
  photoAssets: PhotoAsset[];
  bodyPrefs: BodyPrefs;
  /** Days confirmed complete by hand before days completed themselves; no longer written or read (see foodDaysOf). */
  foodDays: Record<string, boolean>;
  nutritionPrefs: NutritionPrefs;
  /** When each coach export was made (its exportedAt): a decision file must be based on one of them. */
  coachExports: string[];
  /** The latest decisions applied, with what they replaced (for undo while nothing changed since). */
  decisions: DecisionReceipt[];
  /** Every decision id answered (not undone), never trimmed: an id applies once. */
  decisionIds: string[];
}

interface DecisionReceipt {
  id: string;
  at: string;
  applied: GroupKey[];
  before: { sessions: Session[]; plan: { programId: string; revision: number } | null; targets: NutritionTargets | null; lastReviewAt: string | null };
  after: { sessions: Session[]; plan: { programId: string; revision: number } | null; targets: NutritionTargets | null; reminders: string[] };
  undone?: string;
}

const initial: Data = {
  version: STATE_VERSION,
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
  rescheduleUndo: null,
  photoSessions: [],
  photoAssets: [],
  bodyPrefs: {
    side: 'right', queue: defaultQueue('right'), auto: false, countdownSeconds: 10, voice: true, haptics: true, setup: null, baselineSessionId: null,
    reminder: { on: false, weekday: 0, weeks: 2, time: '09:00', anchor: null, snoozedUntil: null },
    lock: true, hide: { photos: false, trends: false, evidence: false }, thirdReadingCm: 0.5,
  },
  foodDays: {},
  coachExports: [],
  decisions: [],
  decisionIds: [],
  nutritionPrefs: { authority: 'US', bandPct: [0.25, 0.35], lastReviewAt: null },
};

interface Actions {
  hydrate(): void;
  set(patch: Partial<Data>): void;
  setProfile(patch: Partial<Profile>): void;
  setTimer(patch: Partial<TimerSettings>): void;
  setBodyPrefs(patch: Partial<BodyPrefs>): void;
  setNutritionPrefs(patch: Partial<NutritionPrefs>): void;
  /** Keeps when a coach export was made (the last 20). */
  recordExport(exportedAt: string): void;
  /**
   * Applies the chosen groups of a decision at once, or nothing: the training group only if every workout it
   * changes is still untouched and the plan still at the patch's base revision; refused if already applied.
   */
  applyDecision(d: DecisionPreview, groups: GroupKey[]): string | null;
  /** Undoes a decision while what it changed is still as it left it. */
  undoDecision(id: string): boolean;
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
  /** Says which machine sets were done on (none: no `profileId`); everything else about them stays. */
  setMachine(setIds: string[], profileId?: string): void;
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
  /**
   * Applies a missed-session option as previewed: every workout it changes must be exactly as it was in the
   * preview (not started, not edited since), else nothing changes and false is returned.
   */
  applyReschedule(o: Option, previewed: Session[]): boolean;
  /** Puts the workouts back, only while none of them has started and none was changed since. */
  undoReschedule(): boolean;
  /**
   * A program workout written down as a workout of its date (not started), so it can be marked missed, moved
   * or merged like any other. Same id each time (schedule.programDayId): never two copies.
   */
  holdProgramDay(date: string, dayId: string): string | null;
  deleteSet(sessionId: string, setId: string): void;
  /** Adds a set to a workout after the fact, right after the set it copies. */
  addSet(sessionId: string, after: WorkoutSet): void;
  patchPlan(sessionId: string, index: number, patch: Partial<Prescription> | null): void;
  addPlanExercise(sessionId: string, exerciseId: string): void;
  patchSession(sessionId: string, patch: Partial<Session>): void;
  finishSession(sessionId: string, rpe: number | null): void;
  discardSession(sessionId: string): void;
  /** `same`: a pause inside a set, or the running rest made longer or shorter; what Yond says over it stays. */
  startRest(seconds: number, exerciseId: string | null, sessionId: string | null, same?: boolean): void;
  pauseRest(): void;
  resumeRest(): void;
  addRest(seconds: number, at?: number): void;
  /**
   * A press on the Lock Screen's rest countdown. Applied only to the rest it was made on (its end, `token`)
   * and only if that rest was still running when pressed: a repeat or a late delivery changes nothing.
   */
  restPress(p: { action: 'minus' | 'plus' | 'skip'; token: number; pressedAt: number }): boolean;
  stopRest(): void;
  saveFood(food: Food): void;
  toggleFavorite(id: string): void;
  /** Removes a food from the library; meals already logged keep their own name and nutrients. */
  deleteFood(id: string): void;
  /** Logs a food; keep carries an edited entry's place in a logged meal (its group, meal name and moment). */
  logFood(food: Food, amount: number, meal: Meal, date: string, nutrients: FoodEntry['nutrients'], time?: string, keep?: Pick<FoodEntry, 'group' | 'from' | 'loggedAt'>): void;
  deleteEntry(id: string): void;
  /** Removes several foods at once: a whole meal logged from a saved meal. */
  deleteEntries(ids: string[]): void;
  /** Sets (or with null removes) a food's own serving, kept for every later log. */
  setServing(foodId: string, serving: { size: number; label: string | null } | null): void;
  saveMeal(m: SavedMeal): void;
  deleteMeal(id: string): void;
  /**
   * Logs a saved meal's foods (at the amounts given, the saved ones by default) into one meal of a day, as one
   * group. With replace, those entries go first: a logged meal changed (amounts, time, meal) in one step.
   */
  logMeal(m: Pick<SavedMeal, 'id' | 'name'>, items: MealItem[], meal: Meal, date: string, time?: string, replace?: string[]): void;
  saveSupplement(x: Supplement): void;
  deleteSupplement(id: string): void;
  /** Ticks or unticks a supplement as taken on a date. */
  toggleIntake(supplementId: string, date: string): void;
  saveCardio(c: CardioSession): void;
  deleteCardio(id: string): void;
  saveBody(b: BodyEntry): void;
  /** Deletes a body check with its photo sessions and their files. */
  deleteBody(id: string): void;
  /**
   * The body check of a day, created (without a weight) when there is none: photos and readings taken the
   * same day join one check instead of making a second one. Returns its id.
   */
  bodyCheckFor(date: string): string;
  /** Saves a photo session (new or edited) and the files it adds; the files must already be committed. */
  savePhotoSession(session: PhotoSession, assets: PhotoAsset[]): void;
  /** Deletes one photo: its view, its file when no other view shows it, the session when it was the last. Readings and weight stay. */
  deletePhotoView(sessionId: string, viewId: string): void;
  /** Saves guided readings into the day's check: added to that day's readings of the same site, side and context; nothing replaced. */
  saveReadings(date: string, readings: SiteReading[], conditions: string | null): void;
  /** Photo files found without a record: added to a day's check as unlabelled, unstandardized photos. */
  adoptUnlinked(date: string): void;
  /** Or deleted. */
  discardUnlinked(): void;

  saveCheck(c: RecoveryCheck): void;
  /** Adds imported entries next to everything else; only same ids and the ids in remove are replaced. */
  importData(sessions: Session[], cardio: CardioSession[], remove?: string[], rest?: { from: string | null; until: string | null; days: string[] }, source?: Omit<PlanFile, 'at'>): void;
  /**
   * Puts a previewed patch in place and moves the plan to its next revision, all at once, or nothing: refused
   * when the plan's revision moved or any workout it changes differs from the preview (edited, started).
   */
  applyPatch(p: PatchPreview): string | null;
  /** Plans a workout or a cardio session on its date. */
  /** Puts back the logged workouts and cardio the last import replaced or removed. */
  undoImport(): void;
  planOn(item: { session?: Session; cardio?: CardioSession }): void;
  /** Removes a planned (not started) workout or cardio session; the program does not fill the day back in. */
  removePlanned(id: string): void;
  /** Skips the program's workout on a date, or plans it again. */
  setOffDay(date: string, off: boolean): void;
  replaceAll(data: Partial<Data>): void;
  /** The data as it is saved (no actions): what a backup holds. */
  snapshot(): Partial<Data>;
  reset(): void;
}

/** Kept only while the app runs (never saved): photo files found with no record, for the person to decide. */
interface Runtime { ready: boolean; unlinked: string[] }
export type State = Data & Actions & Runtime;

/** A program workout of a date as a stored workout (not started), same id each time (programDayId). */
function programDayCopy(s: Data, date: string, dayId: string): Session | null {
  const program = s.programs.find((p) => p.id === s.activeProgram);
  const day = program?.days.find((d) => d.id === dayId);
  return program && day ? programDaySession(program.id, day, date) : null;
}

/** Why a previewed patch can no longer be applied: the plan moved on, or a workout it changes differs from the preview. */
function patchRefused(s: Data, p: PatchPreview): string | null {
  const file = s.planFiles[p.programId];
  if (!file || file.revision !== p.from) return 'The plan changed since: ask for a patch made from the current revision.';
  const changed = p.base.some((b) => JSON.stringify(s.sessions.find((x) => x.id === b.id)) !== JSON.stringify(b));
  return changed ? 'A workout it changes was edited or started since the preview: nothing was applied.' : null;
}
/** The one way a patch lands: its workouts and the plan's next revision together. */
function patchApplied(s: Data, p: PatchPreview, at: string): Partial<Data> {
  const by = new Map(p.sessions.map((x) => [x.id, x]));
  return { sessions: s.sessions.map((x) => by.get(x.id) ?? x), planFiles: { ...s.planFiles, [p.programId]: { ...s.planFiles[p.programId], revision: p.to, at } } };
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
/** Writes the state at once (the data only, not the actions). */
const saveNow = (s: State) => {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = null;
  saveJson('state.json', s.snapshot());
};
const persist = (s: State) => {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => saveNow(s), 250);
};

/** A chosen baseline whose session is gone is cleared, and said (never swapped silently). */
const baselineAfter = (p: BodyPrefs, left: PhotoSession[]): BodyPrefs =>
  p.baselineSessionId && !left.some((x) => x.id === p.baselineSessionId) ? { ...p, baselineSessionId: null, baselineDeleted: true } : p;

/**
 * Deletes photo files only after the state without them is saved: a crash in between leaves an unused file
 * (harmless) rather than a saved record pointing at a file that is gone.
 */
function removeFiles(s: State, files: string[]) {
  if (!files.length) return;
  saveNow(s);
  for (const f of files) deletePhoto(f);
}

const mapSession = (sessions: Session[], id: string, fn: (s: Session) => Session) => sessions.map((s) => (s.id === id ? fn(s) : s));

/** Assets the removed sessions showed that nothing left refers to: dropped, their files listed for deletion. */
function dropUnused(assets: PhotoAsset[], removed: PhotoSession[], left: PhotoSession[], files: string[]) {
  const used = new Set(left.flatMap((x) => x.views.map((v) => v.assetId)));
  const candidates = new Set(removed.flatMap((x) => x.views.map((v) => v.assetId)));
  return assets.filter((a) => {
    if (!candidates.has(a.id) || used.has(a.id)) return true;
    files.push(a.path);
    return false;
  });
}

/** A saved state brought up to the current version (the old file kept first), with today's defaults filled in. */
function load(saved: Partial<Data> | null, keep: boolean): Partial<Data> {
  if (!saved) return {};
  const m = migrate(saved);
  if (!m.changed) return settleMachines(saved);
  if (keep) saveJsonOnce(`state.v${m.from}.backup.json`, saved);
  return settleMachines(m.state as Partial<Data>);
}

/** Photo files no saved record refers to (only once the state has loaded, so a failed load never lists everything). */
const unlinkedOf = (assets: PhotoAsset[]) => unlinkedPhotos(new Set(assets.map((a) => a.path)));

export const useStore = create<State>((set, get) => ({
  ...initial,
  ready: false,
  unlinked: [],

  hydrate() {
    const raw = loadJson<Partial<Data>>('state.json');
    // The file as it was is kept first; the migrated one is then saved whole, in one write.
    const saved = load(raw, true);
    if (raw && saved !== raw) saveJson('state.json', saved);
    movePhotosToPrivate();
    clearStaging();
    const data = { ...initial, ...saved };
    // Bodyweight sets logged before body weight counted in their load get it from the weight on their day.
    set({ ...data, sessions: countInTime(fillBodyKg(helpUnderZero(data.sessions, byId), data.body, byId), byId), programs: programsInTime(data.programs, byId), profile: { ...initial.profile, ...saved?.profile }, timer: { ...initial.timer, ...saved?.timer }, bodyPrefs: { ...initial.bodyPrefs, ...saved?.bodyPrefs }, nutritionPrefs: { ...initial.nutritionPrefs, ...saved?.nutritionPrefs }, ready: true, unlinked: raw ? unlinkedOf(data.photoAssets) : [] });
  },
  set(patch) { set(patch); },
  setProfile(patch) { set((s) => ({ profile: { ...s.profile, ...patch } })); },
  setTimer(patch) { set((s) => ({ timer: { ...s.timer, ...patch } })); },
  setBodyPrefs(patch) { set((s) => ({ bodyPrefs: { ...s.bodyPrefs, ...patch } })); },
  setNutritionPrefs(patch) { set((s) => ({ nutritionPrefs: { ...s.nutritionPrefs, ...patch } })); },
  recordExport(exportedAt) { set((s) => ({ coachExports: [exportedAt, ...s.coachExports.filter((x) => x !== exportedAt)].slice(0, 20) })); },
  applyDecision(d, groups) {
    const s = get();
    if (d.errors.length || !groups.length) return 'Nothing to apply.';
    if (s.decisionIds.includes(d.id)) return `Decision ${d.id} was already answered.`;
    const t = groups.includes('training') ? d.training : null;
    if (groups.includes('training') && !t) return 'The training part cannot be applied.';
    const why = t ? patchRefused(s, t) : null;
    if (why) return why;
    const n = groups.includes('nutrition') ? d.nutrition : null;
    if (n && JSON.stringify(s.targets) !== JSON.stringify(n.from)) return 'Your targets changed since: nothing was applied.';
    const at = new Date().toISOString();
    const before = { sessions: t ? t.base : [], plan: t ? { programId: t.programId, revision: t.from } : null, targets: n ? s.targets : null, lastReviewAt: s.nutritionPrefs.lastReviewAt };
    const reminders = groups.includes('reminders') ? d.reminders.map((r) => ({ id: uid(), at, kind: 'intake' as const, title: r.kind === 'bodyCheck' ? 'Body check suggested' : 'Check-in suggested', body: r.text, read: false })) : [];
    // One step: the parts ticked are applied, the others declined; the decision is answered once.
    set((st) => ({
      ...(t ? patchApplied(st, t, at) : {}),
      // A food change from a coach is a review: the next one is 14 days on (energy.ts).
      ...(n ? { targets: n.to, nutritionPrefs: { ...st.nutritionPrefs, lastReviewAt: today() } } : {}),
      ...(reminders.length ? { inbox: [...reminders, ...st.inbox].slice(0, 100) } : {}),
      decisionIds: [...st.decisionIds, d.id],
      decisions: [{ id: d.id, at, applied: groups, before, after: { sessions: t ? t.sessions : [], plan: t ? { programId: t.programId, revision: t.to } : null, targets: n ? n.to : null, reminders: reminders.map((r) => r.id) } }, ...st.decisions].slice(0, 50),
    }));
    return null;
  },
  undoDecision(id) {
    const s = get();
    const r = s.decisions.find((x) => x.id === id && !x.undone);
    if (!r) return false;
    const sessionsSame = r.after.sessions.every((a) => JSON.stringify(s.sessions.find((x) => x.id === a.id)) === JSON.stringify(a));
    const planSame = !r.after.plan || s.planFiles[r.after.plan.programId]?.revision === r.after.plan.revision;
    const targetsSame = !r.after.targets || JSON.stringify(s.targets) === JSON.stringify(r.after.targets);
    if (!sessionsSame || !planSame || !targetsSame) return false;
    set((st) => ({
      sessions: st.sessions.map((x) => r.before.sessions.find((b) => b.id === x.id) ?? x),
      ...(r.before.plan ? { planFiles: { ...st.planFiles, [r.before.plan.programId]: { ...st.planFiles[r.before.plan.programId], revision: r.before.plan.revision } } } : {}),
      ...(r.before.targets ? { targets: r.before.targets, nutritionPrefs: { ...st.nutritionPrefs, lastReviewAt: r.before.lastReviewAt } } : {}),
      inbox: st.inbox.filter((m) => !r.after.reminders.includes(m.id)),
      decisionIds: st.decisionIds.filter((x) => x !== id),
      decisions: st.decisions.map((x) => (x.id === id ? { ...x, undone: new Date().toISOString() } : x)),
    }));
    return true;
  },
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
        days: p.days.map((d) => d.id !== dayId ? d : { ...d, exercises: [...d.exercises, counted({ exerciseId, sets: 3, minReps: 8, maxReps: 12, rir: 2, restSeconds: s.timer.defaultRest ?? 120, loadKg: null }, byId[exerciseId])] }),
      }),
    }));
  },

  startSession({ dayId, sessionId, empty }) {
    const s = get();
    const open = s.sessions.find((x) => x.id === (sessionId ?? s.activeSession) && !x.finishedAt);
    // No day and not "empty" means "resume"; an empty workout is always a new one.
    // Made lighter once, as it starts, when you agreed to that for today.
    const ease = easeOn(s.yond, today()), planned = (plan: Prescription[]) => (ease ? eased(plan, ease) : plan);
    if (open && (sessionId || (!dayId && !empty))) {
      set({ activeSession: open.id, sessions: mapSession(s.sessions, open.id, (x) => (x.startedAt ? x : { ...x, plan: x.sets.length ? x.plan : planned(x.plan), startedAt: new Date().toISOString() })) });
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
      date: today(), plan: empty || !day ? [] : planned(day.exercises.map((x) => ({ ...x }))), sets: [],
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
  setMachine(setIds, profileId) {
    const ids = new Set(setIds);
    set((s) => ({ sessions: s.sessions.map((x) => (!x.sets.some((y) => ids.has(y.id)) ? x : { ...x, sets: x.sets.map((y) => {
      if (!ids.has(y.id)) return y;
      const { profileId: _was, ...rest } = y;
      return { ...rest, ...(profileId ? { profileId } : {}) };
    }) })) }));
  },
  saveProfile(p) { set((s) => ({ equipmentProfiles: [...s.equipmentProfiles.filter((x) => x.id !== p.id), p] })); },
  deleteProfile(id) {
    // Its sets stay, on no machine: they go on counting, and can be put on another one.
    const ids = get().sessions.flatMap((x) => x.sets.filter((y) => y.profileId === id).map((y) => y.id));
    if (ids.length) get().setMachine(ids);
    set((s) => ({ equipmentProfiles: s.equipmentProfiles.filter((x) => x.id !== id), profileUse: Object.fromEntries(Object.entries(s.profileUse).filter(([, u]) => u.profileId !== id)) }));
  },
  useProfile(exerciseId, use) {
    set((s) => {
      const next = { ...s.profileUse };
      if (use) next[exerciseId] = use; else delete next[exerciseId];
      // A machine picked for an exercise is assigned to it, so it is offered there first next time.
      const equipmentProfiles = use ? s.equipmentProfiles.map((p) => (p.id === use.profileId && !p.exercises?.includes(exerciseId) ? { ...p, exercises: [...(p.exercises ?? []), exerciseId] } : p)) : s.equipmentProfiles;
      return { profileUse: next, equipmentProfiles };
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
      return { ...x, plan: [...x.plan, counted({ exerciseId, sets: 3, minReps: 8, maxReps: 12, rir: 2, restSeconds: s.timer.defaultRest ?? 120, loadKg: null, ...(occurrence ? { occurrence } : {}) }, byId[exerciseId])] };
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

  startRest(seconds, exerciseId, sessionId, same) {
    const { yond } = get();
    set({ rest: { endsAt: Date.now() + seconds * 1000, total: seconds, paused: null, exerciseId, sessionId }, yond: { ...yond, said: yond?.said ?? [], rests: (yond?.rests ?? 0) + (same ? 0 : 1) } });
  },
  pauseRest() {
    const r = get().rest;
    if (r.endsAt) set({ rest: { ...r, paused: Math.max(0, r.endsAt - Date.now()), endsAt: null } });
  },
  resumeRest() {
    const r = get().rest;
    if (r.paused !== null) set({ rest: { ...r, endsAt: Date.now() + r.paused, paused: null } });
  },
  addRest(seconds, at = Date.now()) {
    const r = get().rest;
    if (r.endsAt) set({ rest: { ...r, endsAt: Math.max(at, r.endsAt + seconds * 1000), total: Math.max(1, r.total + seconds) } });
    else if (r.paused !== null) set({ rest: { ...r, paused: Math.max(0, r.paused + seconds * 1000), total: Math.max(1, r.total + seconds) } });
  },
  stopRest() { set({ rest: initial.rest }); },
  restPress(p) {
    const r = get().rest;
    if (!r.endsAt || r.endsAt !== p.token || p.token <= p.pressedAt) return false;
    if (p.action === 'skip') get().stopRest();
    else get().addRest(p.action === 'minus' ? -15 : 15, p.pressedAt);
    return true;
  },

  saveFood(food) { set((s) => ({ foods: { ...s.foods, [food.id]: { ...s.foods[food.id], ...food, favorite: s.foods[food.id]?.favorite ?? food.favorite } } })); },
  deleteFood(id) { set((s) => { const foods = { ...s.foods }; delete foods[id]; return { foods }; }); },
  toggleFavorite(id) { set((s) => (s.foods[id] ? { foods: { ...s.foods, [id]: { ...s.foods[id], favorite: !s.foods[id].favorite } } } : {})); },
  logFood(food, amount, meal, date, nutrients, time = clock(), keep) {
    get().saveFood({ ...food, lastUsed: new Date().toISOString() });
    const entry: FoodEntry = { id: uid(), date, meal, foodId: food.id, name: food.name, brand: food.brand, image: food.image, amount, basis: food.basis, nutrients, loggedAt: keep?.loggedAt ?? new Date().toISOString(), time, ...(keep?.from ? { from: keep.from } : {}), ...(keep?.group ? { group: keep.group } : {}) };
    set((s) => ({ entries: [...s.entries, entry] }));
  },
  deleteEntry(id) { set((s) => ({ entries: s.entries.filter((e) => e.id !== id) })); },
  deleteEntries(ids) { const out = new Set(ids); set((s) => ({ entries: s.entries.filter((e) => !out.has(e.id)) })); },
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
  logMeal(m, items, meal, date, time = clock(), replace = []) {
    const at = new Date().toISOString();
    const group = uid();
    const out = new Set(replace);
    const add: FoodEntry[] = items.filter((x) => x.amount > 0).map((x) => ({
      id: uid(), date, meal, foodId: x.foodId, name: x.name, brand: x.brand, image: x.image, amount: Math.round(x.amount * 10) / 10, basis: x.basis,
      nutrients: scale(x.per100, x.amount), loggedAt: at, time, from: m.name, group,
    }));
    set((s) => {
      const foods = { ...s.foods };
      for (const x of items) if (foods[x.foodId]) foods[x.foodId] = { ...foods[x.foodId], lastUsed: at };
      return { entries: [...s.entries.filter((e) => !out.has(e.id)), ...add], foods, savedMeals: s.savedMeals.map((x) => (x.id === m.id ? { ...x, lastUsed: at } : x)) };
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
    const files: string[] = [];
    set((s) => {
      const body = s.body.filter((x) => x.id !== id);
      const gone = s.photoSessions.filter((x) => x.entryId === id);
      const photoSessions = s.photoSessions.filter((x) => x.entryId !== id);
      return { body, sessions: refillBodyKg(s.sessions, body, byId), photoSessions, photoAssets: dropUnused(s.photoAssets, gone, photoSessions, files), bodyPrefs: baselineAfter(s.bodyPrefs, photoSessions) };
    });
    removeFiles(get(), files);
  },
  applyReschedule(o, previewed) {
    const s = get();
    // Program workouts the change touches, as the planner saw them: copied in memory only, and stored in the
    // same step as the change, once every check has passed. A refused change writes nothing.
    const held = o.changes.flatMap((c) => {
      const p = previewed.find((x) => x.id === c.sessionId);
      return p && p.programId && p.dayId && !s.sessions.some((x) => x.id === p.id) ? [programDayCopy(s, p.date, p.dayId)].filter((x): x is Session => !!x) : [];
    });
    const sessions = [...s.sessions, ...held];
    const ids = new Set(o.changes.map((c) => c.sessionId));
    const now = sessions.filter((x) => ids.has(x.id));
    const same = now.length === ids.size && now.every((x) => !x.startedAt && !x.finishedAt && JSON.stringify(x) === JSON.stringify(previewed.find((p) => p.id === x.id)));
    // Nothing new on the days it moves to since the preview (a workout planned there meanwhile).
    const days = new Set(o.changes.flatMap((c) => (c.kind === 'move' ? [c.to] : c.kind === 'add' ? [c.date] : [])));
    const onDays = (list: Session[]) => list.filter((x) => days.has(x.date)).map((x) => x.id).sort().join();
    if (!same || onDays(sessions) !== onDays(previewed)) return false;
    const after = applyOption(sessions, o, new Date().toISOString());
    set({ sessions: after, rescheduleUndo: { at: new Date().toISOString(), before: now, after: after.filter((x) => ids.has(x.id)), held: held.map((x) => x.id) } });
    return true;
  },
  holdProgramDay(date, dayId) {
    const s = get();
    const copy = programDayCopy(s, date, dayId);
    if (!copy) return null;
    if (!s.sessions.some((x) => x.id === copy.id)) set({ sessions: [...s.sessions, copy] });
    return copy.id;
  },
  undoReschedule() {
    const u = get().rescheduleUndo;
    if (!u) return false;
    if (!undoable(u, get().sessions)) {
      set({ rescheduleUndo: null }); // no longer possible: the offer goes away
      return false;
    }
    // Back as before; program workouts the change wrote down go back to being the program's own.
    set((st) => ({ sessions: st.sessions.filter((x) => !u.held?.includes(x.id)).map((x) => u.before.find((b) => b.id === x.id) ?? x), rescheduleUndo: null }));
    return true;
  },
  bodyCheckFor(date) {
    const had = checkOn(get().body, date);
    if (had) return had.id;
    const id = uid();
    get().saveBody({ id, date, weightKg: null, waistCm: null, chestCm: null, armCm: null, thighCm: null });
    return id;
  },
  savePhotoSession(session, assets) {
    set((s) => ({
      photoSessions: [...s.photoSessions.filter((x) => x.id !== session.id), session],
      photoAssets: [...s.photoAssets.filter((a) => !assets.some((n) => n.id === a.id)), ...assets],
      unlinked: s.unlinked.filter((p) => !assets.some((a) => a.path === p)),
    }));
    saveNow(get()); // written at once: the files are already in place, so the record must not wait
  },
  saveReadings(date, readings, conditions) {
    const id = get().bodyCheckFor(date);
    const e = get().body.find((b) => b.id === id)!;
    // Measured again the same day the same way: the new readings join the earlier ones (none is dropped).
    // Measured another way (tape, method, person): kept as its own reading beside it.
    const sites = [...(e.sites ?? [])];
    for (const n of readings) {
      const i = sites.findIndex((r) => r.site === n.site && r.side === n.side && sameContext(r, n));
      if (i >= 0) sites[i] = { ...sites[i], values: [...sites[i].values, ...n.values] };
      else sites.push(n);
    }
    get().saveBody({ ...e, sites, ...(conditions && !e.conditions ? { conditions } : {}) });
  },
  adoptUnlinked(date) {
    const paths = get().unlinked;
    if (!paths.length) return;
    const entryId = get().bodyCheckFor(date);
    const assets = paths.map((path) => ({ id: path.replace(/^photos\//, '').replace(/\.jpg$/, ''), path, sha256: null, width: null, height: null, createdAt: null }));
    get().savePhotoSession({
      id: uid(), entryId, protocol: 'unknown', source: 'import', capturedAt: null, setup: null,
      views: assets.map((a) => ({ id: `${a.id}-v`, pose: 'unknown', assetId: a.id, capturedAt: null, standardized: false, mirrored: false, quality: null })),
    }, assets);
  },
  discardUnlinked() {
    const files = get().unlinked;
    set({ unlinked: [] });
    for (const f of files) deletePhoto(f);
  },

  deletePhotoView(sessionId, viewId) {
    const files: string[] = [];
    set((s) => {
      const session = s.photoSessions.find((x) => x.id === sessionId);
      if (!session) return {};
      const views = session.views.filter((v) => v.id !== viewId);
      const photoSessions = views.length ? s.photoSessions.map((x) => (x.id === sessionId ? { ...x, views } : x)) : s.photoSessions.filter((x) => x.id !== sessionId);
      return { photoSessions, photoAssets: dropUnused(s.photoAssets, [session], photoSessions, files), bodyPrefs: baselineAfter(s.bodyPrefs, photoSessions) };
    });
    removeFiles(get(), files);
  },
  saveCheck(c) { set((s) => ({ checks: [...s.checks.filter((x) => x.date !== c.date), c] })); },

  applyPatch(p) {
    const why = patchRefused(get(), p);
    if (why) return why;
    set((st) => patchApplied(st, p, new Date().toISOString()));
    return null;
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
        sessions: [...s.sessions.filter((x) => !out.has(x.id)), ...countInTime(helpUnderZero(sessions, byId), byId)],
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
  // A restored file goes through the same migration as a file loaded at start; photos it does not list
  // stay on the iPhone and are offered back (never deleted silently).
  snapshot() {
    const { ready, unlinked, ...rest } = get();
    return Object.fromEntries(Object.entries(rest).filter(([, v]) => typeof v !== 'function')) as Partial<Data>;
  },
  replaceAll(data) {
    const d = { ...initial, ...load(data, false) };
    set({ ...d, profile: { ...initial.profile, ...d.profile }, timer: { ...initial.timer, ...d.timer }, bodyPrefs: { ...initial.bodyPrefs, ...d.bodyPrefs }, ready: true, unlinked: unlinkedOf(d.photoAssets) });
  },
  reset() {
    set({ ...initial, ready: true, unlinked: [] });
    saveNow(get());
    deleteAllPhotos(); // erasing everything takes the photo files too
  },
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
/** The days that count as complete: every past day with food logged (a day completes itself once it is over). */
export const foodDaysOf = (s: Pick<Data, 'entries'>) => completeDays(s.entries, today());
export const latestWeight = (s: State) => [...s.body].reverse().find((b) => b.weightKg)?.weightKg ?? null;

/** Seconds left on the rest timer now (0 when none is running). */
export function restLeft() {
  const r = useStore.getState().rest;
  return r.endsAt ? Math.max(0, (r.endsAt - Date.now()) / 1000) : 0;
}

/** The time now in ms, and whole seconds since a time (a hold timer): kept out of screens' render code. */
export const nowMs = () => Date.now();
export const secondsSince = (ms: number) => Math.max(0, Math.round((Date.now() - ms) / 1000));
