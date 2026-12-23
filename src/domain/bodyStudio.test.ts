// Body Studio (final specification P1): the capture state machine and the photo rules every screen shares.
// Acceptance BODY-04, BODY-05, BODY-08, BODY-09, BODY-10, MEAS-07 (the logic; the camera itself is tested on the iPhone).
// Dates are checked in a zone with a daylight-saving change (Europe moves clocks on 2030-03-31).
process.env.TZ = 'Europe/Paris';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assess, keptStandardized, needsReview, startCapture, step, type Capture, type Event, type FrameSignals, type Shot, secondsLeft, currentPose } from './capture.ts';
import { baselineOf, checkpoints, compareMatch, defaultQueue, filterCheckpoints, NO_FILTER, nextCheck, nextCheckDay, placement, sizedByHand, skipCheck, standardized, type ShownView } from './bodyStudio.ts';
import type { BodyEntry, PhotoSession, PhotoView } from './types.ts';

const good: FrameSignals = {
  people: 1, confidence: 0.9, rollDegrees: 0.5, pitchDegrees: 2, brightness: 0.5, sharpness: 1,
  points: { nose: { x: 0.5, y: 0.14, c: 0.9 }, leftAnkle: { x: 0.45, y: 0.92, c: 0.9 }, rightAnkle: { x: 0.55, y: 0.92, c: 0.9 }, leftShoulder: { x: 0.4, y: 0.3, c: 0.9 }, rightShoulder: { x: 0.6, y: 0.3, c: 0.9 }, leftHip: { x: 0.45, y: 0.55, c: 0.9 }, rightHip: { x: 0.55, y: 0.55, c: 0.9 } },
};
const run = (c: Capture, events: Event[]) => events.reduce((acc, e) => {
  const r = step(acc.state, e);
  return { state: r.state, cues: [...acc.cues, ...r.cues] };
}, { state: c, cues: [] as ReturnType<typeof step>['cues'] });

test('checks look at the photo, not the body: feet cut off, two people, a tilted phone, the dark', () => {
  assert.deepEqual(assess(good), { ready: true, issues: [] });
  assert.deepEqual(assess({ ...good, points: { ...good.points, leftAnkle: { x: 0.45, y: 0.99, c: 0.9 }, rightAnkle: undefined } }).issues, ['stepBack']);
  assert.ok(assess({ ...good, people: 2 }).issues.includes('people'));
  assert.ok(assess({ ...good, rollDegrees: 6 }).issues.includes('level'));
  assert.ok(assess({ ...good, brightness: 0.05 }).issues.includes('dark'));
  assert.deepEqual(assess({ ...good, people: 0, points: {} }).issues, ['noBody']);
  assert.deepEqual(assess(null).issues, ['noBody']);
});

test('BODY-04: the five-pose queue, right side by default, one photo per pose, retake and skip', () => {
  assert.deepEqual(defaultQueue('right'), ['front-relaxed', 'side-relaxed-right', 'back-relaxed', 'front-double-biceps', 'back-double-biceps']);
  assert.equal(defaultQueue('left')[1], 'side-relaxed-left');
  let { state, cues } = run(startCapture(defaultQueue('right'), { countdownSeconds: 10 }), [
    { type: 'permission', status: 'granted' },
    { type: 'shutter', at: 0 },
    { type: 'tick', at: 7_100 },
    { type: 'tick', at: 10_000 },
  ]);
  assert.equal(state.phase.kind, 'capturing');
  assert.ok(cues.some((c) => c.kind === 'beep'), 'audible countdown in the last seconds');
  assert.ok(cues.some((c) => c.kind === 'shutter'));
  ({ state } = run(state, [{ type: 'captured', uri: 'a.jpg', at: 10_100, mirrored: false }, { type: 'captured', uri: 'dup.jpg', at: 10_150, mirrored: false }]));
  assert.deepEqual(state.shots.map((s) => [s.pose, s.uri]), [['front-relaxed', 'a.jpg']], 'a second capture for the same moment is ignored');
  assert.equal(state.queue[state.index], 'side-relaxed-right');
  // Skip the side, take the rest, then retake the front from the final review.
  ({ state } = run(state, [{ type: 'skip' }]));
  assert.equal(state.queue[state.index], 'back-relaxed');
  for (const uri of ['b.jpg', 'c.jpg', 'd.jpg']) ({ state } = run(state, [{ type: 'shutter', at: 0 }, { type: 'shutter', at: 1 }, { type: 'captured', uri, at: 2, mirrored: false }]));
  assert.equal(state.phase.kind, 'final');
  assert.deepEqual(state.shots.map((s) => s.pose), ['front-relaxed', 'back-relaxed', 'front-double-biceps', 'back-double-biceps']);
  ({ state, cues } = run(state, [{ type: 'retake', pose: 'front-relaxed' }]));
  assert.equal(state.phase.kind, 'preview');
  assert.equal(state.shots.length, 3);
  ({ state } = run(state, [{ type: 'shutter', at: 0 }, { type: 'shutter', at: 1 }, { type: 'captured', uri: 'a2.jpg', at: 2, mirrored: false }]));
  assert.equal(state.phase.kind, 'final', 'after the retake, straight back to the review (the skipped side is not asked again)');
  assert.equal(state.shots.find((s) => s.pose === 'front-relaxed')!.uri, 'a2.jpg');
  ({ state } = run(state, [{ type: 'commit' }, { type: 'committed' }]));
  assert.equal(state.phase.kind, 'done');
});

