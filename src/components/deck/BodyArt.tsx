// No weight to draw: the body is the load. The athlete, a chrome android with a red light for eyes, close enough for the
// card to cut him, at the exercise's own position; push-ups and dips move.
// Added weight is carried the way it is in a gym: on a leather belt's chain where they hang or dip, flat on the back
// for a push-up or a plank, on the hips or thighs, or held against the chest. A band is stretched behind. A hold is
// held still; with reduced motion so is everything.
import { Image } from 'expo-image';
import { memo, useEffect } from 'react';
import { PixelRatio, StyleSheet, View } from 'react-native';
import Animated, { cancelAnimation, Easing, FadeInDown, FadeInUp, useAnimatedStyle, useDerivedValue, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withTiming, type SharedValue } from 'react-native-reanimated';
import Svg, { Defs, Ellipse, G, Path, RadialGradient, Stop } from 'react-native-svg';

import { movementOf } from '../../domain/movement';
import { addedPlates, type Plate } from '../../domain/plates';
import type { Exercise, Unit } from '../../domain/types';
import { Piece } from './LoadArt';
import { MOVES, PIECES, PLATE_PICS, type Shot } from './pictures';

/** How far under the belt its plates reach, in metres. */
const HANGS = 0.68;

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
    <Animated.View style={[{ position: 'absolute', left: 0, top: 0 }, go]}>
      {pics.map((p, i) => <Animated.View key={i} entering={reduced ? undefined : FadeInDown.duration(240).delay(i * 75)}><Piece pic={{ ...PIECES.chain, src: p.hang }} x={0.482 * s * pics.slice(i + 1).reduce((t, q) => t + q.t, 0)} y={0} s={s} /></Animated.View>)}
      <Piece pic={PIECES.chain} x={0} y={0} s={s} />
    </Animated.View>
  );
}

/** Plates lying on the body, the heaviest against it, tilting and moving with it. */
function Carried({ plates, unit, on, frame, w, h, s, reduced }: { plates: Plate[]; unit: Unit; on: NonNullable<Shot['on']>; frame: SharedValue<number>; w: number; h: number; s: number; reduced: boolean }) {
  const go = useAnimatedStyle(() => { const [x, y, turn] = on.at[frame.get()] ?? on.at[0]; return { transform: [{ translateX: x * w }, { translateY: y * h }, { rotate: `${turn}deg` }] }; });
  const pics = plates.map((p) => PLATE_PICS[unit][p.weight]);
  return (
    <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: 0, height: 0 }, go]}>
      {pics.map((p, i) => {
        const off = s * pics.slice(0, i).reduce((t, q) => t + q.t, 0);
        return <Animated.View key={i} entering={reduced ? undefined : FadeInUp.duration(240).delay(i * 75)}><Piece pic={{ src: p[on.pose], w: 2.4, h: on.pose === 'flat' ? 1.3 : 2.4 }} x={on.step[0] * off} y={on.step[1] * off} s={s} /></Animated.View>;
      })}
    </Animated.View>
  );
}

/** The picture for what is asked: the movement for the exercises it was made for, one position of it for the others; with a weight in the arms where it is carried there. */
export function shotOf({ e, per, addedKg, unit }: { e: Exercise; per: 1 | 5; addedKg: number; unit: Unit }): Shot {
  const { move, hold, moves } = movementOf(e), m = MOVES[move], held = per === 5 && !!hold, loaded = addedPlates(addedKg, unit).plates.length > 0;
  // Nothing is carried in arms that are pressing, rowing or raising: standing with it says the same.
  if (loaded && !m.first.belt && !m.first.on) return (held ? m.loadedHeld : undefined) ?? m.loaded ?? MOVES.stand.loaded ?? m.first;
  return (held ? m.held : per === 1 && moves ? m.reps : undefined) ?? m.first;
}
export const BodyArt = memo(function BodyArt({ e, w, h, top, bottom, tint, per, addedKg, unit, band, hidden }: {
  e: Exercise; w: number; h: number; tint: string;
  /** Kept free above him, and below him where he lies. */
  top: number; bottom: number;
  /** 5 for a hold, in seconds; 1 for reps. */
  per: 1 | 5;
  addedKg: number; unit: Unit; band: boolean;
  /** Out of sight (the card is turned over, the rest is on top): the movement stops where it is. */
  hidden?: boolean;
}) {
  const reduced = useReducedMotion();
  const added = addedPlates(addedKg, unit).plates, shot = shotOf({ e, per, addedKg, unit }), n = shot.n ?? 1, still = reduced || n === 1, lying = !!shot.lies;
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
  // Points to the metre. Upright he is close: the card cuts him below the thighs, or under the plates on his belt.
  // Lying down only his feet are cut, never his head.
  const seen = belt ? Math.max(...belt.at.map(([, y]) => y)) * shot.h + HANGS : 0.7 * shot.h;
  const high = shot.h + (carried ? 0.1 + 0.04 * added.length : 0); // with room for the plates on him
  const m = lying ? 1.3 * Math.min((w - 24) / shot.w, Math.max(0, h - bottom - top) / (1.3 * high)) : (h - top) / seen;
  const pw = PixelRatio.roundToNearestPixel(m * shot.w), ph = m * shot.h, x = lying ? w * 0.5 : w * 0.735;
  const left = !lying ? x - pw / 2 : shot.lies === 'left' ? Math.max(w * 0.16, w - pw - 12) : w - pw - 12, up = lying ? h - bottom - ph - 4 : top - 8;
  const hands = up + ph * (lying ? 0.36 : 0.28);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg style={StyleSheet.absoluteFill} width={w} height={h}>
        <Defs><RadialGradient id="glow"><Stop offset={0} stopColor={tint} stopOpacity={0.3} /><Stop offset={1} stopColor={tint} stopOpacity={0} /></RadialGradient></Defs>
        <Ellipse cx={x} cy={h * 0.5} rx={lying ? w * 0.54 : w * 0.3} ry={h * 0.42} fill="url(#glow)" />
        {band && <G fill="none" strokeLinecap="round">
          {([['#000', 0.35, 20], [tint, 0.55, 15], ['#fff', 0.32, 2.6]] as const).map(([c, o, q]) => <Path key={q} d={`M${x - w * 0.4} ${hands + 18}Q${x} ${hands - 14} ${w + 20} ${hands + 18}`} stroke={c} strokeOpacity={o} strokeWidth={q} />)}
        </G>}
      </Svg>
      <View style={{ position: 'absolute', left, top: up, width: pw, height: ph }}>
        <Strip key={shot.src} src={shot.src} n={n} frame={frame} w={pw} h={ph} />
        {belt && <Strip src={belt.src} n={n} frame={frame} w={pw} h={ph} />}
        {belt && <Hanging key={addedKg} plates={added} unit={unit} at={belt.at} frame={frame} w={pw} h={ph} s={0.2 * m} reduced={reduced} />}
        {carried && <Carried key={addedKg} plates={added} unit={unit} on={carried} frame={frame} w={pw} h={ph} s={0.2 * m} reduced={reduced} />}
        {!!carried?.over && <Image source={carried.over} contentFit="fill" transition={0} style={StyleSheet.absoluteFill} />}
      </View>
    </View>
  );
});
