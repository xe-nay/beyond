import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, useWindowDimensions, View } from 'react-native';
import Svg, { Line, Rect } from 'react-native-svg';

import { Words } from '../src/components/Charts';
import { Button, Card, Chip, Row, Stepper, T } from '../src/components/ui';
import { energyReview, ENERGY_DEFAULTS, macroKcal } from '../src/domain/energy';
import type { NutritionTargets } from '../src/domain/types';
import { foodDaysOf, today, useStore } from '../src/store';
import { colors, space } from '../src/theme';

function Macros({ label, t }: { label: string; t: NutritionTargets }) {
  const total = Math.max(1, macroKcal(t));
  const pct = (v: number) => `${(v / total) * 100}%` as const;
  return (
    <View style={{ gap: 4 }}>
      <Row style={{ justifyContent: 'space-between' }}><T v="footnote" color={colors.dim}>{label}</T><T v="footnote">{t.kcal.toLocaleString()} kcal · macros {macroKcal(t).toLocaleString()}</T></Row>
      <Row gap={2} style={{ height: 12, borderRadius: 1, overflow: 'hidden' }}>
        <View style={{ width: pct(t.protein * 4), backgroundColor: colors.protein }} />
        <View style={{ width: pct(t.carbs * 4), backgroundColor: colors.carbs }} />
        <View style={{ width: pct(t.fat * 9), backgroundColor: colors.fat }} />
      </Row>
      <T v="footnote" color={colors.faint}>Protein {t.protein} g · carbs {t.carbs} g · fat {t.fat} g</T>
    </View>
  );
}

/**
 * The fortnightly energy review: with enough complete days and weigh-ins over both weeks, where the weekly
 * change sits against the chosen band, and at most a capped change of the calorie target. Never applied
 * without Apply. Not enough data: no change, and why.
 */
