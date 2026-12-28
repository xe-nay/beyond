// What Yond says, and when he keeps quiet: the decisions of the logic review and its test cases.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Prescription, RecoveryCheck, Session, WorkoutSet } from './types.ts';
import { behind, bigStepLine, checkFrom, eased, easeAfter, easeOn, eatLine, liftLine, lineToday, mealLine, myWeek, PAIN, proteinIdeas, painIn, recordLine, remember, restLine, talkOf, warmLine, weekChange, weightLine, type Today, type YondMemory } from './yond.ts';

const day = (n: number) => `2030-01-${String(n).padStart(2, '0')}`;
const set = (reps: number, kg: number, x: Partial<WorkoutSet> = {}) => ({ id: `${reps}${kg}${Math.random()}`, exerciseId: 'row', loadKg: kg, reps, rir: 2, warmup: false, completedAt: '2030-01-01T10:00:00Z', restSeconds: null, ...x }) as WorkoutSet;
const done = (date: string, sets: WorkoutSet[] = [set(10, 80)]) => ({ id: date, programId: null, dayId: null, name: 'Pull', date, plan: [], sets, startedAt: `${date}T10:00:00Z`, finishedAt: `${date}T11:00:00Z`, sessionRpe: null, notes: '' }) as unknown as Session;
const check = (date: string, x: Partial<RecoveryCheck> = {}) => ({ date, energy: 4, soreness: null, stress: null, sleepHours: 8, ...x }) as RecoveryCheck;
// The 20th of January 2030 is a Sunday.
const x = (o: Partial<Today> = {}): Today => ({ date: day(20), minute: 9 * 60, sessions: [done(day(18))], checks: [], planned: null, training: false, missed: null, protein: null, news: null, names: () => 'Row', ...o });
const say = (o: Partial<Today> = {}, m?: YondMemory) => lineToday(x(o), m);
const slip = [done(day(5)), done(day(8)), done(day(11)), done(day(14), [set(8, 80)]), done(day(17), [set(8, 80)])];

