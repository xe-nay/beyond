// The days around today on Train, one tile a day, two weeks back and two ahead: what was done, what is
// planned (a workout, cardio, both), or rest. It opens on today; slide left for the days before. Tap a day
// to open it (the same day screen as the calendar). A plan's own name before "|" is left out on the tile.
import { useRouter } from 'expo-router';
import { useMemo, useRef } from 'react';
import { ScrollView, View } from 'react-native';

import { addDays } from '../domain/dates';
import { plannedFor } from '../schedule';
import { useStore } from '../store';
import { alpha, colors, radius, space, type } from '../theme';
import { Icon } from './Icon';
import { Box } from './Panel';
import { Press, Row, T } from './ui';

const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const W = 84;
const GAP = space.sm;
const BACK = 14;

/** "Batman Rolling | Chest & Back A" → "Chest & Back A": the plan's name is the same on every day. */
export const shortName = (name: string) => (name.includes(' | ') ? name.slice(name.lastIndexOf(' | ') + 3) : name);

export function PlanRibbon({ today, ahead = 14 }: { today: string; ahead?: number }) {
  const router = useRouter();
  const s = useStore();
  const list = useMemo(() => Array.from({ length: BACK + ahead }, (_, i) => {
    const date = addDays(today, i - BACK);
    const p = plannedFor(s, date, today);
    const strength = [...p.sessions.map((x) => x.name), ...(p.programDay ? [p.programDay.name] : [])];
    const cardio = p.cardio.map((c) => c.name ?? c.activity);
    const done = [...p.done.map((x) => x.name), ...p.cardioDone.map((c) => c.name ?? c.activity)];
    return { date, strength, cardio, done, past: date < today };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [s.sessions, s.cardio, s.programs, s.activeProgram, s.restDays, s.offDays, today, ahead]);
  const ref = useRef<ScrollView>(null);
  return (
    <ScrollView ref={ref} horizontal showsHorizontalScrollIndicator={false}
      onLayout={() => ref.current?.scrollTo({ x: BACK * (W + GAP), animated: false })}
      contentContainerStyle={{ gap: GAP, paddingHorizontal: space.lg }} style={{ marginHorizontal: -space.lg }}>
      {list.map((d) => {
        const day = new Date(`${d.date}T12:00:00`);
        // A past day shows what was done; a workout planned then and not done shows faint as missed.
        const name = d.done[0] ?? d.strength[0] ?? d.cardio[0];
        const missed = d.past && !d.done.length && !!(d.strength.length || d.cardio.length);
        const rest = !name;
        const isToday = d.date === today;
        return (
          <Press key={d.date} onPress={() => router.push(`/day/${d.date}`)}
            label={`${isToday ? 'Today' : day.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}: ${rest ? 'rest' : d.done.length ? `done, ${d.done.join(', ')}` : `${missed ? 'missed, ' : ''}${[...d.strength, ...d.cardio].join(', ')}`}`}
            style={{ width: W, height: 152, padding: 10, gap: 6, borderRadius: radius.lg, opacity: d.past && !isToday ? 0.7 : 1,
              backgroundColor: rest ? 'transparent' : colors.surface, borderWidth: isToday ? 1.5 : 0.5,
              borderColor: isToday ? colors.cyan : alpha('#FFFFFF', rest ? 0.06 : 0.1), borderStyle: rest && !isToday ? 'dashed' : 'solid' }}>
            <T v="caption" color={isToday ? colors.cyan : colors.faint}>{isToday ? 'Today' : WD[day.getDay()]}</T>
            <T style={[type.num, { fontSize: 22, lineHeight: 26, fontWeight: '700', color: rest ? colors.faint : colors.text }]}>{day.getDate()}</T>
            <Row gap={4} style={{ height: 20 }}>
              {d.done.length > 0 && <Mark icon="checkmark" color={colors.lime} />}
              {!d.done.length && d.strength.length > 0 && <Mark icon="dumbbell.fill" color={missed ? colors.faint : colors.cyan} />}
              {!d.done.length && d.cardio.length > 0 && <Mark icon="figure.run" color={missed ? colors.faint : colors.lime} />}
            </Row>
            <View style={{ flex: 1 }}>
              <T v="footnote" color={rest || missed ? colors.faint : colors.dim} numberOfLines={3} style={{ fontSize: 12, lineHeight: 15 }}>
                {rest ? 'Rest' : `${missed ? 'Missed · ' : ''}${shortName(name)}`}
              </T>
            </View>
          </Press>
        );
      })}
    </ScrollView>
  );
}

function Mark({ icon, color }: { icon: 'dumbbell.fill' | 'figure.run' | 'checkmark'; color: string }) {
  return (
    <Box style={{ width: 20, height: 20, borderRadius: radius.md, backgroundColor: alpha(color, 0.16), alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={icon} size={10} color={color} />
    </Box>
  );
}
