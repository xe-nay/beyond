// Yond's logic: what he may say, and when. Pure: what the app knows goes in, at most one line comes out. He says what
// was logged and asks one thing; missing information stays unknown and is asked about, never guessed. Pain comes before
// everything. An accepted suggestion changes today's workout only. The screens draw a line with YondTalk and act on the answer.
import { liftsDown, repGain, restTooShort, straight, unplannedFailures, type PR, type StartWeight } from './calc.ts';
import { addDays, daysBetween } from './dates.ts';
import type { Proverb } from './proverbs.ts';
import { sleepOf } from './readiness.ts';
import type { Prescription, RecoveryCheck, Session } from './types.ts';

/** How he stands while he says it (components/Figure has the pictures). */
export type Pose = 'crossed' | 'hips' | 'think' | 'point' | 'calm' | 'stop' | 'watch' | 'double' | 'sit' | 'fist' | 'shake' | 'good' | 'flex' | 'flexside' | 'tower' | 'back' | 'bar';
interface Reply { id: string; text: string; /** His word back. */ reply?: string; main?: boolean }
export interface Line { /** The topic, and the exercise or day it is about: not brought up again for a while. */ key: string; pose: Pose; title?: string; say: string; more?: string; why?: string; answers?: Reply[] }
/** A line with what each answer does. */
export interface Talk extends Omit<Line, 'key' | 'answers'> { id: string; answers?: (Omit<Reply, 'id'> & { /** It only sends him away. */ closes?: boolean; go: () => void })[]; onClose?: () => void }
export const talkOf = (l: Line, act: (id: string) => void): Talk => ({ ...l, id: `${l.key}|${l.say}`, answers: l.answers?.map(({ id, ...a }) => ({ ...a, closes: id === 'close' || id === 'skip', go: () => act(id) })), onClose: () => act('close') });

/** What he remembers, kept in the state: when he said what and the answer, and how you want him. */
export interface YondMemory {
  said: { key: string; date: string; answer?: string }[];
  /** Things he may bring up by himself in a day (0, 1 or 2). What today's workout needs is not counted, but at 0 he only answers. */
  aDay?: 0 | 1 | 2;
  /** How many rests were started: which proverb comes next. */
  rests?: number;
  /** The day of the weekly look back, 0 = Monday. */
  reviewDay?: number;
  /** When he may ask about protein, "19:00"; off without it. */
  proteinAt?: string;
  /** The news that were read. */
  news?: string;
  /** Lighter workouts you agreed to, from one date to another. */
  ease?: Ease;
}
/** A lighter workout: this share of the sets, and at least this many reps left. */
export interface Ease { from: string; to: string; share: number; rir: number }