test('the check-in is asked once, sleep after it, and a skipped answer stays unknown', () => {
  assert.equal(say({ planned: 'Legs' })?.key, `checkin:${day(20)}`);
  assert.equal(say({ planned: 'Legs', checks: [check(day(20), { sleepHours: null })] })?.key, `sleep:${day(20)}`);
  const m = remember(undefined, `sleep:${day(20)}`, day(20), 'skip');
  assert.equal(say({ planned: 'Legs', checks: [check(day(20), { sleepHours: null })] }, m), null);
  assert.equal(say(), null, 'nothing planned, nothing to say');
});
test('only an answer is written down for the day: sent away, nothing is', () => {
  const ready = `checkin:${day(20)}`, sleep = `sleep:${day(20)}`;
  assert.deepEqual([checkFrom(ready, 'ready'), checkFrom(ready, 'tired'), checkFrom(sleep, '7')], [{ energy: 4 }, { energy: 2 }, { sleepHours: 7 }]);
  for (const id of ['close', 'skip', 'hurts']) assert.deepEqual([checkFrom(ready, id), checkFrom(sleep, id)], [null, null], id);
  assert.equal(checkFrom('down:row', '5'), null);
  assert.equal(say({ planned: 'Legs' }, remember(undefined, ready, day(20), 'close')), null, 'not asked again today');
});
test('one Skip on a question that has its own', () => {
  const own = (l: ReturnType<typeof say>) => talkOf(l!, () => {}).answers!.some((a) => a.closes);
  assert.ok(own(say({ planned: 'Legs', checks: [check(day(20), { sleepHours: null })] })));
  assert.ok(!own(say({ planned: 'Legs' })));
});
test('he waits while you train', () => assert.equal(say({ planned: 'Legs', training: true, news: '2' }), null));
test('a short night is a question at the warm-up, not a ban', () => {
  assert.match(warmLine(check(day(20), { sleepHours: 5.3333 }))!.more!, /5 h 20 min/);
  assert.equal(warmLine(check(day(20), { sleepHours: 6 })), null);
  assert.equal(warmLine(undefined), null);
  assert.equal(warmLine(check(day(20), { sleepHours: null })), null);
});
test('time away is asked about before anything changes, and an accepted break is lighter', () => {
  const l = say({ planned: 'Legs', sessions: [done(day(2))], checks: [check(day(20))] })!;
  assert.match(l.say, /18 days. A break\?/);
  assert.equal(easeAfter(13), null);
  assert.deepEqual([easeAfter(14)!.rir, easeAfter(56)!.rir], [3, 4]);
  const p = { exerciseId: 'row', sets: 3, minReps: 8, maxReps: 10, rir: 1, restSeconds: 120, loadKg: null } as Prescription;
  assert.deepEqual(eased([p, { ...p, sets: 1, rir: 4 }], easeAfter(20)!).map((q) => [q.sets, q.rir]), [[2, 3], [1, 4]]);
  const m: YondMemory = { said: [], ease: { from: day(20), to: day(20), share: 1, rir: 3 } };
  assert.ok(easeOn(m, day(20)) && !easeOn(m, day(21)));
  assert.equal(say({ planned: 'Legs', sessions: [done(day(2))], checks: [check(day(20))] }, remember(undefined, l.key, day(20), 'trained')), null, 'answered: not asked again');
});
test('a lift going down is asked about; with several and two tired days, a light week', () => {
  assert.equal(say({ sessions: slip })?.key, 'down:row');
  assert.equal(say({ sessions: slip.slice(0, 4) }), null);
  const two = slip.map((s) => ({ ...s, sets: [...s.sets, { ...s.sets[0], exerciseId: 'curl' }] })), worn = [check(day(18), { energy: 2 }), check(day(20), { energy: 1 })];
  assert.equal(say({ sessions: two, checks: worn })?.key, 'light');
  assert.equal(say({ sessions: two, checks: [check(day(18)), worn[1]] })?.key, 'down:row');
});
test('one thing by himself in a day, two or none as you choose, and not again for a week', () => {
  const missed = { key: 'a', name: 'Legs', date: day(17) }, all = { sessions: slip, missed };
  const first = say(all)!;
  assert.match(first.say, /Thursday's Legs isn't logged/);
  let m = remember(undefined, first.key, day(20));
  assert.equal(say(all, m)?.key, first.key, 'shown once more until it is answered');
  assert.equal(remember(m, first.key, day(20)), m, 'one record of it, however often it is drawn');
  m = remember(m, first.key, day(20), 'leave');
  assert.equal(say(all, m), null);
  assert.equal(say(all, { ...m, aDay: 2 })?.key, 'down:row');
  assert.equal(say(all, { said: [], aDay: 0 }), null);
  assert.equal(say({ ...all, planned: 'Legs' }, { said: [], aDay: 0 }), null, 'never is never, on a training day too');
  const n = remember({ said: [] }, 'down:row', day(15), 'food');
  assert.equal(say({ sessions: slip }, n), null);
});
test('protein: only at your time, only when the food is all in, and never from an empty day', () => {
  const p = { protein: { eaten: 92, goal: 140 }, minute: 19 * 60 }, m: YondMemory = { said: [], proteinAt: '19:00', reviewDay: 0 };
  assert.equal(say(p, { said: [], reviewDay: 0 }), null, 'not asked for');
  assert.equal(say({ ...p, minute: 18 * 60 }, m), null);
  assert.equal(say({ ...p, protein: { eaten: 0, goal: 140 } }, m), null);
  const ask = say(p, m)!;
  assert.match(ask.say, /all in/);
  assert.equal(say(p, remember(remember(m, ask.key, day(20)), ask.key, day(20), 'open')), null);
  const l = say(p, remember(remember(m, ask.key, day(20)), ask.key, day(20), 'all'))!;
  assert.deepEqual([l.say, l.more], ["You've logged 92 of 140 g.", 'Want ideas for the remaining 48 g?']);
});
test('the week on the day you choose, with its own numbers', () => {
  const sessions = [done(day(16), [set(8, 80)]), done(day(19), [set(10, 80)])];
  const l = say({ sessions, minute: 18 * 60 })!;
  assert.deepEqual([l.say, l.more], ['Two workouts logged.', 'Row went up by 2 reps at the same weight.']);
  assert.equal(say({ sessions, minute: 18 * 60 }, { said: [], reviewDay: 0 }), null);
});
test('news once', () => {
  assert.equal(say({ news: '1.0.90' })?.key, 'new:1.0.90');
  assert.equal(say({ news: '1.0.90' }, { said: [], news: '1.0.90' }), null);
});
test('more rest is offered after two short sets on short rest, never for a chain or a superset', () => {
  const p = { exerciseId: 'row', sets: 2, minReps: 8, maxReps: 10, rir: 2, restSeconds: 120, loadKg: null } as Prescription;
  const s = (d: number, last: number, rest: number) => done(day(d), [set(10, 80), set(last, 80, { restSeconds: rest })]);
  assert.match(restLine([s(1, 6, 60), s(4, 7, 75)], p, 'k')!.more!, /60 and 75 s/);
  assert.equal(restLine([s(1, 6, 60), s(4, 9, 75)], p, 'k'), null);
  assert.equal(restLine([s(1, 6, 60), s(4, 7, 130)], p, 'k'), null);
  assert.equal(restLine([s(1, 6, 60), s(4, 7, 75)], { ...p, superset: 'a' }, 'k'), null);
});
test('pain: the stop, a way to end, where to go; no other exercise and no name for it', () => {
  assert.match(PAIN.say, /^Stop/);
  assert.deepEqual(PAIN.answers!.map((a) => a.id), ['end', 'leave', 'close']);
  assert.match(PAIN.more!, /doctor.*emergency/s);
  assert.doesNotMatch(JSON.stringify(PAIN), /swap|instead|strain|tear/i);
  assert.deepEqual(painIn({ skipped: [{ id: 'row', at: '', reason: 'pain' }, { id: 'b', at: '', reason: 'short on time' }] }), ['row']);
});
test('another weight is said with where it comes from, and is always yours to refuse', () => {
  const l = weightLine({ key: 'row', name: 'Row', now: '80 kg', to: '82.5 kg', up: true, warmup: false, from: '80 kg × 10', left: '4', when: 'today', goal: '8–10 reps, 2 left' });
  assert.deepEqual([l.say, l.answers!.map((a) => a.text)], ['82.5 kg for the next set.', ['Load 82.5 kg', 'Keep 80 kg']]);
  assert.match(bigStepLine('row', '12 kg', '10 kg', 9, '')!.say, /big step/);
});
test('one record after the session, a real weight before an estimate', () => {
  const pr = (kind: 'weight' | 'reps' | 'e1rm' | 'first') => ({ exerciseId: 'row', kind }) as never;
  assert.match(recordLine([pr('e1rm'), pr('weight')], () => 'x')!.more!, /heaviest/);
  assert.equal(recordLine([pr('first')], () => 'x'), null);
});
test('the week against the four before it needs all four', () => {
  const at = (n: number) => done(new Date(Date.parse('2030-01-20') - n * 864e5).toISOString().slice(0, 10), [set(8, 80), set(8, 80)]);
  assert.deepEqual(weekChange([at(2), at(4), at(9), at(16), at(23), at(30)], day(20)), { now: 4, before: 2 });
  assert.equal(weekChange([at(2), at(9), at(16), at(23)], day(20)), null);
});
test('ideas for protein come from your own foods, in an amount you can eat', () => {
  const f = (name: string, protein: number, kcal: number) => ({ name, basis: 'g', per100: { protein, kcal } });
  assert.deepEqual(proteinIdeas([f('Rice', 7, 350), f('Chicken', 31, 165), f('Skyr', 11, 63), f('Butter', 1, 717)], 48), ['Chicken, 155 g', 'Skyr, 435 g']);
});