test('BODY-05: hands-free starts only after the checks hold; lost tracking stops it with a reason; manual still works', () => {
  const frames = (from: number, to: number, f: FrameSignals): Event[] => Array.from({ length: (to - from) / 250 + 1 }, (_, i) => ({ type: 'frame', at: from + i * 250, signals: f }));
  let { state } = run(startCapture(defaultQueue('right'), { auto: true, holdMs: 1500 }), [{ type: 'permission', status: 'granted' }, ...frames(0, 1000, good)]);
  assert.equal(state.phase.kind, 'preview', 'not yet steady long enough');
  ({ state } = run(state, frames(1250, 1500, good)));
  assert.equal(state.phase.kind, 'countdown');
  let cues;
  ({ state, cues } = run(state, [{ type: 'frame', at: 2000, signals: { ...good, people: 0, points: {}, confidence: null } }]));
  assert.equal(state.phase.kind, 'preview');
  assert.ok(cues.some((c) => c.kind === 'say' && /Paused\. Step into the frame/.test(c.text)), 'spoken reason');
  // A broken run restarts the hold: one good frame is not enough.
  ({ state } = run(state, [{ type: 'frame', at: 2250, signals: good }]));
  assert.equal(state.phase.kind, 'preview');
  // The manual shutter works with no body found, and its countdown is not cancelled by the checks.
  ({ state } = run(state, [{ type: 'frame', at: 2500, signals: { ...good, people: 0, points: {} } }, { type: 'shutter', at: 2600 }, { type: 'frame', at: 2700, signals: { ...good, people: 0, points: {} } }]));
  assert.deepEqual(state.phase, { kind: 'countdown', endsAt: 12_600, auto: false, beeped: null });
  ({ state } = run(state, [{ type: 'cancel' }]));
  assert.equal(state.phase.kind, 'preview', 'the person can always stop the countdown');
  // Interrupted (app in the background, camera taken): back to preview, nothing captured.
  ({ state } = run(state, [{ type: 'shutter', at: 0 }, { type: 'interrupted', reason: 'background' }, { type: 'captured', uri: 'late.jpg', at: 1, mirrored: false }]));
  assert.equal(state.shots.length, 0, 'a capture arriving after an interruption is ignored');
});

test('permission denied or no camera: the machine waits in a permission state (the screen offers Settings and import)', () => {
  const { state } = run(startCapture(defaultQueue('right')), [{ type: 'permission', status: 'denied' }, { type: 'shutter', at: 0 }]);
  assert.deepEqual(state.phase, { kind: 'permission', status: 'denied' });
});

// ---------- photo rules ----------

