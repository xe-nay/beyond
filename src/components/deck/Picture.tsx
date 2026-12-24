// The bundled pictures of the deck, each loaded once and then only shown. Given its file, the image view would cancel and
// load again each time its size changes (the card measures itself as it opens), and on a phone a picture that arrives
// while its view has no size yet is drawn as nothing: the athlete and his plates were missing from a card now and then.
// The cards share what is loaded, and it stays for a while after its last card, so the next one has it at once.
import { Image, type ImageRef, type ImageStyle } from 'expo-image';
import { useCallback, useSyncExternalStore } from 'react';
import type { StyleProp } from 'react-native';

type Held = { image: ImageRef | null; failed: boolean; users: Set<() => void>; leaving?: ReturnType<typeof setTimeout> };
const held = new Map<number, Held>();
/** How long a picture nobody shows is kept, in milliseconds. */
const KEPT = 30_000;

async function load(src: number, h: Held) {
  for (let i = 0; i < 2 && !h.image; i++) try { h.image = await Image.loadAsync(src); } catch { /* once more, then the view gets the file itself */ }
  h.failed = !h.image;
  if (held.get(src) !== h) h.image?.release();
  h.users.forEach((changed) => changed());
}

/** Lets go of a picture after a while, unless someone holds it again. */
function leave(src: number, h: Held) {
  clearTimeout(h.leaving);
  h.leaving = setTimeout(() => { held.delete(src); h.image?.release(); }, KEPT);
}

/** Loads the picture, or takes the one that is there, until the returned function is called. */
export function hold(src: number, changed: () => void) {
  let h = held.get(src);
  if (!h) { h = { image: null, failed: false, users: new Set() }; held.set(src, h); load(src, h); }
  const mine = h;
  clearTimeout(mine.leaving);
  mine.leaving = undefined;
  mine.users.add(changed);
  return () => {
    mine.users.delete(changed);
    if (!mine.users.size) leave(src, mine);
  };
}
/** What there is to show of a picture: itself, its file if it could not be loaded, or nothing yet. */
export function shown(src: number) {
  const h = held.get(src);
  // A card draws it before it holds it: it must not go in between.
  if (h?.leaving) leave(src, h);
  return h?.failed ? src : h?.image ?? null;
}

/** A bundled picture, stretched over its place. */
export function Picture({ src, tint, style }: { src: number; tint?: string; style: StyleProp<ImageStyle> }) {
  const source = useSyncExternalStore(useCallback((changed: () => void) => hold(src, changed), [src]), () => shown(src), () => null);
  return <Image source={source} tintColor={tint} contentFit="fill" transition={0} style={style} />;
}
