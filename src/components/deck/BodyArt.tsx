// No weight to draw: the body is the load. The athlete, a chrome android with a red light for eyes, close enough for the
// card to cut him: at the top of a pull-up, in a push-up, a plank or a dip, and for everything else standing in his pose
// with a light behind him. Push-ups and dips move.
// Added weight is carried the way it is in a gym: on a leather belt's chain, or flat on the back for a push-up or a
// plank. A hold is held still; with reduced motion so is everything.
import { Image } from 'expo-image';
import { memo, useEffect } from 'react';
import { PixelRatio, StyleSheet, View } from 'react-native';
import Animated, { cancelAnimation, Easing, FadeInDown, FadeInUp, useAnimatedStyle, useDerivedValue, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withTiming, type SharedValue } from 'react-native-reanimated';
import Svg, { Defs, Ellipse, RadialGradient, Stop } from 'react-native-svg';

import { movementOf } from '../../domain/movement';
import { addedPlates, type Plate } from '../../domain/plates';
import type { Exercise, Unit } from '../../domain/types';
import { Piece } from './LoadArt';
import { AURA, MOVES, PIECES, PLATE_PICS, type Shot } from './pictures';

/** How far under the belt its plates reach, in metres. */
const HANGS = 0.68;

/**
 * What pictures hang on. Never without a size: iOS uses its views again, and one whose new frame is all zeros keeps the
 * place it had before (React Native 0.86, RCTViewComponentView: prepareForRecycle empties the layout it compares with).
 * That is how plates came to float beside him, or off the card.
 */
const PEG = { position: 'absolute', left: 0, top: 0, width: 1, height: 1 } as const;

/** The frames of a movement side by side behind a window as wide as one of them. */
function Strip({ src, n, frame, w, h }: { src: number; n: number; frame: SharedValue<number>; w: number; h: number }) {
  const at = useAnimatedStyle(() => ({ transform: [{ translateX: -frame.get() * w }] }));
  return (
    <View style={{ position: 'absolute', width: w, height: h, overflow: 'hidden' }}>
      <Animated.View style={[{ width: w * n, height: h }, at]}><Image source={src} contentFit="fill" transition={0} allowDownscaling={false} style={{ width: w * n, height: h }} /></Animated.View>
    </View>
  );
}

/** Plates on the belt's chain, the heaviest behind, moving with the hips. */
function Hanging({ plates, unit, at, frame, w, h, s, reduced }: { plates: Plate[]; unit: Unit; at: [number, number][]; frame: SharedValue<number>; w: number; h: number; s: number; reduced: boolean }) {
  const go = useAnimatedStyle(() => { const [x, y] = at[frame.get()] ?? at[0]; return { transform: [{ translateX: x * w }, { translateY: y * h + 1.6 * s }] }; });
  const pics = plates.map((p) => PLATE_PICS[unit][p.weight]);
  return (
    <Animated.View style={[PEG, go]}>
      {pics.map((p, i) => <Animated.View key={i} style={PEG} entering={reduced ? undefined : FadeInDown.duration(240).delay(i * 75)}><Piece pic={{ ...PIECES.chain, src: p.hang }} x={0.482 * s * pics.slice(i + 1).reduce((t, q) => t + q.t, 0)} y={0} s={s} /></Animated.View>)}
      <Piece pic={PIECES.chain} x={0} y={0} s={s} />
    </Animated.View>
  );
}

/** Plates lying on the body, the heaviest against it, tilting and moving with it. */
function Carried({ plates, unit, on, frame, w, h, s, reduced }: { plates: Plate[]; unit: Unit; on: NonNullable<Shot['on']>; frame: SharedValue<number>; w: number; h: number; s: number; reduced: boolean }) {
  const go = useAnimatedStyle(() => { const [x, y, turn] = on.at[frame.get()] ?? on.at[0]; return { transform: [{ translateX: x * w }, { translateY: y * h }, { rotate: `${turn}deg` }] }; });
  const pics = plates.map((p) => PLATE_PICS[unit][p.weight]);
  return (
    <Animated.View style={[PEG, go]}>
      {pics.map((p, i) => {
        const off = s * pics.slice(0, i).reduce((t, q) => t + q.t, 0);
        return <Animated.View key={i} style={PEG} entering={reduced ? undefined : FadeInUp.duration(240).delay(i * 75)}><Piece pic={{ src: p.flat, w: 2.4, h: 1.3 }} x={0} y={on.step * off} s={s} /></Animated.View>;
      })}
    </Animated.View>
  );
}

