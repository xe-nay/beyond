// Everything Yond can say, one line each as `key<tab>what is read out`: node scripts/voice/words.mjs > words.tsv. A key is the words as
// yondVoice.ts looks them up; with a stop at its end it is the same said at the end of a sentence.
import { spokenTime } from '../../src/domain/intervals.ts';
import { spokenPace } from '../../src/domain/track.ts';
import { wordsOf } from '../../src/domain/yondVoice.ts';

const ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' '), TENS = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
const read = (n) => (n < 20 ? ONES[n] : TENS[Math.floor(n / 10) - 2] + (n % 10 ? `-${ONES[n % 10]}` : ''));
const aloud = (text) => text.replace(/\b\d+\b/g, (d) => read(Number(d)));
const all = new Map();
const key = (text) => wordsOf(text).filter((w) => /[a-z0-9]/.test(w)).join(' ');
/** `both`: also as it sounds with more to come. */
const add = (text, both = false, said = aloud(text)) => { all.set(`${key(text)}.`, `${said}.`); if (both) all.set(key(text), `${said},`); };
const range = (a, b, step = 1) => Array.from({ length: Math.floor((b - a) / step) + 1 }, (_, i) => a + i * step);

for (const n of range(0, 99)) add(`${n}`, true);
for (const h of range(1, 9)) add(`${h} hundred`, true);
for (const t of [1, 2]) add(`${t} thousand`, true);
for (const d of range(1, 9)) add(`point ${d}`, true);
for (const of of range(2, 12)) { for (const r of range(1, of - 1)) add(`Round ${r} of ${of}`); add(`Last round, ${of} of ${of}`); }
for (const of of range(2, 6)) for (const s of range(1, of - 1)) add(`Segment ${s} of ${of}`);
for (const s of range(5, 90, 5)) { add(spokenTime(s), true); add(`${spokenTime(s)} to go`); }
for (const m of range(1, 60)) { add(`${m} ${m === 1 ? 'minute' : 'minutes'}`, true); if (m <= 30) add(`${m} ${m === 1 ? 'minute' : 'minutes'} to go`); }
for (const m of range(1, 12)) for (const s of [15, 30, 45]) add(spokenTime(m * 60 + s));
for (const r of range(1, 20)) add(`${r} ${r === 1 ? 'round' : 'rounds'} to go`);
for (const m of range(3, 12)) for (const s of range(5, 55, 5)) add(spokenPace(m * 60 + s), true);

for (const w of ['Warm-up', 'Work', 'Recover', 'Cool-down', 'Easy', 'Last segment', 'All rounds done', 'Work done', 'Halfway', "You're on pace", 'Back on pace', 'Pick it up', 'Ease off', 'Workout complete', 'Well done']) add(w);
for (const w of ['Round', 'Last round', 'Segment', 'of', 'to', 'minutes', 'minute', 'seconds', 'to go', 'rounds to go', 'Coming up', "You're at", 'Aim for', 'Pace', 'Target pace', 'per kilometre', 'per mile', 'oh', 'minus', 'per 500',
  ...['Speed', 'Incline', 'Level', 'Cadence', 'Damper', 'Split', 'Stroke rate'].flatMap((x) => [x, `${x} up to`, `${x} down to`]), 'Up to', 'Down to', 'percent', 'kilometres an hour', 'steps a minute', 'strides a minute', 'strokes a minute', 'watts', 'and']) add(w, true, w === 'per 500' ? 'per five hundred' : undefined);

// The ways to run, ride and row that plans ask for, alone or put together.
for (const w of ['Easy walk', 'Easy jog', 'Easy run', 'Brisk walk', 'Light pace', 'Ease down', 'All out', 'Can talk', 'Walk', 'Jog', 'Run', 'Rest', 'Hard', 'Steady', 'Tempo', 'Sprint', 'Hill', 'Hills', 'Steeper', 'Steepest', 'Flat', 'Fast', 'Faster', 'Slow', 'Slower', 'Slowly', 'Strong', 'Relaxed', 'Relax', 'Breathe', 'Push', 'Hold', 'Max effort', 'Moderate', 'Comfortable', 'Controlled', 'Smooth', 'Threshold', 'Race pace', 'Marathon pace', 'Zone', 'Climb', 'Stand', 'Sit', 'Effort', 'Light', 'Heavy', 'Quick', 'Quick feet', 'Tall', 'Stay tall', 'No hands', 'Conversational', 'Stride', 'Strides', 'Row', 'Ride', 'Swim', 'Very', 'High knees', 'Go', 'Keep going', 'Stop', 'Gentle', 'Finish strong', 'Surge', 'Float', 'Recovery']) add(w, true);

for (const [k, said] of all) console.log(`${k}\t${said}`);
