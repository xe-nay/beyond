import { useRef, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { regionOf, type Part } from '../domain/anatomy';
import type { Level } from '../domain/backFocus';
import { REGION_NAMES } from '../domain/calc';
import type { Region } from '../domain/types';
import { useStore } from '../store';
import { colors, space } from '../theme';
import { PlateBody, SHADES, viewOf } from './AnatomyBody';
import { PageDots, Row, Segmented, T } from './ui';

const BACK: Region[] = ['trapezius', 'upper-back', 'lower-back', 'gluteal', 'hamstring', 'triceps', 'calves'];
const TALL = 420; // the body's height at scale 1

/** Front/back muscle map. Either primary/secondary targets, or a heat value per region (0–1). */
export function BodyMap({ primary = [], secondary = [], heat, onSelect, selected, scale = 0.9, toggle = true, showBoth = false, legend = true, only, fit }: {
  primary?: Region[]; secondary?: Region[]; heat?: Partial<Record<Region, number>>; onSelect?: (r: Region) => void; selected?: Region | null; scale?: number; toggle?: boolean; showBoth?: boolean; /** What the two reds mean, under the body. */ legend?: boolean; only?: 'front' | 'back'; /** Both bodies as large as fit in this width and height, instead of `scale`. */ fit?: [number, number];
}) {
  const sex = useStore((x) => x.profile.sex) === 'female' ? 'female' : 'male';
  const prefersBack = [...primary].some((r) => BACK.includes(r)) && !primary.some((r) => !BACK.includes(r));
  const [side, setSide] = useState<'front' | 'back'>(prefersBack ? 'back' : 'front');
  const level = (p: Part): Level | undefined => {
    const r = regionOf(p);
    if (heat) { const v = heat[r] ?? 0; return v > 0 ? (Math.min(3, Math.ceil(v * 3)) as Level) : undefined; }
    return primary.includes(r) ? 3 : secondary.includes(r) ? 1 : undefined;
  };
  const wide = (['front', 'rear'] as const).reduce((n, v) => { const [, , w, h] = viewOf(sex, v); return n + w / h; }, 0), tall = fit ? Math.min(fit[1], fit[0] / wide) : TALL * scale;
  const body = (s: 'front' | 'back') => <PlateBody level={level} picked={(p) => !!selected && regionOf(p) === selected} sex={sex} view={s === 'back' ? 'rear' : 'front'} height={tall} onPress={onSelect && ((p) => { const r = regionOf(p); if (r in REGION_NAMES) onSelect(r); })} />;

  if (only) return body(only);

  return (
    <View style={{ alignItems: 'center', gap: space.md }}>
      {showBoth ? (
        <Row gap={0} style={{ justifyContent: 'center' }}>{body('front')}{body('back')}</Row>
      ) : (
        body(side)
      )}
      {toggle && !showBoth && (
        <Segmented style={{ width: 200 }} options={[{ value: 'front', label: 'Front' }, { value: 'back', label: 'Back' }]} value={side} onChange={(v) => setSide(v as 'front' | 'back')} />
      )}
      {legend && !heat && (primary.length > 0 || secondary.length > 0) && (
        <Row gap={space.lg}>
          <Legend color={SHADES[3]} label="Primary" />
          {secondary.length > 0 && <Legend color={SHADES[1]} label="Supporting" />}
        </Row>
      )}
    </View>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <Row gap={6}>
      <View style={{ width: 8, height: 8, borderRadius: 1, backgroundColor: color }} />
      <T v="label" color={colors.dim}>{label}</T>
    </Row>
  );
}

/** Front and back as two pages: swipe sideways to turn the body around. */
export function SwipeBody({ width, onClear, ...props }: { width: number; heat?: Partial<Record<Region, number>>; primary?: Region[]; onSelect?: (r: Region) => void; selected?: Region | null; onClear?: () => void }) {
  const [page, setPage] = useState(0);
  // A tap on a muscle and a tap on the space around the body arrive as one touch; the muscle wins.
  const hit = useRef(0);
  const select = (r: Region) => { hit.current = Date.now(); props.onSelect?.(r); };
  const blank = () => setTimeout(() => { if (Date.now() - hit.current > 250) onClear?.(); }, 60);
  const scale = Math.min(1.25, width / 260);
  return (
    <View style={{ width, gap: space.sm }}>
      <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} scrollEventThrottle={32} onScroll={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / width))}>
        {(['front', 'back'] as const).map((side) => (
          <Pressable key={side} onPress={blank} style={{ width, alignItems: 'center' }}>
            <BodyMap {...props} onSelect={select} only={side} scale={scale} />
          </Pressable>
        ))}
      </ScrollView>
      <Row style={{ justifyContent: 'center' }} gap={space.sm}>
        <T v="footnote" color={colors.faint}>{page ? 'Back' : 'Front'}</T>
        <PageDots count={2} index={page} color={colors.cyan} />
      </Row>
    </View>
  );
}