const h = (minutes: number) => `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${String(minutes % 60).padStart(2, '0')} min` : ''}`;

// ---- pain ----
/** Whatever else is due: the stop, and where to go with it. No name for the injury, no other exercise in its place. */
export const PAIN: Line = {
  key: 'pain', pose: 'stop', title: 'Pain', say: 'Stop this movement now.',
  more: 'Severe or getting worse: see a doctor today. After an injury, a part out of shape or new numbness: emergency care.',
  answers: [{ id: 'end', text: 'End session', main: true }, { id: 'leave', text: 'Leave it' }, { id: 'close', text: 'Cancel' }],
};
/** The exercises pain was reported on in a workout. */
export const painIn = (s: Pick<Session, 'skipped'>) => (s.skipped ?? []).filter((x) => x.reason === 'pain').map((x) => x.id);

// ---- before the workout ----
/** What a first workout after `days` off looks like; null for a short one. The last weights are the ceiling. */
export function easeAfter(days: number): { share: number; rir: number } | null {
  return days < 14 ? null : { share: 2 / 3, rir: days < 56 ? 3 : 4 };
}
export const easeOn = (m: YondMemory | undefined, date: string) => (m?.ease && date >= m.ease.from && date <= m.ease.to ? m.ease : null);
/** A plan made lighter: fewer sets, more left in each, no optional steps. */
export const eased = (plan: Prescription[], e: Pick<Ease, 'share' | 'rir'>): Prescription[] => plan.map((p) => {
  const sets = Math.max(1, Math.round(p.sets * e.share)), rir = Math.max(p.rir, e.rir);
  // The last weight is the ceiling: 'reps' never puts it up.
  return { ...p, sets, rir, technique: undefined, progression: 'reps' as const, ...(p.setPlan ? { setPlan: p.setPlan.slice(0, sets).map((t) => ({ ...t, rir: Math.max(t.rir, e.rir), extensions: t.extensions?.filter((x) => !x.optional) })) } : {}) };
});

export interface Today {
  date: string; /** Minutes since midnight. */ minute: number;
  sessions: Session[]; checks: RecoveryCheck[];
  /** Today's workout not started yet. */
  planned: string | null;
  /** A workout is open: he waits. */
  training: boolean;
  missed: { key: string; name: string; date: string } | null;
  protein: { eaten: number; goal: number } | null;
  /** The news there are to tell (src/news.ts), by their name. */
  news: string | null;
  names: (exerciseId: string) => string;
}
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const dayName = (date: string) => DAYS[(new Date(`${date}T12:00:00`).getDay() + 6) % 7];
const words = (n: number) => ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven'][n] ?? String(n);
const many = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** What today's workout needs to know: asked whatever the daily limit is. */
function forToday(x: Today): Line[] {
  if (!x.planned) return [];
  const c = x.checks.find((y) => y.date === x.date), out: Line[] = [];
  const last = x.sessions.filter((s) => s.finishedAt && s.date < x.date).map((s) => s.date).sort().pop();
  const off = last ? daysBetween(last, x.date) : 0;
  if (!c) out.push({ key: `checkin:${x.date}`, pose: 'crossed', say: `${x.planned}. Ready?`, answers: [{ id: 'ready', text: 'Ready', main: true }, { id: 'tired', text: 'Tired' }, { id: 'hurts', text: 'It hurts' }] });
  else if (sleepOf(c) === null) out.push({ key: `sleep:${x.date}`, pose: 'think', say: 'How long did you sleep?', answers: [...[5, 6, 7, 8].map((n) => ({ id: String(n), text: `${n} h` })), { id: 'skip', text: 'Skip' }] });
  if (easeAfter(off)) out.push({ key: `break:${last}`, pose: 'fist', say: `Nothing logged for ${off} days. A break?`, answers: [{ id: 'break', text: 'A break', main: true, reply: `Good. Fewer sets, ${easeAfter(off)!.rir} reps left in each. Last weights are the ceiling.` }, { id: 'trained', text: 'I trained', reply: 'Then we go on as planned.' }, { id: 'ill', text: 'Ill or hurt', reply: 'Then not by my table. Go by what your doctor said.' }] });
  return out;
}

/** What an answer says about the day, for its check-in; null when he was sent away: what was not answered stays unknown. */
export function checkFrom(key: string, id: string): { energy: number } | { sleepHours: number } | null {
  if (key.startsWith('checkin:')) return id === 'ready' ? { energy: 4 } : id === 'tired' ? { energy: 2 } : null;
  return key.startsWith('sleep:') && Number.isFinite(Number(id)) ? { sleepHours: Number(id) } : null;
}

/** The last seven days, in their own numbers; null when nothing was logged. */
function weekLine(x: Pick<Today, 'date' | 'sessions' | 'names'>): Line | null {
  const done = x.sessions.filter((s) => s.finishedAt), week = done.filter((s) => s.date > addDays(x.date, -7) && s.date <= x.date);
  if (!week.length) return null;
  const g = repGain(done, x.date), c = weekChange(done, x.date);
  return { key: `week:${x.date}`, pose: 'tower', say: `${words(week.length)} workout${week.length === 1 ? '' : 's'} logged.`,
    more: g ? `${x.names(g.exerciseId)} went up by ${many(g.reps, 'rep')} at the same weight.` : c && c.now !== c.before ? `${c.now} working sets, ${Math.abs(c.now - c.before)} ${c.now > c.before ? 'more' : 'fewer'} than your usual week.` : undefined,
    answers: [{ id: 'week', text: 'See my week', main: true }, { id: 'later', text: 'Later' }] };
}

// ---- when you tap him ----
export const ASK: Line = { key: 'ask', pose: 'hips', say: 'What do you need?', answers: [{ id: 'lift', text: 'What do I lift today?', main: true }, { id: 'eat', text: 'What do I eat now?' }, { id: 'myweek', text: 'How is my week?' }] };
/** `first`: the first exercise of today's workout and what is meant for it; null without a workout. `done`: it was done. */
export const liftLine = (first: { name: string; title?: string; basis?: string } | null, done: boolean): Line => (first
  ? { key: 'lift', pose: 'point', say: `${first.name} first.`, more: [first.title && `${first.title}.`, first.basis].filter(Boolean).join(' ') || undefined, answers: [{ id: 'start', text: 'Start workout', main: true }, { id: 'later', text: 'Later' }] }
  : done ? { key: 'lift', pose: 'flex', say: 'Done for today.', more: 'Eat and sleep. That is the other half.', answers: [{ id: 'later', text: 'Good', main: true }] }
    : { key: 'lift', pose: 'calm', say: 'No lifting planned today.', answers: [{ id: 'plan', text: 'Plan a workout', main: true }, { id: 'later', text: 'Rest day' }] });
/** From your own goals and foods. A day without food logged says nothing about what was eaten. */
export function eatLine(x: { eaten: { kcal: number; protein: number }; goal: { kcal: number; protein: number }; ideas: string[] }): Line {
  if (x.eaten.kcal <= 0) return { key: 'eat', pose: 'shake', say: 'Nothing logged yet.', more: 'Log what you had, then I can tell you what is left.', answers: [{ id: 'food', text: 'Add food', main: true }, { id: 'later', text: 'Later' }] };
  const protein = Math.round(x.goal.protein - x.eaten.protein), kcal = Math.round(x.goal.kcal - x.eaten.kcal);
  return { key: 'eat', pose: 'shake', say: protein > 0 ? `${protein} g of protein left.` : 'Protein is done.', more: [kcal > 0 ? `${kcal.toLocaleString('en')} kcal left today.` : `${Math.abs(kcal).toLocaleString('en')} kcal over your goal.`, ...(protein > 0 ? x.ideas : [])].join('\n'), answers: [{ id: 'food', text: 'Add food', main: true }, { id: 'later', text: 'Later' }] };
}
/** A meal was logged: what it brought and how far the day is. No grade. */
export const mealLine = (protein: number, eaten: number, goal: number): Line | null => (Math.round(protein) < 10 ? null
  : { key: 'meal', pose: 'good', say: `${Math.round(protein)} g protein logged.`, more: eaten >= goal ? `${Math.round(eaten)} g today. Goal reached.` : `${Math.round(eaten)} of ${goal} g today.` });
export const myWeek = (x: Pick<Today, 'date' | 'sessions' | 'names'>): Line => weekLine(x) ?? { key: 'week', pose: 'calm', say: 'No workout logged this week.', answers: [{ id: 'later', text: 'I will change that', main: true }] };

/** What he may bring up by himself, the most useful first. */
function onHisOwn(x: Today, m: YondMemory): Line[] {
  const out: Line[] = [], done = x.sessions.filter((s) => s.finishedAt);
  if (x.missed) out.push({ key: `missed:${x.missed.key}`, pose: 'watch', say: `${dayName(x.missed.date)}'s ${x.missed.name} isn't logged.`, more: 'Done somewhere else, or not yet?', answers: [{ id: 'move', text: 'Move it', main: true }, { id: 'did', text: 'I did it', reply: 'Good. Nothing to move then.' }, { id: 'leave', text: 'Leave it', reply: 'Left. The plan goes on.' }] });
  const down = liftsDown(done, x.date), tired = [...x.checks].sort((a, b) => a.date.localeCompare(b.date)).slice(-2);
  const worn = tired.length === 2 && tired.every((c) => (c.energy ?? 5) <= 2 && daysBetween(c.date, x.date) <= 7);
  if (down.length >= 2 && worn) out.push({ key: 'light', pose: 'sit', say: `${many(down.length, 'lift')} down, and you're worn out.`, more: 'One lighter week: a third fewer sets, 3 reps left in each, no optional steps.', answers: [{ id: 'light', text: 'One light week', main: true, reply: 'Good. We look again after it.' }, { id: 'no', text: 'Not now', reply: 'Your call.' }] });
  else for (const d of down) out.push({ key: `down:${d.exerciseId}`, pose: 'think', say: `${x.names(d.exerciseId)}: ${d.base} reps, now ${d.last.join(' and ')}.`, more: 'Same weight, two sessions running. What changed?', answers: [{ id: 'sleep', text: 'Sleep', reply: 'Then we fix that first. The plan stays.' }, { id: 'food', text: 'Food', reply: 'Then eat before you cut anything.' }, { id: 'nothing', text: 'Nothing', reply: 'Then leave one set out next time, and see if it turns.' }] });
  for (const f of unplannedFailures(done, x.date)) out.push({ key: `failure:${f.exerciseId}`, pose: 'crossed', say: `${x.names(f.exerciseId)}: to failure in ${f.sessions} sessions.`, more: `The plan leaves ${f.planned}. The set after it fell short.`, answers: [{ id: 'ok', text: 'I\'ll leave some', main: true, reply: 'That is how the next set stays yours.' }, { id: 'meant', text: 'I meant it', reply: 'Then own it.' }] });
  const at = m.proteinAt ? Number(m.proteinAt.slice(0, 2)) * 60 + Number(m.proteinAt.slice(3)) : null;
  if (at !== null && x.minute >= at && x.protein && x.protein.eaten > 0 && x.protein.goal - x.protein.eaten >= 5) out.push(m.said.some((s) => s.key === `protein:${x.date}` && s.answer === 'all')
    ? { key: `ideas:${x.date}`, pose: 'shake', say: `You've logged ${Math.round(x.protein.eaten)} of ${x.protein.goal} g.`, more: `Want ideas for the remaining ${Math.round(x.protein.goal - x.protein.eaten)} g?`, answers: [{ id: 'ideas', text: 'Show me', main: true }, { id: 'no', text: 'No' }] }
    : { key: `protein:${x.date}`, pose: 'shake', say: 'Is today\'s food all in?', answers: [{ id: 'all', text: 'All in', main: true }, { id: 'open', text: 'Not yet', reply: 'Then no numbers from me.' }] });
  if (dayName(x.date) === DAYS[m.reviewDay ?? 6] && x.minute >= 17 * 60) { const week = weekLine(x); if (week) out.push(week); }
  if (x.news && m.news !== x.news && done.length) out.push({ key: `new:${x.news}`, pose: 'double', say: 'I got an upgrade.', answers: [{ id: 'news', text: 'Show me', main: true }, { id: 'skip', text: 'Skip' }] });
  return out;
}

