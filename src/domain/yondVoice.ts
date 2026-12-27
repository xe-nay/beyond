// What of a line Yond says with his own voice. His voice is a set of recorded pieces (scripts/voice), from whole phrases ("round 3
// of 8") down to single numbers, so a line is the fewest pieces that make it. A sentence with a word he never recorded, such as
// the cue of an imported plan, is given to the phone's voice whole.
export type Has = (key: string) => boolean;
export type Said = { clips: string[] } | { words: string };

/** Rests between the words, by what is written there. */
const PAUSE: Record<string, string> = { ',': '_short', ':': '_short', '.': '_long' };
/** The longest recorded phrase, in words. */
const LONGEST = 14;
const isNumber = (w: string) => /^\d+(\.\d+)?$/.test(w);
export const wordsOf = (text: string) => text.toLowerCase().replace(/(^|\s)[-–−](?=\d)/g, '$1minus ').replace(/’/g, "'").match(/\d+(?:\.\d+)?|[a-z']+|[.,:;!?]/g) ?? [];

/** A number as it is said: 1250 is "1 thousand", "2 hundred", "50"; 5.5 is "5", "point 5". */
function digits(w: string): string[] {
  // The seconds of a pace or a split: "2 05", "2 00".
  if (/^0\d$/.test(w)) return w === '00' ? ['flat'] : ['oh', w[1]];
  const [whole, part] = w.split('.'), n = Number(whole), t = Math.floor(n / 1000), h = Math.floor((n % 1000) / 100), r = n % 100;
  return [...(t ? [`${t} thousand`] : []), ...(h ? [`${h} hundred`] : []), ...(r || n === 0 ? [`${r}`] : []), ...(part ? [`point ${Number(part[0])}`] : [])];
}

function clipsOf(words: string[], has: Has): string[] | null {
  const out: string[] = [];
  for (let i = 0; i < words.length;) {
    if (PAUSE[words[i]]) { out.push(PAUSE[words[i]]); i++; continue; }
    // The last word before a stop goes down, when it was recorded that way.
    const add = (key: string, stop: boolean) => { const k = stop && has(`${key}.`) ? `${key}.` : key; if (!has(k)) return false; out.push(k); return true; };
    const ends = (j: number) => j >= words.length || !!PAUSE[words[j]];
    let k = Math.min(LONGEST, words.length - i);
    // A phrase may have been recorded with a comma in it.
    for (; k > 0; k--) if (!PAUSE[words[i + k - 1]] && add(words.slice(i, i + k).filter((w) => !PAUSE[w]).join(' '), ends(i + k))) break;
    if (k > 0) { i += k; continue; }
    if (!isNumber(words[i])) return null;
    const parts = digits(words[i]);
    if (!parts.every((p, n) => add(p, n === parts.length - 1 && ends(i + 1)))) return null;
    i++;
  }
  return out;
}

/** The line in the order it is said. */
export function yondSays(text: string, has: Has): Said[] {
  const out: Said[] = [];
  for (const sentence of text.match(/(?:[^.!?]|\.(?=\d))+[.!?]*/g) ?? []) {
    if (!sentence.trim()) continue;
    const clips = clipsOf(wordsOf(sentence.replace(/[!?;]/g, '.')), has), last = out[out.length - 1];
    if (!clips) out.push({ words: sentence.trim() });
    else if (last && 'clips' in last) last.clips.push(...clips);
    else out.push({ clips });
  }
  return out;
}
