// What of a line Yond says with his own voice. Every sentence he can say was recorded whole (scripts/voice), so nothing is put
// together inside a sentence: a line is its sentences one after the other with a breath between them. A sentence he never recorded,
// such as the cue of an imported plan, is on the screen, and he sends you there: no other voice speaks for him.
export type Has = (key: string) => boolean;

/** The breath between two sentences. */
export const BREATH = '_';
export const LOOK = 'check the screen';

/** A sentence as his recordings are named: its words and numbers, nothing else. */
export const keyOf = (sentence: string) => (sentence.toLowerCase().replace(/’/g, "'").match(/\d+(?:\.\d+)?|[a-z']+/g) ?? []).join(' ');

/** The recordings that make the line, in the order they are said. */
export function yondSays(text: string, has: Has): string[] {
  const out: string[] = [];
  for (const sentence of text.match(/(?:[^.!?]|\.(?=\d))+/g) ?? []) {
    const own = keyOf(sentence), key = !own || has(own) ? own : LOOK;
    if (has(key) && !(key === LOOK && out.includes(LOOK))) out.push(...(out.length && has(BREATH) ? [BREATH] : []), key);
  }
  return out;
}
