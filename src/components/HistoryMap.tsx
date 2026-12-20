// Training history as a map: one square a day, weeks as columns (Monday on top), each square as bright as
// the working sets done that day (cyan, one hue; cardio-only days ringed lime). Tap a day to see what was
// done and open it; the arrows move back and forward by the map's width. No score, only what was logged.
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { byId } from '../catalog';
import { REGION_NAMES, sessionMinutes, straight, volumeLoad } from '../domain/calc';
import { addDays } from '../domain/dates';
import { toDisplay } from '../domain/plates';
import { regionSets } from '../domain/taxonomy';
import type { CardioSession, Region, Session } from '../domain/types';
import { alpha, colors, plural, radius, space, type } from '../theme';
import { Icon } from './Icon';
import { Press, Row, T } from './ui';

const WEEKS = 17;
const GAP = 3;
const DAYS = ['M', '', 'W', '', 'F', '', 'S'];

/** Monday of the week of `date` (yyyy-mm-dd). */
const monday = (date: string) => addDays(date, -((new Date(`${date}T12:00:00`).getDay() + 6) % 7));

export function HistoryMap({ sessions, cardio, today, unit }: { sessions: Session[]; cardio: CardioSession[]; today: string; unit: 'kg' | 'lb' }) {
  const router = useRouter();
  const done = sessions.filter((x) => x.finishedAt);
  const [w, setW] = useState(0);
  const [page, setPage] = useState(0);
  const latest = [...done].sort((a, b) => b.date.localeCompare(a.date))[0]?.date ?? null;
  const [sel, setSel] = useState<string | null>(latest);

  const end = addDays(monday(today), -7 * WEEKS * page); // the Monday of the last column
  const start = addDays(end, -7 * (WEEKS - 1));
  const setsOn = new Map<string, number>();
  for (const x of done) setsOn.set(x.date, (setsOn.get(x.date) ?? 0) + straight(x.sets).length);
  const cardioOn = new Set(cardio.filter((c) => c.completed).map((c) => c.date));
  // Four steps of brightness from the days with sets (quartiles), so one big day does not dim the rest.
  const all = [...setsOn.values()].filter((n) => n > 0).sort((a, b) => a - b);
  const q = (p: number) => all[Math.min(all.length - 1, Math.floor(p * all.length))] ?? 1;
  const level = (n: number) => (n <= 0 ? 0 : n <= q(0.25) ? 1 : n <= q(0.5) ? 2 : n <= q(0.75) ? 3 : 4);
  const fill = [alpha('#FFFFFF', 0.05), alpha(colors.cyan, 0.3), alpha(colors.cyan, 0.5), alpha(colors.cyan, 0.75), colors.cyan];

  const cell = w ? Math.floor((w - 16 - GAP * (WEEKS - 1)) / WEEKS) : 0;
  const cols = Array.from({ length: WEEKS }, (_, c) => addDays(start, 7 * c));
  const monthAt = cols.map((d, c) => (c === 0 || new Date(`${d}T12:00:00`).getMonth() !== new Date(`${cols[c - 1]}T12:00:00`).getMonth() ? new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { month: 'short' }) : ''));
  const span = `${new Date(`${start}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} – ${new Date(`${addDays(end, 6) > today ? today : addDays(end, 6)}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
  const shown = done.filter((x) => x.date >= start && x.date <= addDays(end, 6));
  const picked = sel ? done.filter((x) => x.date === sel) : [];
  const pickedCardio = sel ? cardio.filter((c) => c.completed && c.date === sel) : [];
  // Nothing logged before the first column: no paging further back.
  const first = [...done.map((x) => x.date), ...cardio.filter((c) => c.completed).map((c) => c.date)].sort()[0] ?? today;
  const nice = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });

  return (
    <View style={{ gap: space.md }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Press onPress={() => setPage(page + 1)} disabled={start <= first} hitSlop={10} label="Earlier weeks"><Icon name="chevron.left" size={14} color={start <= first ? colors.faint : colors.cyan} /></Press>
        <View style={{ alignItems: 'center' }}>
          <T v="footnote" color={colors.text} style={type.num}>{span}</T>
          <T v="caption" color={colors.faint} style={{ textTransform: 'none', letterSpacing: 0 }}>{plural(shown.length, 'workout')} · {plural(shown.reduce((n, x) => n + straight(x.sets).length, 0), 'set')}</T>
        </View>
        <Press onPress={() => setPage(Math.max(0, page - 1))} disabled={page === 0} hitSlop={10} label="Later weeks"><Icon name="chevron.right" size={14} color={page === 0 ? colors.faint : colors.cyan} /></Press>
      </Row>

      <View onLayout={(e) => setW(e.nativeEvent.layout.width)} accessibilityLabel={`Training map, ${span}: ${shown.length} workouts`}>
        {cell > 0 && (
          <>
            <Row gap={GAP} style={{ marginLeft: 16, height: 14 }}>
              {monthAt.map((m, c) => <T key={c} v="caption" color={colors.faint} numberOfLines={1} style={{ width: cell, fontSize: 10, letterSpacing: 0, overflow: 'visible' }}>{m}</T>)}
            </Row>
            <Row style={{ alignItems: 'flex-start' }}>
              <View style={{ width: 16, gap: GAP }}>
                {DAYS.map((d, i) => <T key={i} v="caption" color={colors.faint} style={{ height: cell, fontSize: 9, lineHeight: cell, letterSpacing: 0 }}>{d}</T>)}
              </View>
              <Row gap={GAP} style={{ alignItems: 'flex-start' }}>
                {cols.map((c0) => (
                  <View key={c0} style={{ gap: GAP }}>
                    {Array.from({ length: 7 }, (_, r) => {
                      const d = addDays(c0, r);
                      const future = d > today;
                      const n = setsOn.get(d) ?? 0;
                      const on = sel === d;
                      const runOnly = !n && cardioOn.has(d);
                      return (
                        <Press key={d} disabled={future || (!n && !runOnly)} haptic={false} onPress={() => setSel(d)} hitSlop={1}
                          label={`${nice(d)}: ${n ? plural(n, 'set') : runOnly ? 'cardio' : 'rest'}`}
                          style={{ width: cell, height: cell, borderRadius: 3, backgroundColor: future ? 'transparent' : fill[level(n)], borderWidth: on ? 2 : runOnly ? 1.5 : d === today ? 1 : 0, borderColor: on ? colors.text : runOnly ? colors.lime : alpha(colors.cyan, 0.6) }}><View /></Press>
                      );
                    })}
                  </View>
                ))}
              </Row>
            </Row>
            <Row gap={4} style={{ justifyContent: 'flex-end', marginTop: space.sm }}>
              <T v="caption" color={colors.faint} style={{ fontSize: 10, letterSpacing: 0, textTransform: 'none' }}>Fewer sets</T>
              {fill.map((f, i) => <View key={i} style={{ width: 10, height: 10, borderRadius: 2, backgroundColor: f }} />)}
              <T v="caption" color={colors.faint} style={{ fontSize: 10, letterSpacing: 0, textTransform: 'none' }}>More</T>
              <View style={{ width: 10, height: 10, borderRadius: 2, borderWidth: 1.5, borderColor: colors.lime, marginLeft: 6 }} />
              <T v="caption" color={colors.faint} style={{ fontSize: 10, letterSpacing: 0, textTransform: 'none' }}>Cardio</T>
            </Row>
          </>
        )}
      </View>

      {picked.map((x) => <DayWorkout key={x.id} x={x} unit={unit} onOpen={() => router.push(`/session/${x.id}`)} />)}
      {pickedCardio.map((c) => (
        <Press key={c.id} onPress={() => router.push(`/day/${c.date}`)} label={`Open ${nice(c.date)}`} style={{ padding: space.md, gap: 4, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 0.5, borderColor: alpha(colors.lime, 0.35) }}>
          <T v="caption" color={colors.faint}>{nice(c.date)}</T>
          <Row gap={6}><Icon name="figure.run" size={14} color={colors.lime} /><T v="headline" style={{ flex: 1 }} numberOfLines={1}>{c.name ?? c.activity}</T><T v="footnote" color={colors.dim} style={type.num}>{c.minutes} min</T></Row>
        </Press>
      ))}
      {!done.length && <T v="footnote" color={colors.faint}>Finished workouts light up the map.</T>}
    </View>
  );
}

/** The workout of the day picked: name, date, time, sets, volume, the muscles it worked most; tap to open. */
function DayWorkout({ x, unit, onOpen }: { x: Session; unit: 'kg' | 'lb'; onOpen: () => void }) {
  const minutes = sessionMinutes(x);
  const top = (Object.entries(regionSets([x], byId)) as [Region, number][]).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).slice(0, 3);
  return (
    <Press onPress={onOpen} label={`Open ${x.name}`} style={{ padding: space.md, gap: 6, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 0.5, borderColor: alpha(colors.cyan, 0.3) }}>
      <Row>
        <View style={{ flex: 1 }}>
          <T v="caption" color={colors.faint}>{new Date(`${x.date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })}</T>
          <T v="headline" numberOfLines={1}>{x.name}</T>
        </View>
        <Icon name="chevron.right" size={13} color={colors.faint} />
      </Row>
      <T v="footnote" color={colors.dim} style={type.num}>
        {[minutes ? `${Math.round(minutes)} min` : null, plural(straight(x.sets).length, 'set'), `${Math.round(toDisplay(volumeLoad(x.sets), unit)).toLocaleString()} ${unit}`].filter(Boolean).join(' · ')}
      </T>
      {top.length > 0 && <T v="footnote" color={colors.faint} numberOfLines={1}>{top.map(([r]) => REGION_NAMES[r]).join(' · ')}</T>}
    </Press>
  );
}