/** Behind him where he stands: light from his back, wide as wings, breathing slowly. */
function Aura({ w, h, tint, still }: { w: number; h: number; tint: string; still: boolean }) {
  const t = useSharedValue(0);
  useEffect(() => {
    if (still) { cancelAnimation(t); return; }
    t.set(withRepeat(withTiming(1, { duration: 2600, easing: Easing.inOut(Easing.quad) }), -1, true));
    return () => cancelAnimation(t);
  }, [still, t]);
  const breath = useAnimatedStyle(() => ({ opacity: 0.72 + 0.28 * t.get(), transform: [{ scale: 1 + 0.035 * t.get() }] }));
  const [x, y] = AURA.at, box = { position: 'absolute', left: -x * w, top: -y * h, width: AURA.w * w, height: AURA.h * h } as const;
  return (
    <Animated.View style={[box, breath]}>
      <Image source={AURA.glow} tintColor={tint} contentFit="fill" transition={0} style={StyleSheet.absoluteFill} />
      <Image source={AURA.light} contentFit="fill" transition={0} style={StyleSheet.absoluteFill} />
    </Animated.View>
  );
}

/** The picture for what is asked: the movement for the exercises it was made for, one position of it for the others. */
export function shotOf({ e, per }: { e: Exercise; per: 1 | 5 }): Shot {
  const { move, moves } = movementOf(e), m = MOVES[move];
  return (per === 1 && moves ? m.reps : undefined) ?? m.first;
}
export const BodyArt = memo(function BodyArt({ e, w, h, top, bottom, tint, per, addedKg, unit, hidden }: {
  e: Exercise; w: number; h: number; tint: string;
  /** Kept free above him, and below him where he lies. */
  top: number; bottom: number;
  /** 5 for a hold, in seconds; 1 for reps. */
  per: 1 | 5;
  addedKg: number; unit: Unit;
  /** Out of sight (the card is turned over, the rest is on top): the movement stops where it is. */
  hidden?: boolean;
}) {
  const reduced = useReducedMotion();
  const added = addedPlates(addedKg, unit).plates, shot = shotOf({ e, per }), hero = shot === MOVES.hero.first, n = shot.n ?? 1, still = reduced || n === 1, lying = !!shot.lies;
  // One rep, a rest, and again. The frames already slow down at both ends.
  const t = useSharedValue(0);
  useEffect(() => {
    if (hidden) { cancelAnimation(t); return; }
    t.set(0);
    if (still) return;
    const go = { duration: 72 * n, easing: Easing.linear };
    t.set(withRepeat(withSequence(withDelay(900, withTiming(1, go)), withDelay(220, withTiming(0, go))), -1));
  }, [hidden, still, n, t]);
  const frame = useDerivedValue(() => Math.round(t.get() * (n - 1)));

  const belt = added.length > 0 ? shot.belt : undefined, carried = added.length > 0 ? shot.on : undefined;
  // Points to the metre. Upright he is close: the card cuts him below the thighs, or under the plates on his belt; standing,
  // at the knees, his hand up between the buttons. Lying down only his feet are cut, never his head.
  const seen = belt ? Math.max(...belt.at.map(([, y]) => y)) * shot.h + HANGS : 0.7 * shot.h;
  const high = shot.h + (carried ? 0.1 + 0.04 * added.length : 0); // with room for the plates on him
  const m = lying ? 1.3 * Math.min((w - 24) / shot.w, Math.max(0, h - bottom - top) / (1.3 * high)) : hero ? Math.min((w * 0.56) / shot.w, (h - 8) / Math.max(seen, 1.5)) : (h - top) / seen;
  const pw = PixelRatio.roundToNearestPixel(m * shot.w), ph = m * shot.h, x = lying ? w * 0.5 : w * 0.735;
  const left = hero ? w - pw - 6 : !lying ? x - pw / 2 : shot.lies === 'left' ? Math.max(w * 0.16, w - pw - 12) : w - pw - 12, up = lying ? h - bottom - ph - 4 : hero ? 8 : top - 8;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg style={StyleSheet.absoluteFill} width={w} height={h}>
        <Defs><RadialGradient id="glow"><Stop offset={0} stopColor={tint} stopOpacity={0.3} /><Stop offset={1} stopColor={tint} stopOpacity={0} /></RadialGradient></Defs>
        <Ellipse cx={x} cy={h * 0.5} rx={lying ? w * 0.54 : w * 0.3} ry={h * 0.42} fill="url(#glow)" />
      </Svg>
      <View style={{ position: 'absolute', left, top: up, width: pw, height: ph }}>
        {hero && <Aura w={pw} h={ph} tint={tint} still={reduced || !!hidden} />}
        <Strip key={shot.src} src={shot.src} n={n} frame={frame} w={pw} h={ph} />
        {belt && <Strip src={belt.src} n={n} frame={frame} w={pw} h={ph} />}
        {belt && <Hanging key={addedKg} plates={added} unit={unit} at={belt.at} frame={frame} w={pw} h={ph} s={0.2 * m} reduced={reduced} />}
        {carried && <Carried key={addedKg} plates={added} unit={unit} on={carried} frame={frame} w={pw} h={ph} s={0.2 * m} reduced={reduced} />}
      </View>
    </View>
  );
});
