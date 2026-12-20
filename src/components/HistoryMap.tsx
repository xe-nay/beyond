// Training history as a map: one square a day, weeks as columns (Monday on top), each square as bright as
// the working sets done that day (cyan, one hue; cardio-only days ringed lime), and the weeks ahead with
// the planned workouts outlined. It slides sideways, opening on the current week in the middle; each month
// is named in full above its first week. Tap a day to see what was done (open it) or what is planned.
import { useRouter } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';

import { byId } from '../catalog';
import { REGION_NAMES, sessionMinutes, straight, volumeLoad } from '../domain/calc';
import { addDays } from '../domain/dates';
import { toDisplay } from '../domain/plates';
import { regionSets } from '../domain/taxonomy';
import type { CardioSession, Region, Session } from '../domain/types';
import { plannedFor } from '../schedule';
import { useStore } from '../store';
import { alpha, colors, plural, radius, space, type } from '../theme';
import { Icon } from './Icon';
import { shortName } from './PlanRibbon';
import { Press, Row, T } from './ui';

const CELL = 24;
const GAP = 4;
const MIN_BACK = 16; // weeks shown before this one, at least
const AHEAD = 8; // weeks shown after this one, with what is planned
const DAYS = ['M', '', 'W', '', 'F', '', 'S'];

/** Monday of the week of `date` (yyyy-mm-dd). */
const monday = (date: string) => addDays(date, -((new Date(`${date}T12:00:00`).getDay() + 6) % 7));
const weeksBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / (7 * 86400000));

