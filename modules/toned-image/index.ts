// Recolours a picture on the phone, once, and keeps the copy in the caches folder: the file as its author made it is never
// changed or passed on. iPhone only: elsewhere there is no `toneImage`.
import { requireOptionalNativeModule } from 'expo-modules-core';

/** Colour matrices of 12 numbers (red, green, blue, offset for each of the three out), applied in turn, each cut to 0–1. */
export type Tone = number[][];
const native = requireOptionalNativeModule<{ tone(url: string, key: string, steps: Tone): Promise<string>; cached(key: string): string | null }>('TonedImage');

/** The recoloured copy already on the phone, as a file address. */
export const tonedCopy = (key: string) => native?.cached(key) ?? null;
/** Fetches and recolours it; the copy's file address. */
export const toneImage = native ? (url: string, key: string, steps: Tone) => native.tone(url, key, steps) : null;