/** A subject comes back after this many days at the earliest. */
const AGAIN = 7;
/** Whether something was said or answered in the last days. */
export const heard = (m: YondMemory | undefined, key: string, date: string) => !!m?.said.some((s) => s.key === key && daysBetween(s.date, date) < AGAIN);
/** The one thing he says on Today now, or nothing. */
export function lineToday(x: Today, m: YondMemory = { said: [] }): Line | null {
  if (x.training) return null;
  const answered = (k: string) => m.said.some((s) => s.key === k && s.answer !== undefined);
  const first = m.aDay === 0 ? null : forToday(x).find((l) => !answered(l.key));
  if (first) return first;
  const open = (k: string) => m.said.some((s) => s.key === k && s.date === x.date && s.answer === undefined);
  const lately = (k: string) => heard({ said: m.said.filter((s) => s.date !== x.date || s.answer !== undefined) }, k, x.date);
  // The second half of a question already answered is not a new subject.
  const spoken = new Set(m.said.filter((s) => s.date === x.date && !/^(checkin|sleep|break|ideas):/.test(s.key)).map((s) => s.key)).size;
  const lines = onHisOwn(x, m).filter((l) => !lately(l.key) && !answered(`${l.key}`));
  return lines.find((l) => open(l.key)) ?? lines.find((l) => l.key.startsWith('ideas:') || spoken < (m.aDay ?? 1)) ?? null;
}
/** What is kept of a line shown or answered. Only what can still matter is kept. */
export function remember(m: YondMemory = { said: [] }, key: string, date: string, answer?: string): YondMemory {
  const had = m.said.find((s) => s.key === key && (s.date === date || answer !== undefined));
  if (had && had.answer === answer) return m;
  return { ...m, said: [...m.said.filter((s) => s !== had && daysBetween(s.date, date) < 60), { key, date: had?.date ?? date, ...(answer !== undefined ? { answer } : {}) }] };
}

