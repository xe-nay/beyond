import { useRouter } from 'expo-router';
import { View } from 'react-native';

import { exercise } from '../../../src/catalog';
import { Hero } from '../../../src/components/Hero';
import { Icon, type IconName } from '../../../src/components/Icon';
import { HistoryMap } from '../../../src/components/HistoryMap';
import { PlanRibbon } from '../../../src/components/PlanRibbon';
import { Box, type Side } from '../../../src/components/Panel';
import { Button, Card, Empty, Press, Row, Shortcut, Screen, Section, T } from '../../../src/components/ui';
import { formatClock, totalSeconds } from '../../../src/domain/intervals';
import { dayLabel } from '../../../src/meals';
import { importedUntil, planActive } from '../../../src/schedule';
import { activeProgram, today, useStore } from '../../../src/store';
import { alpha, colors, plural, radius, space } from '../../../src/theme';

const WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export default function Train() {
  const router = useRouter();
  const s = useStore();
  const program = activeProgram(s);
  const now = today();
  const plan = planActive(s, now) ? importedUntil(s) : null;
  // Workouts and cardio planned from today on, in date order.
  const planned = [
    ...s.sessions.filter((x) => !x.finishedAt && !x.startedAt && x.date >= now).map((x) => ({ kind: 'strength' as const, id: x.id, date: x.date, name: x.name, detail: plural(x.plan.length, 'exercise') })),
    ...s.cardio.filter((c) => !c.completed && c.plan && c.date >= now).map((c) => ({ kind: 'cardio' as const, id: c.id, date: c.date, name: c.name ?? c.activity, detail: formatClock(totalSeconds(c.plan!)) + (c.plan!.rounds > 1 ? ` · ${c.plan!.rounds} rounds` : '') })),
  ].sort((a, b) => a.date.localeCompare(b.date) || a.kind.localeCompare(b.kind));
  const start = (input: Parameters<typeof s.startSession>[0]) => {
    s.startSession(input);
    router.push('/workout');
  };

  return (
    <Screen bleed>
      <Hero title="Train" pose="bar" />
      <Row gap={space.sm}>
        <Action side="left" icon="play.fill" label="Start" onPress={() => start({ empty: true })} tint />
        <Action side="middle" icon="figure.run" label="Cardio" onPress={() => router.push('/cardio')} />
        <Action side="middle" icon="list.bullet" label="Library" onPress={() => router.push('/library')} />
        <Action side="right" icon="square.and.arrow.down" label="Import" onPress={() => router.push('/import')} />
      </Row>

      {plan ? (
        // An imported plan is running: it is the program, so the template stays out of the way.
        <Section title="Your plan" action={<Press onPress={() => router.push('/templates')}><T v="label" color={colors.cyan}>Programs</T></Press>}>
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
            <Box style={{ width: 44, height: 44, borderRadius: radius.md, backgroundColor: alpha(colors.lime, 0.14), alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="calendar" size={18} color={colors.lime} />
            </Box>
            <View style={{ flex: 1 }}>
              <T v="headline">Planned until {dayLabel(plan)}</T>
              <T v="label" color={colors.dim}>{plural(planned.filter((x) => x.kind === 'strength').length, 'workout')} · {plural(planned.filter((x) => x.kind === 'cardio').length, 'cardio session')} to go</T>
            </View>
          </Card>
        </Section>
      ) : (
      <Section title="Program" action={<Press onPress={() => router.push('/templates')}><T v="label" color={colors.cyan}>Change</T></Press>}>
        {program ? (
          <Card style={{ padding: 0, gap: 0 }}>
            <Press onPress={() => router.push('/program')}>
              <Row style={{ padding: space.lg, justifyContent: 'space-between' }}>
                <View>
                  <T v="title">{program.name}</T>
                  <T v="label" color={colors.dim}>{program.days.length} days a week</T>
                </View>
                <Icon name="chevron.right" size={14} color={colors.faint} />
              </Row>
            </Press>
            {program.days.map((d) => (
              <Row key={d.id} style={{ paddingHorizontal: space.lg, paddingVertical: space.md, borderTopWidth: 0.5, borderTopColor: colors.hairline }}>
                <Box style={{ width: 44, height: 44, borderRadius: radius.md, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' }}>
                  <T v="caption" color={colors.cyan}>{WD[d.weekday]}</T>
                </Box>
                <View style={{ flex: 1 }}>
                  <T v="headline">{d.name}</T>
                  <T v="label" color={colors.dim} numberOfLines={1}>{d.exercises.map((x) => exercise(x.exerciseId)?.name).join(' · ')}</T>
                </View>
                <Press onPress={() => start({ dayId: d.id })} label={`Start ${d.name}`} style={{ width: 40, height: 40, borderRadius: radius.md, backgroundColor: alpha(colors.cyan, 0.15), alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="play.fill" size={14} color={colors.cyan} />
                </Press>
              </Row>
            ))}
          </Card>
        ) : (
          <Card><Empty title="No program" action={<Button small title="Pick a template" onPress={() => router.push('/templates')} />} /></Card>
        )}
      </Section>
      )}

      {/* Weeks with their own sets, effort and deload; the machines the weights come from, each with its exercises. */}
      <Row gap={space.sm}>
        <Shortcut side="left" icon="calendar.badge.clock" title="Blocks" sub="Weeks, deload" onPress={() => router.push('/blocks')} />
        <Shortcut side="right" icon="gearshape" title="Machines" sub={s.equipmentProfiles.length ? plural(s.equipmentProfiles.length, 'machine') : 'Weights, settings'} onPress={() => router.push('/equipment')} />
      </Row>

      <Section title="Next two weeks" action={<Press onPress={() => router.push({ pathname: '/plan-day', params: { date: now } })}><T v="label" color={colors.cyan}>Plan a day</T></Press>}>
        <PlanRibbon today={now} />
      </Section>

      <Section title="History">
        <HistoryMap sessions={s.sessions} cardio={s.cardio} today={now} unit={s.profile.unit} />
      </Section>
    </Screen>
  );
}

function Action({ icon, label, onPress, tint, side }: { side: Side; icon: IconName; label: string; onPress: () => void; tint?: boolean }) {
  return (
    <Press onPress={onPress} side={side} style={{ flex: 1, aspectRatio: 0.95, borderRadius: radius.lg, padding: space.md, justifyContent: 'space-between', backgroundColor: tint ? colors.cyan : colors.surface, borderWidth: 0.5, borderColor: colors.hairline }}>
      <Icon name={icon} size={20} color={tint ? colors.black : colors.cyan} />
      <T v="footnote" numberOfLines={1} color={tint ? colors.black : colors.text} style={{ fontWeight: '600' }}>{label}</T>
    </Press>
  );
}