export function HistoryMap({ sessions, cardio, today, unit }: { sessions: Session[]; cardio: CardioSession[]; today: string; unit: 'kg' | 'lb' }) {
  const router = useRouter();
  const s = useStore();
  const done = sessions.filter((x) => x.finishedAt);
  const latest = [...done].sort((a, b) => b.date.localeCompare(a.date))[0]?.date ?? null;
  const [sel, setSel] = useState<string | null>(latest);
  const ref = useRef<ScrollView>(null);
  const view = useRef(300);
  // The current week in the middle of the map.
  const centre = (animated: boolean) => ref.current?.scrollTo({ x: Math.max(0, (back + 0.5) * (CELL + GAP) - view.current / 2), animated });

  const first = [...done.map((x) => x.date), ...cardio.filter((c) => c.completed).map((c) => c.date)].sort()[0] ?? today;
  const thisWeek = monday(today);
  const back = Math.max(MIN_BACK, weeksBetween(monday(first), thisWeek));
  const start = addDays(thisWeek, -7 * back);
  const cols = Array.from({ length: back + 1 + AHEAD }, (_, c) => addDays(start, 7 * c));

  const setsOn = new Map<string, number>();
  for (const x of done) setsOn.set(x.date, (setsOn.get(x.date) ?? 0) + straight(x.sets).length);
  const cardioOn = new Set(cardio.filter((c) => c.completed).map((c) => c.date));
  // What is planned from tomorrow on (the program, imported workouts, cardio), for the weeks ahead.
  const planned = useMemo(() => {
    const out = new Map<string, { strength: string[]; cardio: string[] }>();
    for (let i = 1; i <= AHEAD * 7 + 6; i++) {
      const d = addDays(today, i);
      const p = plannedFor(s, d, today);
      const strength = [...p.sessions.map((x) => x.name), ...(p.programDay ? [p.programDay.name] : [])];
      const run = p.cardio.map((c) => c.name ?? c.activity);
      if (strength.length || run.length) out.set(d, { strength, cardio: run });
    }
    return out;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.sessions, s.cardio, s.programs, s.activeProgram, s.restDays, s.offDays, today]);

  // Four steps of brightness from the days with sets (quartiles), so one big day does not dim the rest.
  const all = [...setsOn.values()].filter((n) => n > 0).sort((a, b) => a - b);
  const q = (p: number) => all[Math.min(all.length - 1, Math.floor(p * all.length))] ?? 1;
  const level = (n: number) => (n <= 0 ? 0 : n <= q(0.25) ? 1 : n <= q(0.5) ? 2 : n <= q(0.75) ? 3 : 4);
  const fill = [alpha('#FFFFFF', 0.05), alpha(colors.cyan, 0.3), alpha(colors.cyan, 0.5), alpha(colors.cyan, 0.75), colors.cyan];

  // Each month named in full over the week it starts in.
  const months = cols.map((d, c) => {
    const m = new Date(`${addDays(d, 6)}T12:00:00`);
    const prev = c > 0 ? new Date(`${addDays(cols[c - 1], 6)}T12:00:00`) : null;
    return !prev || prev.getMonth() !== m.getMonth() ? m.toLocaleDateString(undefined, { month: 'long', ...(m.getMonth() === 0 || c === 0 ? { year: 'numeric' } : {}) }) : '';
  });
  const nowMonth = today.slice(0, 7);
  const monthDone = done.filter((x) => x.date.startsWith(nowMonth));
  const picked = sel ? done.filter((x) => x.date === sel) : [];
  const pickedCardio = sel ? cardio.filter((c) => c.completed && c.date === sel) : [];
  const pickedPlan = sel && sel > today ? planned.get(sel) : undefined;
  const nice = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  const step = CELL + GAP;

  return (
    <View style={{ gap: space.md }}>
      <Row style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
        <T v="footnote" color={colors.dim}>This month <T v="footnote" color={colors.text} style={type.num}>{plural(monthDone.length, 'workout')} · {plural(monthDone.reduce((n, x) => n + straight(x.sets).length, 0), 'set')}</T></T>
        <Press onPress={() => centre(true)} hitSlop={8} label="Back to this week">
          <T v="footnote" color={colors.cyan}>This week</T>
        </Press>
      </Row>

      <Row style={{ alignItems: 'flex-start' }}>
        <View style={{ width: 16, marginTop: 20, gap: GAP }}>
          {DAYS.map((d, i) => <T key={i} v="caption" color={colors.faint} style={{ height: CELL, fontSize: 10, lineHeight: CELL, letterSpacing: 0 }}>{d}</T>)}
        </View>
        <ScrollView ref={ref} horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1 }}
          onLayout={(e) => { view.current = e.nativeEvent.layout.width; centre(false); }}
          accessibilityLabel={`Training map: ${plural(done.length, 'workout')} logged, the weeks ahead with what is planned`}>
          <View>
            <View style={{ height: 20 }}>
              {months.map((m, c) => (m ? <T key={c} v="caption" color={m.toLowerCase().startsWith(new Date(`${today}T12:00:00`).toLocaleDateString(undefined, { month: 'long' }).toLowerCase()) ? colors.text : colors.faint} numberOfLines={1} style={{ position: 'absolute', left: c * step, width: 110, fontSize: 11, letterSpacing: 0.3 }}>{m}</T> : null))}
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
                    const plan = future ? planned.get(d) : undefined;
                    const tap = n > 0 || runOnly || !!plan;
                    return (
                      <Press key={d} disabled={!tap} haptic={false} onPress={() => setSel(d)} hitSlop={2}
                        label={`${nice(d)}: ${n ? plural(n, 'set') : runOnly ? 'cardio' : plan ? `planned, ${[...plan.strength, ...plan.cardio].join(', ')}` : future ? 'nothing planned' : 'rest'}`}
                        style={{ width: CELL, height: CELL, borderRadius: 5,
                          backgroundColor: future ? 'transparent' : fill[level(n)],
                          borderWidth: on ? 2 : plan ? 1.5 : runOnly ? 1.5 : d === today ? 1.5 : future ? 0.5 : 0,
                          borderStyle: plan && !on ? 'dashed' : 'solid',
                          borderColor: on ? colors.text : plan ? (plan.strength.length ? colors.cyan : colors.lime) : runOnly ? colors.lime : d === today ? colors.cyan : alpha('#FFFFFF', 0.06) }}><View /></Press>
                    );
                  })}
                </View>
              ))}
            </Row>
          </View>
        </ScrollView>
      </Row>
      <Row gap={4} style={{ justifyContent: 'flex-end', flexWrap: 'wrap' }}>
        <T v="caption" color={colors.faint} style={{ fontSize: 10, letterSpacing: 0, textTransform: 'none' }}>Fewer sets</T>
        {fill.map((f, i) => <View key={i} style={{ width: 10, height: 10, borderRadius: 2, backgroundColor: f }} />)}
        <T v="caption" color={colors.faint} style={{ fontSize: 10, letterSpacing: 0, textTransform: 'none' }}>More</T>
        <View style={{ width: 10, height: 10, borderRadius: 2, borderWidth: 1.5, borderColor: colors.lime, marginLeft: 6 }} />
        <T v="caption" color={colors.faint} style={{ fontSize: 10, letterSpacing: 0, textTransform: 'none' }}>Cardio</T>
        <View style={{ width: 10, height: 10, borderRadius: 2, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.cyan, marginLeft: 6 }} />
        <T v="caption" color={colors.faint} style={{ fontSize: 10, letterSpacing: 0, textTransform: 'none' }}>Planned</T>
      </Row>

      {picked.map((x) => <DayWorkout key={x.id} x={x} unit={unit} onOpen={() => router.push(`/session/${x.id}`)} />)}
      {pickedCardio.map((c) => (
        <Press key={c.id} onPress={() => router.push(`/day/${c.date}`)} label={`Open ${nice(c.date)}`} style={{ padding: space.md, gap: 4, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 0.5, borderColor: alpha(colors.lime, 0.35) }}>
          <T v="caption" color={colors.faint}>{nice(c.date)}</T>
          <Row gap={6}><Icon name="figure.run" size={14} color={colors.lime} /><T v="headline" style={{ flex: 1 }} numberOfLines={1}>{c.name ?? c.activity}</T><T v="footnote" color={colors.dim} style={type.num}>{c.minutes} min</T></Row>
        </Press>
      ))}
      {pickedPlan && sel && (
        <Press onPress={() => router.push(`/day/${sel}`)} label={`Open ${nice(sel)}`} style={{ padding: space.md, gap: 4, borderRadius: radius.lg, borderWidth: 1, borderStyle: 'dashed', borderColor: alpha(colors.cyan, 0.5) }}>
          <Row>
            <T v="caption" color={colors.faint} style={{ flex: 1 }}>Planned · {nice(sel)}</T>
            <Icon name="chevron.right" size={13} color={colors.faint} />
          </Row>
          {[...pickedPlan.strength.map((n) => ['dumbbell.fill', n, colors.cyan] as const), ...pickedPlan.cardio.map((n) => ['figure.run', n, colors.lime] as const)].map(([icon, n, c], i) => (
            <Row key={i} gap={6}><Icon name={icon} size={14} color={c} /><T v="headline" style={{ flex: 1 }} numberOfLines={1}>{shortName(n)}</T></Row>
          ))}
        </Press>
      )}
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
