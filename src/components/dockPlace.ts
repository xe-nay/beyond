// Where the live session's strip stands: on the tab bar, as wide as it, one piece with it. The bar, the strip and the screen
// that shrinks into the strip (Tuck) all take their place from here.
import { makeMutable } from 'react-native-reanimated';

export const DOCK_H = 56;
export const BAR_H = 60;
export const BAR_SIDE = 32;
/** Yond's head on the strip: its box and how far in it lies. */
export const FACE = 40, FACE_IN = 8;

export const barBottom = (inset: number) => Math.max(inset - 6, 10);
export const dockPlace = (width: number, height: number, inset: number) => ({ x: BAR_SIDE, y: height - barBottom(inset) - BAR_H - DOCK_H, w: width - BAR_SIDE * 2, h: DOCK_H });

/** The moment he catches the workout, 1 down to 0: his eyes flare and the strip gives. */
export const caught = makeMutable(0);
