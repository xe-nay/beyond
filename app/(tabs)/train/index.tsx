import { useRouter } from 'expo-router';
import { View } from 'react-native';

import { exercise } from '../../../src/catalog';
import { Icon, type IconName } from '../../../src/components/Icon';
import { Button, Card, Empty, Press, Row, Screen, Section, T } from '../../../src/components/ui';
import { straight, volumeLoad } from '../../../src/domain/calc';
import { toDisplay } from '../../../src/domain/plates';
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
  const history = s.sessions.filter((x) => x.finishedAt).sort((a, b) => b.finishedAt!.localeCompare(a.finishedAt!));
  const now = today();
  const plan = planActive(s, now) ? importedUntil(s) : null;
  // Workouts and cardio planned from today on, in date order.
  const planned = [
    ...s.sessions.filter((x) => !x.finishedAt && !x.startedAt && x.date >= now).map((x) => ({ kind: 'strength' as const, id: x.id, date: x.date, name: x.name, detail: plural(x.plan.length, 'exercise') })),
    ...s.cardio.filter((c) => !c.completed && c.plan && c.date >= now).map((c) => ({ kind: 'cardio' as const, id: c.id, date: c.date, name: c.name ?? c.activity, detail: formatClock(totalSeconds(c.plan!)) + (c.plan!.rounds > 1 ? ` · ${c.plan!.rounds} rounds` : '') })),
  ].sort((a, b) => a.date.localeCompare(b.date) || a.kind.localeCompare(b.kind));
  // Show the whole plan while one is running, otherwise the next few.
  const shown = plan ? planned.slice(0, 30) : planned.slice(0, 8);
  const start = (input: Parameters<typeof s.startSession>[0]) => {
    s.startSession(input);
    router.push('/workout');
  };

  return (
    <Screen>
      <Row gap={space.sm}>
        <Action icon="play.fill" label="Start" onPress={() => start({ empty: true })} tint />
        <Action icon="figure.run" label="Cardio" onPress={() => router.push('/cardio')} />
        <Action icon="list.bullet" label="Library" onPress={() => router.push('/library')} />
        <Action icon="square.and.arrow.down" label="Import" onPress={() => router.push('/import')} />
      </Row>

      {plan ? (
        // An imported plan is running: it is the program, so the template stays out of the way.
        <Section title="Your plan" action={<Press onPress={() => router.push('/templates')}><T v="label" color={colors.cyan}>Programs</T></Press>}>
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
            <View style={{ width: 44, height: 44, borderRadius: radius.md, backgroundColor: alpha(colors.lime, 0.14), alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="calendar" size={18} color={colors.lime} />
            </View>
            <View style={{ flex: 1 }}>
              <T v="headline">Planned until {dayLabel(plan)}</T>
              <T v="label" color={colors.dim}>{plural(planned.filter((x) => x.kind === 'strength').length, 'workout')} · {plural(planned.filter((x) => x.kind === 'cardio').length, 'cardio session')} to go</T>
            </View>
          </Card>
          {/* Weeks with their own sets, effort and deload; and the machines the weights come from. */}
          <Row gap={space.xl} style={{ justifyContent: 'center', paddingTop: space.xs }}>
            <Press onPress={() => router.push('/blocks')} hitSlop={10} label="Training blocks"><Row gap={6}><Icon name="calendar.badge.clock" size={13} color={colors.cyan} /><T v="label" color={colors.cyan}>Training blocks</T></Row></Press>
            <Press onPress={() => router.push('/equipment')} hitSlop={10} label="Machines and equipment"><Row gap={6}><Icon name="gearshape" size={13} color={colors.cyan} /><T v="label" color={colors.cyan}>Machines</T></Row></Press>
          </Row>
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
                <View style={{ width: 44, height: 44, borderRadius: radius.md, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' }}>
                  <T v="caption" color={colors.cyan}>{WD[d.weekday]}</T>
                </View>
                <View style={{ flex: 1 }}>
                  <T v="headline">{d.name}</T>
                  <T v="label" color={colors.dim} numberOfLines={1}>{d.exercises.map((x) => exercise(x.exerciseId)?.name).join(' · ')}</T>
                </View>
                <Press onPress={() => start({ dayId: d.id })} label={`Start ${d.name}`} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: alpha(colors.cyan, 0.15), alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="play.fill" size={14} color={colors.cyan} />
                </Press>
              </Row>
            ))}
          </Card>
        ) : (
          <Card><Empty icon="dumbbell.fill" title="No program" action={<Button small title="Pick a template" onPress={() => router.push('/templates')} />} /></Card>
        )}
      </Section>
      )}

      {planned.length > 0 && (
        <Section title="Planned">
          {shown.map((x) => (
            <Card key={x.id} onPress={() => router.push(`/day/${x.date}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
              <View style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: alpha(x.kind === 'cardio' ? colors.lime : colors.cyan, 0.14) }}>
                <Icon name={x.kind === 'cardio' ? 'figure.run' : 'dumbbell.fill'} size={15} color={x.kind === 'cardio' ? colors.lime : colors.cyan} />
              </View>
              <View style={{ flex: 1 }}>
                <T v="headline" numberOfLines={1}>{x.name}</T>
                <T v="label" color={colors.dim}>{x.date === now ? 'Today' : new Date(`${x.date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })} · {x.detail}</T>
              </View>
              {x.date === now && x.kind === 'strength' ? (
                <Press onPress={() => start({ sessionId: x.id })} hitSlop={8}><Icon name="play.fill" size={16} color={colors.cyan} /></Press>
              ) : <Icon name="chevron.right" size={14} color={colors.faint} />}
            </Card>
          ))}
        </Section>
      )}

      <Section title="History">
        {history.length ? history.slice(0, 20).map((x) => (
          <Card key={x.id} onPress={() => router.push(`/session/${x.id}`)} style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View style={{ flex: 1, gap: 2 }}>
              <T v="headline">{x.name}</T>
              <T v="label" color={colors.dim}>
                {new Date(`${x.date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })} · {plural(straight(x.sets).length, 'set')} · {Math.round(toDisplay(volumeLoad(x.sets), s.profile.unit)).toLocaleString()} {s.profile.unit}
              </T>
            </View>
            <Icon name="chevron.right" size={14} color={colors.faint} />
          </Card>
        )) : <T v="label" color={colors.faint} style={{ paddingHorizontal: 4 }}>Finished workouts appear here.</T>}
      </Section>
    </Screen>
  );
}

function Action({ icon, label, onPress, tint }: { icon: IconName; label: string; onPress: () => void; tint?: boolean }) {
  return (
    <Press onPress={onPress} style={{ flex: 1, aspectRatio: 0.95, borderRadius: radius.lg, padding: space.md, justifyContent: 'space-between', backgroundColor: tint ? colors.cyan : colors.surface, borderWidth: 0.5, borderColor: colors.hairline }}>
      <Icon name={icon} size={20} color={tint ? colors.black : colors.cyan} />
      <T v="footnote" numberOfLines={1} color={tint ? colors.black : colors.text} style={{ fontWeight: '600' }}>{label}</T>
    </Press>
  );
}
