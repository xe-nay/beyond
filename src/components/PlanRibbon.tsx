// The next two weeks on Train, one tile a day: what is planned (a workout, cardio, both), what is already
// done, or rest. Tap a day to open it (the same day screen as the calendar).
import { useRouter } from 'expo-router';
import { ScrollView, View } from 'react-native';

import { addDays } from '../domain/dates';
import { plannedFor } from '../schedule';
import { useStore } from '../store';
import { alpha, colors, radius, space, type } from '../theme';
import { Icon } from './Icon';
import { Press, Row, T } from './ui';

const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function PlanRibbon({ today, days = 14 }: { today: string; days?: number }) {
  const router = useRouter();
  const s = useStore();
  const list = Array.from({ length: days }, (_, i) => {
    const date = addDays(today, i);
    const p = plannedFor(s, date, today);
    const strength = [...p.sessions.map((x) => x.name), ...(p.programDay ? [p.programDay.name] : [])];
    const cardio = p.cardio.map((c) => c.name ?? c.activity);
    const done = [...p.done.map((x) => x.name), ...p.cardioDone.map((c) => c.name ?? c.activity)];
    return { date, strength, cardio, done };
  });
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm, paddingHorizontal: space.lg }} style={{ marginHorizontal: -space.lg }}>
      {list.map((d, i) => {
        const day = new Date(`${d.date}T12:00:00`);
        const name = d.strength[0] ?? d.cardio[0] ?? d.done[0];
        const rest = !name;
        const isToday = i === 0;
        return (
          <Press key={d.date} onPress={() => router.push(`/day/${d.date}`)}
            label={`${isToday ? 'Today' : day.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}: ${rest ? 'rest' : [...d.strength, ...d.cardio].join(', ') || `done, ${d.done.join(', ')}`}`}
            style={{ width: 78, height: 136, padding: 10, gap: 6, borderRadius: radius.lg, backgroundColor: rest ? 'transparent' : colors.surface, borderWidth: isToday ? 1.5 : 0.5, borderColor: isToday ? colors.cyan : alpha('#FFFFFF', rest ? 0.06 : 0.1), borderStyle: rest && !isToday ? 'dashed' : 'solid' }}>
            <T v="caption" color={isToday ? colors.cyan : colors.faint}>{isToday ? 'Today' : WD[day.getDay()]}</T>
            <T style={[type.num, { fontSize: 22, fontWeight: '700', color: rest ? colors.faint : colors.text }]}>{day.getDate()}</T>
            <Row gap={4}>
              {d.strength.length > 0 && <Mark icon="dumbbell.fill" color={colors.cyan} />}
              {d.cardio.length > 0 && <Mark icon="figure.run" color={colors.lime} />}
              {d.done.length > 0 && <Mark icon="checkmark" color={colors.lime} />}
            </Row>
            <T v="footnote" color={rest ? colors.faint : colors.dim} numberOfLines={3} style={{ fontSize: 12, lineHeight: 15 }}>{rest ? 'Rest' : name}</T>
          </Press>
        );
      })}
    </ScrollView>
  );
}

function Mark({ icon, color }: { icon: 'dumbbell.fill' | 'figure.run' | 'checkmark'; color: string }) {
  return (
    <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: alpha(color, 0.16), alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={icon} size={10} color={color} />
    </View>
  );
}
