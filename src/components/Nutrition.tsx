import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedProps, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Line } from 'react-native-svg';

import { percents } from '../domain/foodDay';
import { macroEnergy, macroSplit } from '../domain/nutrition';
import type { Nutrients } from '../domain/types';
import { alpha, colors, radius, type } from '../theme';
import { Box } from './Panel';
import { Row, T } from './ui';

const ACircle = Animated.createAnimatedComponent(Circle);
const EASE = Easing.bezier(0.23, 1, 0.32, 1);

function Arc({ size, stroke, start, length, color }: { size: number; stroke: number; start: number; length: number; color: string }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const reduced = useReducedMotion();
  const v = useSharedValue(0);
  useEffect(() => {
    v.set(reduced ? length : withTiming(length, { duration: 650, easing: EASE }));
  }, [length, reduced]);
  const props = useAnimatedProps(() => ({ strokeDasharray: [Math.max(0, v.get() * c - 3), c] as any }));
  return (
    <ACircle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={stroke} fill="none" strokeLinecap="butt"
      animatedProps={props} rotation={-90 + start * 360} origin={`${size / 2}, ${size / 2}`} />
  );
}

/** Calorie donut split into protein / carbs / fat by energy share, with the calories in the middle. */
/** A font size that fits a whole number's digits in `width` (rounded digits are about 0.62 em wide). */
const digitSize = (value: number, width: number) => Math.min(34, Math.max(14, width / (String(Math.round(Math.abs(value))).length * 0.62)));

export function MacroDonut({ n, size = 150, label = 'kcal' }: { n: Nutrients; size?: number; label?: string }) {
  const split = macroSplit(n);
  const empty = n.protein + n.carbs + n.fat === 0;
  const stroke = 12;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={size / 2} cy={size / 2} r={(size - stroke) / 2} stroke={colors.surface3} strokeWidth={stroke} fill="none" />
        {!empty && (
          <>
            <Arc size={size} stroke={stroke} start={0} length={split.protein} color={colors.protein} />
            <Arc size={size} stroke={stroke} start={split.protein} length={split.carbs} color={colors.carbs} />
            <Arc size={size} stroke={stroke} start={split.protein + split.carbs} length={split.fat} color={colors.fat} />
          </>
        )}
      </Svg>
      {/* The number fits inside the ring with room to spare, however many digits it has. */}
      <CountUp value={n.kcal} style={[type.big, { color: colors.text, fontSize: digitSize(n.kcal, size - stroke * 2 - 22), lineHeight: undefined }]} />
      <T v="caption" color={colors.faint} numberOfLines={1}>{label}</T>
    </View>
  );
}

