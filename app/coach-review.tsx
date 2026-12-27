import { useRouter } from 'expo-router';
import { View } from 'react-native';

import { byId } from '../src/catalog';
import { Button, Card, Ring, Row, Screen, T } from '../src/components/ui';
import { REGION_NAMES } from '../src/domain/calc';
import { addDays } from '../src/domain/dates';
import { completeness, doseAdvice } from '../src/domain/coach';
import { energyReview, ENERGY_DEFAULTS } from '../src/domain/energy';
import { MUSCLES, weekOf, type Muscle } from '../src/domain/taxonomy';
import type { Region } from '../src/domain/types';
import { plannedFor } from '../src/schedule';
import { foodDaysOf, today, useStore } from '../src/store';
import { shortDate } from '../src/components/DayFlash';
import { colors, space } from '../src/theme';

/**
 * The weekly coach review: how complete the week's data is (with its denominators), what the coach suggests
 * for your priorities and food, and the two ways to work with an outside coach: export, and read a decision.
 */
export default function CoachReview() {
  const router = useRouter();
  const s = useStore();
  const date = today();
  const week = weekOf(date);
  let planned = 0;
  for (let d = week.from; d <= week.to; d = addDays(d, 1)) { const p = plannedFor(s, d, d); planned += p.sessions.filter((x) => x.plan.length && !x.missed).length + (p.programDay ? 1 : 0) + p.done.length; }
  const cards = completeness({ sessions: s.sessions, checks: s.checks, body: s.body, foodDays: foodDaysOf(s) }, week, planned, date);
  const priorities = s.profile.priorityMuscles ?? [];
  const input = { sessions: s.sessions, checks: s.checks, byId, profileUse: s.profileUse };
  const advice = priorities.map((k) => {
    const target = k.startsWith('region:') ? { region: k.slice(7) as Region } : (k as Muscle);
    const name = typeof target === 'string' ? MUSCLES[target]?.name ?? k : `${REGION_NAMES[target.region]} (overall)`;
    return { k, name, a: doseAdvice(input, target, date) };
  });
  const energy = energyReview(s.entries, foodDaysOf(s), s.body, s.targets, date, { ...ENERGY_DEFAULTS, bandPct: s.nutritionPrefs.bandPct }, { lastReviewAt: s.nutritionPrefs.lastReviewAt, ill: null });

  return (
    <Screen style={{ gap: space.md }}>
      <T v="title">Coach review</T>
      <Card style={{ gap: space.sm }}>
        <T v="caption" color={colors.dim}>Week of {shortDate(week.from)} · how complete the data is</T>
        <Row style={{ justifyContent: 'space-around' }}>
          {cards.map((c) => (
            <View key={c.key} style={{ alignItems: 'center', gap: 4, flex: 1 }} accessible accessibilityLabel={`${c.label}: ${c.detail}`}>
              <Ring size={64} stroke={7} progress={c.of ? c.done / c.of : 0} color={c.key === 'recovery' && c.detail.includes('stale') ? colors.amber : colors.lime}>
                <T v="footnote">{c.key === 'body' ? (c.done ? '✓' : '—') : `${c.done}/${c.of}`}</T>
              </Ring>
              <T v="footnote" color={colors.dim}>{c.label}</T>
            </View>
          ))}
        </Row>
        {cards.map((c) => <T key={c.key} v="footnote" color={colors.faint}>{c.label}: {c.detail}</T>)}
        <T v="footnote" color={colors.faint}>Missing data is missing: it is not read as skipped training or poor eating.</T>
      </Card>
      <Card style={{ gap: space.sm }}>
        <T v="caption" color={colors.dim}>Suggestions to review</T>
        {advice.length === 0 && <T v="footnote" color={colors.faint}>Star your priority muscles in Volume to get dose suggestions here.</T>}
        {advice.map(({ k, name, a }) => (
          <View key={k} style={{ gap: 2 }}>
            <Row style={{ justifyContent: 'space-between' }}><T v="label">{name}</T><T v="footnote" color={a.action === 'review' ? colors.cyan : a.action === 'hold' ? colors.lime : colors.faint}>{a.action === 'review' ? 'Review dose' : a.action === 'hold' ? 'Keep dose' : a.action === 'watch' ? 'Watch' : 'No advice'}</T></Row>
            <T v="footnote" color={colors.dim}>{a.text}</T>
          </View>
        ))}
        <View style={{ gap: 2 }}>
          <Row style={{ justifyContent: 'space-between' }}><T v="label">Food</T><T v="footnote" color={energy.proposal ? colors.cyan : colors.faint}>{energy.proposal ? `${energy.proposal.deltaKcal > 0 ? '+' : ''}${energy.proposal.deltaKcal} kcal suggested` : 'No change'}</T></Row>
          <T v="footnote" color={colors.dim}>{energy.text}</T>
        </View>
        <T v="footnote" color={colors.faint}>Suggestions only: nothing changes until you apply it yourself.</T>
      </Card>
      <Button kind="primary" icon="square.and.arrow.up" title="Export for your coach" onPress={() => router.push('/coach-export')} />
      <Button kind="secondary" icon="doc.badge.plus" title="Read a decision file" onPress={() => router.push('/decision')} />
      {energy.proposal && <Button kind="secondary" title="Review food targets" onPress={() => router.push('/target-review')} />}
    </Screen>
  );
}