const entry = (id: string, date: string, extra: Partial<BodyEntry> = {}): BodyEntry => ({ id, date, weightKg: null, waistCm: null, chestCm: null, armCm: null, thighCm: null, ...extra });
const view = (id: string, pose: PhotoView['pose'], standardizedView = true, framed: boolean | null = true): PhotoView => ({ id, pose, assetId: `a-${id}`, capturedAt: null, standardized: standardizedView, mirrored: false, quality: framed === null ? null : { framed, rollDegrees: 0, landmarkConfidence: 0.9, missingLandmarks: 0, people: 1, brightness: 0.5, sharpness: 1 } });
const setup = { camera: 'rear' as const, zoom: 1, orientation: 'portrait' as const, heightCm: null, distanceCm: null, lighting: null, clothing: null, beforeTraining: true };
const session = (id: string, entryId: string, views: PhotoView[], extra: Partial<PhotoSession> = {}): PhotoSession => ({ id, entryId, protocol: 'relaxed-v1', source: 'camera', capturedAt: null, setup, views, ...extra });
const shown = (s: PhotoSession, v = s.views[0]): ShownView => ({ session: s, view: v, asset: { id: v.assetId, path: 'x', sha256: null, width: null, height: null, createdAt: null }, entry: undefined, date: '2030-01-01' });

test('BODY-09: a different lens or an unknown scale means a visual comparison only, never sizes from pixels', () => {
  const a = session('s1', 'e1', [view('v1', 'front-relaxed')]);
  const b = session('s2', 'e2', [view('v2', 'front-relaxed')]);
  const m = compareMatch(shown(a), shown(b));
  assert.equal(m.comparable, true);
  assert.equal(m.items.find((i) => i.key === 'scale')!.status, 'unknown', 'scale is unknown without an entered, matching setup');
  const zoomed = session('s3', 'e3', [view('v3', 'front-relaxed')], { setup: { ...setup, zoom: 2 } });
  const z = compareMatch(shown(a), shown(zoomed));
  assert.equal(z.items.find((i) => i.key === 'zoom')!.status, 'different');
  assert.equal(z.comparable, false);
  const legacy = session('s4', 'e4', [view('v4', 'unknown', false, null)], { source: 'legacy', protocol: 'unknown', setup: null });
  const l = compareMatch(shown(a), shown(legacy));
  assert.equal(l.comparable, false);
  assert.equal(l.items.find((i) => i.key === 'pose')!.status, 'unknown');
  const side = session('s5', 'e5', [view('v5', 'side-relaxed-left')]);
  assert.equal(compareMatch(shown(session('s6', 'e6', [view('v6', 'side-relaxed-right')])), shown(side)).items[0].status, 'different', 'left and right sides never match');
});

test('BODY-08: placements stay rigid (one scale, at most 15 degrees); sizes set apart by hand are said when the scale is not known', () => {
  assert.deepEqual(placement({ x: 10, y: -4, rotation: 40, scale: 1.3 }), { x: 10, y: -4, rotation: 15, scale: 1.3 });
  assert.equal(placement({ x: 0, y: 0, rotation: 0, scale: 9 }).scale, 4);
  const one = { x: 0, y: 0, rotation: 0, scale: 1.2 };
  assert.equal(sizedByHand(one, { ...one, x: 30 }, false), false, 'both zoomed alike: still like for like');
  assert.equal(sizedByHand(one, { ...one, scale: 1.5 }, false), true);
  assert.equal(sizedByHand(one, { ...one, scale: 1.5 }, true), false, 'a known common scale');
  assert.equal(placement({ ...one, tilt: 40 }).tilt, 25);
  assert.equal(sizedByHand(one, { ...one, tilt: 6 }, true), true, 'leaned differently');
  assert.equal(sizedByHand({ ...one, tilt: 6 }, { ...one, tilt: 6 }, true), false, 'leaned alike');
});

test('BODY-10: the baseline is the first standardized session; a deleted chosen baseline is reported, not swapped silently', () => {
  const body = [entry('e1', '2030-01-01'), entry('e2', '2030-01-15'), entry('e3', '2030-01-29')];
  const imported = session('imp', 'e1', [view('i1', 'unknown', false)], { source: 'import' });
  const first = session('s2', 'e2', [view('v2', 'front-relaxed')]);
  const later = session('s3', 'e3', [view('v3', 'front-relaxed')]);
  assert.equal(standardized(imported), false);
  assert.equal(baselineOf(null, [later, imported, first], body).session!.id, 's2');
  assert.deepEqual(baselineOf('s3', [later, first], body), { session: later, chosen: true, lost: false });
  const gone = baselineOf('s3', [first], body);
  assert.equal(gone.lost, true);
  assert.equal(gone.session!.id, 's2');
});