// ---- in the workout ----
export interface WeightAsk {
  key: string; /** The exercise. */ name: string; /** The weight set now and the one he means, as written. */ now: string; to: string; up: boolean; warmup: boolean;
  /** Where it comes from: "80 kg × 10", what was left in it, and when. */
  from: string; left: string | null; when: 'today' | 'last'; goal: string;
}
const basisOf = (x: WeightAsk) => `${x.when === 'today' ? 'Just now' : 'Last time'}: ${x.from}${x.left === null ? '' : `, ${x.left} left`}. Goal: ${x.goal}.`;
/** He would load another weight: he says it, and you answer. */
export const weightLine = (x: WeightAsk): Line => ({
  key: `weight:${x.key}:${x.to}`, pose: x.up ? 'point' : 'calm',
  say: x.warmup ? `Work sets: ${x.to}.` : x.when === 'last' ? `${x.name}: ${x.to} today.` : x.up ? `${x.to} for the next set.` : `Go lighter: ${x.to}.`, more: basisOf(x),
  answers: [{ id: 'take', text: `Load ${x.to}`, main: true }, { id: 'keep', text: `Keep ${x.now}` }],
});
/** The weight on is the one he means; said when he is asked. */
export const holdLine = (x: WeightAsk): Line => ({ key: `hold:${x.key}`, pose: 'crossed', say: `Stay at ${x.to}.`, more: basisOf(x) });
/** A step bigger than usual is never his to take: 10 to 12 kg dumbbells are 20 % more. */
export const bigStepLine = (key: string, to: string, now: string, reps: number | undefined, why: string): Line => ({
  key: `weight:${key}:${to}`, pose: 'think', say: `${to} is a big step.`, more: reps ? `You should get ${reps} reps there. Your call.` : 'Your call.', why,
  answers: [{ id: 'take', text: `Load ${to}`, main: true }, { id: 'keep', text: `Keep ${now}` }],
});
/** The start of an exercise, when he is asked. */
export const startLine = (key: string, kind: StartWeight['kind'] | 'hold', title: string, why: string): Line => ({
  key: `start:${key}`, pose: kind === 'increase' ? 'point' : kind === 'start' ? 'crossed' : 'calm', say: kind === 'start' ? 'First time. Find your weight.' : `${title}.`, more: why,
});
/** A rule of the plan, or the app's own, after a set. `change`: exactly what changes. */
export const ruleLine = (key: string, text: string, change: string, why: string, own: boolean): Line => ({
  key: `rule:${key}`, pose: 'calm', title: own ? undefined : 'From your plan', say: `${text}.`, more: change, why: `Because ${why}.`,
  answers: [{ id: 'take', text: 'Do it', main: true }, { id: 'keep', text: 'Not now' }],
});
/** The last set fell short in two sessions, after a short rest both times: a minute more, for this workout. */
export function restLine(sessions: Session[], p: Prescription, key: string): Line | null {
  const r = restTooShort(sessions, p);
  return r && { key: `rest:${key}`, pose: 'watch', say: 'One more minute of rest?', more: `Your last set fell short twice, after ${r.rests[0]} and ${r.rests[1]} s.`, answers: [{ id: 'take', text: '+60 s today', main: true }, { id: 'keep', text: 'Keep it' }] };
}
/** After the warm-up, when the night was short: a question, never a ban or a cut by itself. */
export function warmLine(check: RecoveryCheck | undefined): Line | null {
  const slept = sleepOf(check);
  if (slept === null || slept >= 360) return null;
  return { key: `night:${check!.date}`, pose: 'sit', say: 'How did your warm-up feel?', more: `You logged ${h(slept)} of sleep.`, answers: [{ id: 'normal', text: 'Normal', main: true }, { id: 'heavy', text: 'Heavy' }, { id: 'tired', text: 'Too tired' }, { id: 'pain', text: 'Pain' }] };
}