export default function TargetReview() {
  const router = useRouter();
  const s = useStore();
  const { width } = useWindowDimensions();
  const prefs = s.nutritionPrefs;
  // Asked, not assumed: an illness in the window holds any change (the contract's illness gate).
  const [ill, setIll] = useState<boolean | null>(null);
  const r = energyReview(s.entries, foodDaysOf(s), s.body, s.targets, today(), { ...ENERGY_DEFAULTS, bandPct: prefs.bandPct }, { lastReviewAt: prefs.lastReviewAt, ill });
  const W = width - space.lg * 4;
  const marks = [s.targets.kcal, r.intake.mean?.kcal ?? null, r.proposal?.targets.kcal ?? null].filter((v): v is number => v !== null);
  const lo = Math.min(...marks) - 300, hi = Math.max(...marks) + 300;
  const X = (v: number) => 10 + ((v - lo) / (hi - lo)) * (W - 20);

  return (
    <ScrollView contentContainerStyle={{ padding: space.xl, gap: space.md, paddingBottom: 80 }}>
      <Card style={{ gap: space.sm }}>
        <T v="caption" color={colors.dim}>Last 14 days</T>
        <T v="headline">{r.ratePct === null ? 'Weight trend not known yet' : `${r.ratePct > 0 ? '+' : ''}${r.ratePct}% of bodyweight a week`}</T>
        <T v="footnote" color={colors.dim}>Your band: {prefs.bandPct[0]}–{prefs.bandPct[1]}% a week. Short-term weight change is water, food and tissue together: it is not split into fat and muscle.</T>
        <Svg width={W} height={70} accessibilityLabel={`Target ${s.targets.kcal} kcal${r.intake.mean ? `, eaten on complete days ${r.intake.mean.kcal}` : ''}${r.proposal ? `, proposed ${r.proposal.targets.kcal}` : ''}`}>
          <Rect x={10} y={34} width={W - 20} height={6} fill={colors.surface2} />
          <Line x1={X(s.targets.kcal)} x2={X(s.targets.kcal)} y1={18} y2={52} stroke="#ffffff" strokeWidth={2} />
          <Words x={X(s.targets.kcal)} y={12} fill="#ffffff" fontSize={11} fontWeight="700" textAnchor="middle">now {s.targets.kcal.toLocaleString()}</Words>
          {r.intake.mean && <><Line x1={X(r.intake.mean.kcal)} x2={X(r.intake.mean.kcal)} y1={28} y2={46} stroke={colors.cyan} strokeWidth={3} /><Words x={X(r.intake.mean.kcal)} y={64} fill={colors.cyan} fontSize={11} textAnchor="middle">eaten {r.intake.mean.kcal.toLocaleString()}</Words></>}
          {r.proposal && <><Line x1={X(r.proposal.targets.kcal)} x2={X(r.proposal.targets.kcal)} y1={22} y2={50} stroke={colors.lime} strokeWidth={3} /><Words x={X(r.proposal.targets.kcal)} y={r.intake.mean ? 12 : 64} fill={colors.lime} fontSize={11} fontWeight="700" textAnchor="middle">{r.proposal.targets.kcal.toLocaleString()}</Words></>}
        </Svg>
        <T v="footnote" color={colors.faint}>{r.intake.complete} complete days, {r.trend.weighIns} weigh-ins ({r.trend.firstWeek} + {r.trend.secondWeek} by week).</T>
      </Card>
      <Card style={{ gap: space.sm }}>
        <T v="headline" color={r.proposal ? colors.lime : colors.text}>{r.proposal ? `${r.proposal.deltaKcal > 0 ? '+' : ''}${r.proposal.deltaKcal} kcal a day` : 'No change'}</T>
        <T v="footnote" color={colors.dim}>{r.text}</T>
        {r.reasons.map((x) => <T key={x} v="footnote" color={colors.amber}>· {x}</T>)}
        {(r.proposal || ill) && (
          <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
            <T v="label">Ill in these two weeks?</T>
            <Row gap={6}><Chip label="No" active={ill === false} onPress={() => setIll(false)} /><Chip label="Yes" active={ill === true} onPress={() => setIll(true)} /></Row>
          </Row>
        )}
        {r.proposal && (<>
          <Macros label="Now" t={s.targets} />
          <Macros label="Proposed" t={r.proposal.targets} />
          {Math.abs(r.proposal.mismatchKcal) > 0 && <T v="footnote" color={colors.faint}>Macros (4/4/9 kcal per gram) differ from the calorie target by {r.proposal.mismatchKcal} kcal: rounding, shown rather than hidden.</T>}
        </>)}
      </Card>
      <Card style={{ gap: space.sm }}>
        <T v="caption" color={colors.dim}>Your band (% of bodyweight a week)</T>
        <Row>
          <Stepper label="From" value={prefs.bandPct[0]} onChange={(v) => s.setNutritionPrefs({ bandPct: [v, Math.max(v, prefs.bandPct[1])] })} step={0.05} min={-1} max={1} format={(v) => v.toFixed(2)} />
          <Stepper label="To" value={prefs.bandPct[1]} onChange={(v) => s.setNutritionPrefs({ bandPct: [Math.min(v, prefs.bandPct[0]), v] })} step={0.05} min={-1} max={1} format={(v) => v.toFixed(2)} />
        </Row>
        <T v="footnote" color={colors.faint}>A starting band, not a proven optimum: experienced lifters usually do best with a small surplus. Changes are at most 150 kcal a review.</T>
      </Card>
      <Row gap={space.sm}>
        <Button kind="secondary" title="Keep current" style={{ flex: 1 }} onPress={() => { if (r.eligible) s.setNutritionPrefs({ lastReviewAt: today() }); router.back(); }} />
        {r.proposal && <Button kind="lime" icon="checkmark" title={ill === false ? 'Apply' : 'Answer above'} disabled={ill !== false} style={{ flex: 1 }} onPress={() => { s.set({ targets: r.proposal!.targets }); s.setNutritionPrefs({ lastReviewAt: today() }); router.back(); }} />}
      </Row>
    </ScrollView>
  );
}
