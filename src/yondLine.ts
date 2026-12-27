// Yond's recorded voice, put together on the phone. All his pieces are in one sound file whose frames stand on their own, with
// silence between the pieces, so a line is their frames one after the other: a file of its own, without a gap or a seam.
import { Asset } from 'expo-asset';

import index from '../assets/voice/yond.json';
import { cacheBytes, readBytes } from './storage';

/** Where each piece is, in frames: from, how many. */
const AT = index.at as unknown as Record<string, [number, number]>;
export const recorded = (key: string) => key in AT;
export const secondsOf = (clips: string[]) => clips.reduce((n, c) => n + AT[c][1], 0) * index.frameSeconds;

let voice: Promise<Uint8Array> | null = null;
const load = () => (voice ??= Asset.fromModule(require('../assets/voice/yond.mp3')).downloadAsync().then((a) => readBytes(a.localUri ?? a.uri)).catch((e) => { voice = null; throw e; }));

let n = 0;
/** The line as a sound file. A few are kept in turn: the one being said is never written over. */
export async function yondLine(clips: string[]) {
  const all = await load(), size = index.frameBytes;
  const parts = clips.map((c) => all.subarray(AT[c][0] * size, (AT[c][0] + AT[c][1]) * size));
  const line = new Uint8Array(parts.reduce((x, p) => x + p.length, 0));
  let at = 0;
  for (const p of parts) { line.set(p, at); at += p.length; }
  return cacheBytes(`yond-${n++ % 4}.mp3`, line);
}