/** Animates a number change (no animation with reduced motion). */
export function CountUp({ value, style, decimals = 0 }: { value: number; style?: any; decimals?: number }) {
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(value);
  useEffect(() => {
    if (reduced) return setShown(value);
    const from = shown;
    const start = Date.now();
    let raf = 0;
    const step = () => {
      const t = Math.min(1, (Date.now() - start) / 420);
      const e = 1 - Math.pow(1 - t, 3);
      setShown(from + (value - from) * e);
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <T style={style}>{shown.toFixed(decimals)}</T>;
}

export function MacroLegend({ n, targets }: { n: Nutrients; targets?: { protein: number; carbs: number; fat: number } }) {
  const e = macroEnergy(n);
  const items: [string, number, string, number | undefined, number][] = [
    ['Protein', n.protein, colors.protein, targets?.protein, e.protein],
    ['Carbs', n.carbs, colors.carbs, targets?.carbs, e.carbs],
    ['Fat', n.fat, colors.fat, targets?.fat, e.fat],
  ];
  return (
    <View style={{ gap: 12, flex: 1 }}>
      {items.map(([k, v, c, t, kc]) => (
        <View key={k} style={{ gap: 5 }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Row gap={6}><View style={{ width: 8, height: 8, borderRadius: 1, backgroundColor: c }} /><T v="label" color={colors.dim}>{k}</T></Row>
            <T v="label" style={type.num}>{Math.round(v)}{t ? <T v="label" color={colors.faint}> / {t} g</T> : <T v="label" color={colors.dim}> g · {Math.round(kc)} kcal</T>}</T>
          </Row>
          {t !== undefined && (
            <View style={{ height: 5, borderRadius: 1, backgroundColor: colors.surface3, overflow: 'hidden' }}>
              <View style={[{ height: 5, borderRadius: 1, backgroundColor: c, width: `${Math.min(100, (v / t) * 100)}%`, transitionProperty: 'width', transitionDuration: 500 } as any]} />
            </View>
          )}
        </View>
      ))}
    </View>
  );
}

/**
 * The day's energy as one ring: a full turn is the goal, or what was eaten when that is more. The filled
 * part is split by the energy of protein, carbs and fat (4 / 4 / 9 kcal per gram); past the goal a tick
 * marks where the goal was reached. In the middle, large, what is left to eat (or how far over).
 */
export function EnergyRing({ n, goal, size = 140 }: { n: Nutrients; goal: number; size?: number }) {
  const split = macroSplit(n);
  const stroke = 14;
  const scale = Math.max(goal, n.kcal, 1);
  const filled = n.protein + n.carbs + n.fat === 0 ? 0 : n.kcal / scale;
  const p = filled * split.protein, c = filled * split.carbs, f = filled * split.fat;
  const over = goal > 0 && n.kcal > goal;
  // The goal's place on the ring, as an angle from the top, clockwise; the tick spans the ring's width and
  // no more, so the drawing never clips it.
  const a = ((goal / scale) * 360 - 90) * (Math.PI / 180);
  const r = (size - stroke) / 2, o = size / 2;
  const tick = (d: number) => ({ x1: o + (r - stroke / 2 - d) * Math.cos(a), y1: o + (r - stroke / 2 - d) * Math.sin(a), x2: o + (r + stroke / 2 + d) * Math.cos(a), y2: o + (r + stroke / 2 + d) * Math.sin(a) });
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}
      accessibilityLabel={`${Math.round(Math.abs(goal - n.kcal))} kcal ${over ? 'over' : 'left'}; ${Math.round(n.kcal)} of ${goal} eaten`}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={o} cy={o} r={r} stroke={colors.surface3} strokeWidth={stroke} fill="none" />
        {filled > 0 && (
          <>
            <Arc size={size} stroke={stroke} start={0} length={p} color={colors.protein} />
            <Arc size={size} stroke={stroke} start={p} length={c} color={colors.carbs} />
            <Arc size={size} stroke={stroke} start={p + c} length={f} color={colors.fat} />
          </>
        )}
        {over && (
          <>
            <Line {...tick(0)} stroke={colors.surface} strokeWidth={6} />
            <Line {...tick(0)} stroke={colors.text} strokeWidth={2.5} />
          </>
        )}
      </Svg>
      <CountUp value={Math.abs(goal - n.kcal)} style={[type.big, { color: over ? colors.amber : colors.lime, fontSize: Math.min(40, digitSize(goal - n.kcal, size - stroke * 2 - 20) * 1.15), lineHeight: undefined }]} />
      <T v="caption" color={over ? colors.amber : colors.dim} numberOfLines={1}>kcal {over ? 'over' : 'left'}</T>
    </View>
  );
}

/**
 * Each macro beside the ring: its share of the calories, its grams against the goal (with a bar), and the
 * calories it gave. Shares add up to 100.
 */
export function MacroColumn({ n, targets }: { n: Nutrients; targets: { protein: number; carbs: number; fat: number } }) {
  const e = macroEnergy(n);
  const pct = percents([e.protein, e.carbs, e.fat]);
  const items: [string, number, number, string, number, number][] = [
    ['Protein', n.protein, e.protein, colors.protein, targets.protein, pct[0]],
    ['Carbs', n.carbs, e.carbs, colors.carbs, targets.carbs, pct[1]],
    ['Fat', n.fat, e.fat, colors.fat, targets.fat, pct[2]],
  ];
  return (
    <View style={{ flex: 1, minWidth: 0, gap: 10 }}>
      {items.map(([k, g, kc, c, t, p]) => (
        <View key={k} style={{ gap: 3 }} accessibilityLabel={`${k} ${Math.round(g)} of ${t} grams, ${Math.round(kc)} kcal, ${p}% of the calories`}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Row gap={6} style={{ flexShrink: 1 }}><View style={{ width: 8, height: 8, borderRadius: 1, backgroundColor: c }} /><T v="footnote" color={colors.dim} numberOfLines={1}>{k}</T></Row>
            <T v="footnote" color={colors.dim} style={type.num}>{p}%</T>
          </Row>
          <Row style={{ justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', columnGap: 6 }}>
            <T v="headline" style={type.num}>{Math.round(g)}<T v="footnote" color={colors.faint}> / {t} g</T></T>
            <T v="footnote" color={colors.dim} style={type.num}>{Math.round(kc)} kcal</T>
          </Row>
          <View style={{ height: 4, borderRadius: 1, backgroundColor: colors.surface3, overflow: 'hidden' }}>
            <View style={{ height: 4, borderRadius: 1, backgroundColor: c, width: `${t > 0 ? Math.min(100, (g / t) * 100) : 0}%` }} />
          </View>
        </View>
      ))}
    </View>
  );
}

const SCORE: Record<string, string> = { a: '#038141', b: '#85BB2F', c: '#FECB02', d: '#EE8100', e: '#E63E11' };
export function NutriScore({ grade }: { grade: string | null }) {
  if (!grade) return null;
  return (
    <Row gap={2} style={{ padding: 3, borderRadius: radius.sm, backgroundColor: alpha('#FFFFFF', 0.08) }}>
      {['a', 'b', 'c', 'd', 'e'].map((g) => (
        <Box key={g} style={{ width: g === grade ? 24 : 16, height: g === grade ? 24 : 18, borderRadius: radius.md, backgroundColor: SCORE[g], opacity: g === grade ? 1 : 0.45, alignItems: 'center', justifyContent: 'center' }}>
          <T style={{ fontSize: g === grade ? 14 : 10, fontWeight: '800' }} color="#FFFFFF">{g.toUpperCase()}</T>
        </Box>
      ))}
    </Row>
  );
}
