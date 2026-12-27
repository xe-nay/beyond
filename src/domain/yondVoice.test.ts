import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { PRESETS } from '../cardioPresets.ts';
import { announce, spokenTime, timeline, upNext } from './intervals.ts';
import { yondSays } from './yondVoice.ts';

const index = JSON.parse(readFileSync(new URL('../../assets/voice/yond.json', import.meta.url), 'utf8')) as { at: Record<string, [number, number]>; frameBytes: number };
const has = (k: string) => k in index.at;
const says = (text: string) => yondSays(text, has);
const whole = (text: string) => assert.ok(says(text).every((x) => 'clips' in x), `${text} → ${JSON.stringify(says(text))}`);

test('a line is the fewest pieces, falling at the end of a sentence', () => {
  assert.deepEqual(says('Round 3 of 8. Work, 60 seconds.'), [{ clips: ['round 3 of 8.', '_long', 'work.', '_short', '60 seconds.', '_long'] }]);
});

test('any number can be said', () => {
  const list = (t: string) => says(t).flatMap((x) => ('clips' in x ? x.clips : [`?${x.words}`])).filter((c) => !c.startsWith('_'));
  assert.deepEqual(list('Up to 1250 watts.'), ['up to', '1 thousand', '2 hundred', '50', 'watts.']);
  assert.deepEqual(list('Speed up to 5.5 kilometres an hour.'), ['speed up to', '5', 'point 5', 'kilometres an hour.']);
  assert.deepEqual(list('Split 2 05 to 2 00 per 500.'), ['split', '2', 'oh', '5', 'to', '2', 'flat', 'per 500.']);
  assert.deepEqual(list('Incline down to -3 percent.'), ['incline down to', 'minus', '3', 'percent.']);
  assert.deepEqual(list('Round 17 of 24.'), ['round', '17', 'of', '24.']);
  for (let s = 5; s < 4000; s += 7) whole(`Halfway. ${spokenTime(s)} to go.`);
});

test('a sentence with a word he never recorded goes whole to the phone, the rest stays his', () => {
  const l = says('Work, 60 seconds. Chase the rabbit. Last round, 8 of 8.');
  assert.equal(l.length, 3);
  assert.deepEqual(l[1], { words: 'Chase the rabbit.' });
});

test('every ready-made session is in his own voice', () => {
  for (const p of PRESETS) {
    const phases = timeline(p.plan);
    for (let i = 0; i <= phases.length; i++) { whole(announce(p.plan, phases, i)); const next = upNext(phases, i); if (next) whole(next); }
  }
  whole("Pick it up. You're at 6 43. Aim for 5 30 to 5 45.");
});