test('timeline: a check needs neither weight nor photos; filters are independent and reset', () => {
  const body = [entry('w', '2030-01-01', { weightKg: 80 }), entry('p', '2030-01-08'), entry('m', '2030-01-15', { sites: [{ site: 'forearm', side: 'left', values: [28.8, 29] }] })];
  const sessions = [session('s', 'p', [view('v', 'front-relaxed')]), session('old', 'w', [view('o', 'unknown', false, null)], { source: 'legacy', setup: null })];
  const all = checkpoints(body, sessions);
  assert.deepEqual(all.map((c) => c.entry.id), ['m', 'p', 'w']);
  assert.equal(all.find((c) => c.entry.id === 'w')!.legacyOnly, true);
  assert.equal(all.find((c) => c.entry.id === 'm')!.readings, 2);
  assert.deepEqual(filterCheckpoints(all, { ...NO_FILTER, kind: 'photos' }).map((c) => c.entry.id), ['p', 'w']);
  assert.deepEqual(filterCheckpoints(all, { ...NO_FILTER, kind: 'photos', comparableOnly: true }).map((c) => c.entry.id), ['p']);
  assert.deepEqual(filterCheckpoints(all, { ...NO_FILTER, kind: 'measures' }).map((c) => c.entry.id), ['m']);
  assert.deepEqual(filterCheckpoints(all, { ...NO_FILTER, from: '2030-01-05', to: '2030-01-10' }).map((c) => c.entry.id), ['p']);
  assert.equal(filterCheckpoints(all, NO_FILTER).length, 3);
});

test('MEAS-07: every two weeks on Sunday from the anchor, across a daylight-saving change; a snooze moves only the next one', () => {
  // 2030-03-03 is a Sunday; Europe moves clocks on 2030-03-31.
  assert.equal(nextCheckDay('2030-03-01', 0, 2, '2030-03-01'), '2030-03-03');
  assert.equal(nextCheckDay('2030-03-01', 0, 2, '2030-03-04'), '2030-03-17');
  assert.equal(nextCheckDay('2030-03-01', 0, 2, '2030-03-18'), '2030-03-31');
  assert.equal(nextCheckDay('2030-03-01', 0, 2, '2030-04-01'), '2030-04-14');
  assert.equal(nextCheckDay('2030-03-01', 0, 2, '2030-03-17', '2030-03-18'), '2030-03-18');
  assert.equal(nextCheckDay('2030-03-01', 0, 2, '2030-03-18', '2030-03-18'), '2030-03-18', 'still there on the day it was moved to');
  assert.equal(nextCheckDay('2030-03-01', 0, 2, '2030-03-19', '2030-03-18'), '2030-03-31', 'a past snooze no longer applies');
  const r = { on: true, weekday: 0, weeks: 2, anchor: '2030-03-01', snoozedUntil: null };
  assert.equal(skipCheck(r, '2030-03-17'), '2030-03-31', 'skip moves to the regular one after');
  assert.equal(nextCheck({ ...r, snoozedUntil: '2030-03-31' }, [], '2030-03-17'), '2030-03-31');
  // A day that already has a check is done: the next due day follows.
  assert.equal(nextCheck(r, [entry('x', '2030-03-17')], '2030-03-17'), '2030-03-31');
  assert.equal(nextCheck({ ...r, on: false }, [], '2030-03-17'), null);
});

test('review findings: a stopped hands-free countdown waits for the shutter; one beep per second; flagged photos need a decision', () => {
  let { state } = run(startCapture(defaultQueue('right'), { auto: true, holdMs: 0, countdownSeconds: 5 }), [{ type: 'permission', status: 'granted' }, { type: 'frame', at: 0, signals: good }]);
  assert.equal(state.phase.kind, 'countdown');
  let cues;
  ({ state, cues } = run(state, [{ type: 'tick', at: 2100 }, { type: 'tick', at: 2350 }, { type: 'tick', at: 2600 }, { type: 'tick', at: 3100 }]));
  assert.equal(cues.filter((c) => c.kind === 'beep').length, 2, 'seconds 3 and 2, once each');
  ({ state } = run(state, [{ type: 'cancel' }, { type: 'frame', at: 4000, signals: good }, { type: 'frame', at: 9000, signals: good }]));
  assert.equal(state.phase.kind, 'preview', 'held: no automatic restart after the person stopped it');
  ({ state } = run(state, [{ type: 'shutter', at: 9000 }]));
  assert.equal(state.phase.kind, 'countdown');
  const shot = (q: Partial<Shot['quality']>, accepted: boolean | null): Shot => ({ pose: 'front-relaxed', uri: 'x', capturedAt: '', mirrored: false, accepted, quality: { framed: true, rollDegrees: 0, landmarkConfidence: 0.9, missingLandmarks: 0, people: 1, brightness: 0.5, sharpness: 1, ...q } });
  assert.equal(needsReview(shot({}, null).quality), null);
  assert.equal(needsReview(shot({ framed: false }, null).quality), 'Not fully inside the guide');
  assert.equal(keptStandardized(shot({}, null)), true);
  assert.equal(keptStandardized(shot({ framed: false }, null)), false, 'flagged and not decided: not standardized');
  assert.equal(keptStandardized(shot({ framed: false }, true)), true, 'kept explicitly');
  assert.equal(keptStandardized(shot({}, false)), false);
});