test('he answers from what was logged, and says so when nothing was', () => {
  const goal = { kcal: 2400, protein: 160 };
  assert.equal(eatLine({ eaten: { kcal: 0, protein: 0 }, goal, ideas: [] }).say, 'Nothing logged yet.');
  const l = eatLine({ eaten: { kcal: 1400, protein: 90 }, goal, ideas: ['Skyr, 200 g'] });
  assert.deepEqual([l.say, l.more], ['70 g of protein left.', '1,000 kcal left today.\nSkyr, 200 g']);
  assert.equal(eatLine({ eaten: { kcal: 2600, protein: 170 }, goal, ideas: ['Skyr, 200 g'] }).more, '200 kcal over your goal.');
  assert.equal(liftLine({ name: 'Bench press', title: 'Go to 82.5 kg', basis: 'All sets at the top.' }, false).more, 'Go to 82.5 kg. All sets at the top.');
  assert.equal(liftLine(null, true).say, 'Done for today.');
  assert.equal(myWeek({ date: day(20), sessions: [], names: () => '' }).say, 'No workout logged this week.');
  assert.match(myWeek({ date: day(20), sessions: [done(day(18))], names: () => '' }).say, /1|one/i);
});
test('a meal gets its grams and the day, no grade, and a snack gets nothing', () => {
  assert.equal(mealLine(4, 90, 160), null);
  assert.deepEqual([mealLine(38, 90, 160)!.say, mealLine(38, 90, 160)!.more], ['38 g protein logged.', '90 of 160 g today.']);
  assert.equal(mealLine(38, 170, 160)!.more, '170 g today. Goal reached.');
});
test('a muscle is behind only against four whole weeks of your own', () => {
  const at = (k: number, legs: number) => ({ ...done(`2030-02-${String(28 - k).padStart(2, '0')}`), legs }) as unknown as Session;
  const setsOf = (l: Session[]) => ({ legs: l.reduce((n, s) => n + (s as unknown as { legs: number }).legs, 0), chest: 8 * l.length });
  const past = [at(8, 14), at(15, 14), at(22, 14), at(27, 0), { ...at(1, 14), date: '2030-01-28' }];
  assert.deepEqual(behind([at(1, 9), ...past], '2030-02-28', setsOf), { key: 'legs', now: 9, usual: 14 });
  assert.equal(behind([at(1, 12), ...past], '2030-02-28', setsOf), null);
  assert.equal(behind(past, '2030-02-28', setsOf), null, 'no session in the last seven days');
  assert.equal(behind([at(1, 9), ...past.slice(0, 2)], '2030-02-28', setsOf), null);
});
