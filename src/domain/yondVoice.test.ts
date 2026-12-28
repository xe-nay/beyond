import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { PRESETS } from '../cardioPresets.ts';
import { announce, halfway, spokenAim, spokenTime, timeline, upNext } from './intervals.ts';
import { spokenPace } from './track.ts';
import { keyOf, yondSays } from './yondVoice.ts';

const index = JSON.parse(readFileSync(new URL('../../assets/voice/yond.json', import.meta.url), 'utf8')) as { at: Record<string, [number, number]>; frameBytes: number };
const has = (k: string) => k in index.at;
const says = (text: string) => yondSays(text, has).filter((x) => x !== '_');
const whole = (text: string) => assert.deepEqual(says(text).filter((x) => x === 'check the screen'), [], `${text} → ${JSON.stringify(says(text))}`);

test('a line is its sentences, each one recording, with a breath between them', () => {
  assert.deepEqual(yondSays('Round 3 of 8. Work. 60 seconds.', has), ['round 3 of 8', '_', 'work', '_', '60 seconds']);
  assert.deepEqual(says('Speed 5.5. Incline 12 percent.'), ['speed 5.5', 'incline 12 percent']);
  assert.equal(keyOf("You’re at 7 05"), "you're at 7 05");
});

test('what he never recorded is on the screen: he says so once, and no other voice speaks', () => {
  assert.deepEqual(says('Work. 60 seconds. Chase the rabbit. Then the fox. Last round.'), ['work', '60 seconds', 'check the screen', 'last round']);
});

test('any time, half and pace is a recording', () => {
  for (let s = 1; s <= 3 * 3600; s++) whole(spokenTime(s));
  for (let s = 100; s < 3700; s++) for (const k of ['work', 'recovery'] as const) whole(halfway(k, s));
  for (let p = 180; p < 1190; p++) whole(`Pick it up. You're at ${spokenPace(p)}. ${spokenAim({ fast: p - 5, slow: p + 5 })}.`);
});

test('every ready-made session is in his own voice', () => {
  for (const p of PRESETS) {
    const phases = timeline(p.plan);
    for (let i = 0; i <= phases.length; i++) { whole(announce(p.plan, phases, i)); const next = upNext(phases, i); if (next) whole(next); }
  }
});
