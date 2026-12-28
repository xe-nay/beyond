// Every sentence Yond can say, one line each as `key<tab>what is read out`: node scripts/voice/words.mjs > words.tsv. The sentences come
// from the functions that write his lines, and a key is the sentence as yondVoice.ts looks it up. What is not here he does not say.
import { announce, halfway, spokenAim, spokenTime } from '../../src/domain/intervals.ts';
import { SETTINGS } from '../../src/domain/machines.ts';
import { spokenPace } from '../../src/domain/track.ts';
import { keyOf, LOOK } from '../../src/domain/yondVoice.ts';

const ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' '), TENS = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
const small = (n) => (n < 20 ? ONES[n] : TENS[Math.floor(n / 10) - 2] + (n % 10 ? `-${ONES[n % 10]}` : ''));
const read = (n) => (n >= 1000 ? 'one thousand' : n >= 100 ? `${ONES[Math.floor(n / 100)]} hundred${n % 100 ? ` ${small(n % 100)}` : ''}` : small(n));
/** Numbers as they are said: 12.5 is "twelve point five", 05 is "oh five". */
const aloud = (text) => text.replace(/\d+(?:\.\d+)?/g, (d) => (/^0\d/.test(d) ? `oh ${ONES[+d]}` : d.split('.').map((x, i) => (i ? `point ${ONES[+x]}` : read(+x))).join(' ')));
const all = new Map();
const capital = (t) => t[0].toUpperCase() + t.slice(1);
/** Adds each sentence of a line. */
const add = (line) => line.split(/\.(?!\d)\s*/).filter(Boolean).forEach((s) => all.has(keyOf(s)) || all.set(keyOf(s), `${capital(aloud(s))}.`));
const range = (a, b, step = 1) => Array.from({ length: Math.floor((b - a) / step + 1e-6) + 1 }, (_, i) => Math.round((a + i * step) * 10) / 10);

for (const s of [...range(1, 90), ...range(2, 60).map((m) => m * 60), ...range(1, 20).flatMap((m) => [15, 30, 45].map((r) => m * 60 + r)), 3600, 7200, 10800, 3660]) add(spokenTime(s));
for (const of of range(2, 12)) for (const r of range(1, of - 1)) add(`Round ${r} of ${of}`);
for (const r of range(1, 49)) { add(`Round ${r}`); add(`${r} ${r === 1 ? 'round' : 'rounds'} to go`); }
for (const of of range(2, 6)) for (const s of range(1, of - 1)) add(`Segment ${s} of ${of}`);
for (const s of range(1, 39)) add(`Segment ${s}`);
for (const m of range(2, 30)) add(halfway('work', m * 60));
add(halfway('work', 150)); add(halfway('recovery', 150));
for (const p of [...range(180, 595, 5), ...range(600, 1190, 10)]) { add(`You're at ${spokenPace(p)}`); add(spokenAim({ fast: p, slow: p })); }
add(announce({ rounds: 1 }, [], 0));
for (const line of ['Last round', 'Last segment', 'All rounds done', 'Work done', 'Warm-up', 'Work', 'Recover', 'Cool-down', 'Easy', 'Coming up', LOOK, 'Pick it up', 'Ease off', "You're on pace", 'Back on pace']) add(line);

const said = { speedKmh: [...range(1, 16, 0.1), ...range(16.5, 30, 0.5)], inclinePct: [...range(-6, 15, 0.5), ...range(16, 40)], level: range(1, 40), damper: range(1, 10), strokeRate: range(16, 40), cadenceRpm: range(50, 120), powerW: [...range(20, 400, 5), ...range(450, 1000, 50)], stepsPerMin: range(20, 140), strideRate: range(40, 200, 5) };
for (const [k, values] of Object.entries(said)) for (const v of values) add(SETTINGS[k].spoken(String(v)));
for (const s of range(80, 180)) add(SETTINGS.split500.spoken(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`));

// The ways to run, ride and row that plans ask for.
for (const w of ['Easy walk', 'Easy jog', 'Easy run', 'Easy pace', 'Easy spin', 'Easy ride', 'Easy row', 'Easy effort', 'Brisk walk', 'Fast walk', 'Power walk', 'Slow walk', 'Slow jog', 'Light jog', 'Light pace', 'Light paddle', 'Light effort', 'Ease down', 'All out', 'Can talk', 'Walk', 'Jog', 'Run', 'Rest', 'Hard', 'Hard run', 'Hard effort', 'Hard row', 'Very hard', 'Very easy', 'Steady', 'Steady pace', 'Steady run', 'Steady row', 'Steady state', 'Tempo', 'Tempo run', 'Sprint', 'Hill', 'Hills', 'Hill sprint', 'Hill walk', 'Incline walk', 'Steeper', 'Steepest', 'Flat', 'Fast', 'Faster', 'Slow', 'Slower', 'Strong', 'Relaxed', 'Relax', 'Breathe', 'Push', 'Hold', 'Hold it', 'Hold the pace', 'Max', 'Max effort', 'Moderate', 'Moderate effort', 'Moderate pace', 'Comfortable', 'Comfortably hard', 'Controlled', 'Smooth', 'Threshold', 'Race pace', 'Marathon pace', 'Climb', 'Stand', 'Sit', 'Light', 'Heavy', 'Quick', 'Quick feet', 'Stay tall', 'No hands', 'Conversational', 'Conversational pace', 'Strides', 'Row', 'Ride', 'Swim', 'High knees', 'Go', 'Keep going', 'Stop', 'Gentle', 'Finish strong', 'Surge', 'Float', 'Recovery', 'Near max', 'Zone 1', 'Zone 2', 'Zone 3', 'Zone 4', 'Zone 5']) add(w);

for (const [k, words] of all) console.log(`${k}\t${words}`);