/** What each subject of his proverbs is called, and how he stands to say it. */
const ABOUT: Record<Proverb['about'], [title: string, pose: Pose]> = {
  life: ['On life', 'crossed'], love: ['On love', 'hips'], decision: ['On choosing', 'think'], hard: ['Listen', 'point'], family: ['On family', 'calm'],
  friends: ['On friends', 'fist'], money: ['On money', 'think'], pain: ['On hard times', 'sit'], respect: ['On respect', 'crossed'], time: ['On time', 'watch'],
  fear: ['On fear', 'point'], alone: ['On being alone', 'calm'], work: ['On your work', 'fist'],
};
/** One of his proverbs, over a rest. */
export const proverbLine = (p: Proverb): Line => ({ key: `proverb:${p.text}`, title: ABOUT[p.about][0], pose: ABOUT[p.about][1], say: p.text });

// ---- after the workout ----
/** One record, the one that says most: a real weight before reps at a weight, reps before an estimate. */
export function recordLine(prs: PR[], text: (p: PR) => string): Line | null {
  const best = (['weight', 'reps', 'e1rm'] as const).map((k) => prs.find((p) => p.kind === k)).find(Boolean);
  return best ? { key: `record:${best.exerciseId}`, pose: 'double', say: text(best), more: best.kind === 'weight' ? 'Your heaviest.' : best.kind === 'reps' ? 'Your most at this weight.' : 'Your best estimate yet. An estimate, not a test.' } : null;
}
/** Working sets of the last seven whole days, and the mean of the four weeks before them; null without all four. */
export function weekChange(sessions: Session[], today: string): { now: number; before: number } | null {
  const done = sessions.filter((s) => s.finishedAt), count = (from: number, to: number) => done.filter((s) => s.date >= addDays(today, -from) && s.date < addDays(today, -to)).reduce((n, s) => n + straight(s.sets).length, 0);
  const weeks = [1, 2, 3, 4].map((k) => count(7 * (k + 1), 7 * k));
  return weeks.every((n) => n > 0) ? { now: count(7, 0), before: Math.round(weeks.reduce((a, b) => a + b, 0) / 4) } : null;
}
/** The muscle group trained least against what you usually give it: its sets of the last seven days and the mean of the four weeks before.
 * Null in a week without training, without all four weeks, and when nothing is under seven tenths of a usual six sets or more. */