test('with the voice on, a countdown counts only once its announcement is said in full', () => {
  let { state, cues } = run(startCapture(defaultQueue('right'), { countdownSeconds: 3, waitForVoice: true }), [{ type: 'permission', status: 'granted' }, { type: 'shutter', at: 1000 }]);
  assert.equal(state.phase.kind, 'countdown');
  // Ticks while the voice still speaks: no beep, no photo.
  ({ state, cues } = run(state, [{ type: 'tick', at: 3500 }, { type: 'tick', at: 4500 }]));
  assert.equal(state.phase.kind, 'countdown');
  assert.deepEqual(cues, []);
  // An older line finishing does not start it; its own announcement does.
  ({ state } = run(state, [{ type: 'spoken', at: 4600, saidAt: 900 }]));
  assert.equal(state.phase.kind === 'countdown' && state.phase.voiced, undefined);
  ({ state } = run(state, [{ type: 'spoken', at: 5000, saidAt: 1000 }]));
  assert.ok(state.phase.kind === 'countdown' && state.phase.endsAt === 8000);
  ({ state, cues } = run(state, [{ type: 'tick', at: 5100 }]));
  assert.ok(cues.some((x) => x.kind === 'beep'), 'the beeps start after the voice');
  ({ state, cues } = run(state, [{ type: 'tick', at: 8000 }]));
  assert.ok(cues.some((x) => x.kind === 'shutter'));
});

test('BODY-13: the plain timer goes from pose to pose by itself, whatever the voice or the checks say; stopping it holds', () => {
  let c = startCapture(['front-relaxed', 'back-relaxed', 'side-relaxed-right'], { countdownSeconds: 5, waitForVoice: true, auto: true, timed: true });
  const go = (e: Parameters<typeof step>[1]) => { const r = step(c, e); c = r.state; return r.cues; };
  const phase = (): string => c.phase.kind;
  go({ type: 'permission', status: 'granted' });
  assert.equal(phase(), 'preview', 'nothing starts before the first press');
  go({ type: 'shutter', at: 1000 });
  assert.equal(secondsLeft(c, 1000), 5);
  assert.equal(secondsLeft(c, 3000), 3, 'counts at once, no line awaited');
  assert.ok(go({ type: 'tick', at: 6000 }).some((x) => x.kind === 'shutter'));
  go({ type: 'captured', uri: 'a', at: 6300, mirrored: false });
  assert.equal(phase(), 'countdown', 'the next pose counts by itself');
  assert.equal(currentPose(c), 'back-relaxed');
  assert.equal(secondsLeft(c, 6300), 5);
  // The checks never stop it; the person does, and then it waits for the shutter.
  go({ type: 'frame', at: 6400, signals: { people: 0, confidence: null, points: {}, rollDegrees: 9, pitchDegrees: null, brightness: null, sharpness: null } as never });
  assert.equal(phase(), 'countdown');
  go({ type: 'cancel' });
  assert.equal(phase(), 'preview');
  go({ type: 'shutter', at: 9000 });
  go({ type: 'tick', at: 14000 });
  go({ type: 'captured', uri: 'b', at: 14200, mirrored: false });
  assert.equal(phase(), 'countdown', 'and on from there');
  go({ type: 'settings', patch: { timed: false } });
  go({ type: 'tick', at: 19200 });
  assert.equal(phase(), 'countdown', 'without the timer the announcement is waited for again');
});