export function behind(sessions: Session[], today: string, setsOf: (sessions: Session[]) => Record<string, number>): { key: string; now: number; usual: number } | null {
  const done = sessions.filter((s) => s.finishedAt), span = (from: number, to: number) => done.filter((s) => s.date >= addDays(today, -from) && s.date < addDays(today, -to));
  const weeks = [1, 2, 3, 4].map((k) => span(7 * (k + 1), 7 * k)), week = done.filter((s) => s.date > addDays(today, -7) && s.date <= today);
  if (!week.length || weeks.some((w) => !w.length)) return null;
  const now = setsOf(week), usual = setsOf(weeks.flat());
  return Object.keys(usual).map((key) => ({ key, now: Math.round(now[key] ?? 0), usual: Math.round(usual[key] / 4) }))
    .filter((x) => x.usual >= 6 && x.now <= x.usual * 0.7).sort((a, b) => a.now / a.usual - b.now / b.usual)[0] ?? null;
}
/** What is left of a protein goal, from foods you have eaten before: the ones with most protein for their energy, and how much of each. */
export function proteinIdeas(foods: { name: string; basis: string; per100: { protein?: number | null; kcal?: number | null } }[], left: number): string[] {
  return foods.flatMap((f) => {
    const p = f.per100.protein ?? 0, kcal = f.per100.kcal ?? 0, amount = Math.round((left / p) * 20) * 5;
    return p >= 5 && kcal > 0 && amount <= 500 ? [{ share: (p * 4) / kcal, text: `${f.name}, ${amount} ${f.basis}` }] : [];
  }).sort((a, b) => b.share - a.share).slice(0, 3).map((x) => x.text);
}
