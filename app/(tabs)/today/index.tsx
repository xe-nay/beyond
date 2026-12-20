import { Stack, useRouter } from 'expo-router';
import { useState } from 'react';
import { GestureDetector } from 'react-native-gesture-handler';
import Animated from 'react-native-reanimated';
import { View } from 'react-native';

import { exercise, loadKind } from '../../../src/catalog';
import { profileOf } from '../../../src/domain/equipment';
import { CardioPlanCard } from '../../../src/components/CardioPlanCard';
import { DayDetail, longDate, relative } from '../../../src/components/DayDetail';
import { Bell } from '../../../src/components/Bell';
import { shortDate } from '../../../src/components/DayFlash';
import { DoneCardioCard } from '../../../src/components/DoneCards';
import { DoneWorkoutCard, Head, PlanCard, Shell } from '../../../src/components/WorkoutCard';
import { FuelCard, ReadyButton } from '../../../src/components/DayPulse';
import { Icon, type IconName } from '../../../src/components/Icon';
import { WeekCalendar } from '../../../src/components/WeekCalendar';
import { Button, Card, Press, Row, Screen, T } from '../../../src/components/ui';
import { nextCheck } from '../../../src/domain/bodyStudio';
import { missedSessions, undoable } from '../../../src/domain/reschedule';
import { dayLabel } from '../../../src/meals';
import { fatigueReport, startFor, weekStart, straight } from '../../../src/domain/calc';
import { readiness } from '../../../src/domain/readiness';
import { confirmRemove } from '../../../src/confirm';
import { missedProgramDays, plannedFor } from '../../../src/schedule';
import { eatenOn, today, useStore } from '../../../src/store';
import { alpha, colors, plural, radius, space } from '../../../src/theme';
import { useDaySwipe } from '../../../src/useDaySwipe';

export default function Today() {
  const router = useRouter();
  const s = useStore();
  const date = today();
  const bodyDue = nextCheck(s.bodyPrefs.reminder, s.body, date) === date;
  // Stored workouts whose day passed, and program workouts that did (written down when opened).
  const missedNow = [...missedSessions(s.sessions, date).map((m) => ({ key: m.id, name: m.name, date: m.date, open: () => m.id })),
    ...missedProgramDays(s, date).map((d) => ({ key: `${d.dayId}-${d.date}`, name: d.name, date: d.date, open: () => s.holdProgramDay(d.date, d.dayId) }))]
    .sort((a, b) => a.date.localeCompare(b.date));
  // The day shown: today, or one picked in the calendar or reached by swiping.
  const [sel, setSel] = useState(date);
  const step = (n: 1 | -1) => setSel((d) => { const x = new Date(`${d}T12:00:00`); x.setDate(x.getDate() + n); return today(x); });
  const { gesture: swipe, style: slide } = useDaySwipe(step);
  const done = s.sessions.filter((x) => x.finishedAt);
  const open = s.sessions.find((x) => x.id === s.activeSession && !x.finishedAt);

  // Only today: what is planned for today, or what was done today. Other days live in the calendar.
  const plan = plannedFor(s, date, date);
  const planned = plan.sessions[0];
  const todays = planned ? { name: planned.name, exercises: planned.plan, label: 'Planned today' } : plan.programDay ? { name: plan.programDay.name, exercises: plan.programDay.exercises, label: 'Today' } : null;
  const monday = weekStart();
  const eaten = eatenOn(s, date);
  const fatigue = fatigueReport(done, s.checks);
  // Today's check-in as it was answered (domain/readiness.ts), shown on the card instead of a fixed word.
  const ready = readiness(s.checks, done, date);
  const checkedIn = s.checks.some((c) => c.date === date);
  // The same start weight as the workout screen (calc.startFor): the equipment's steps and machine profile.
  const first = todays?.exercises[0];
  const advice = first ? startFor(done, first, { kind: loadKind(exercise(first.exerciseId)), unit: s.profile.unit, ...profileOf(first.exerciseId, s.profileUse, s.equipmentProfiles), place: 0 }).advice : null;
  const cardioWeek = s.cardio.filter((c) => c.completed && Date.parse(c.date) >= monday.getTime()).reduce((n, c) => n + c.minutes, 0);
  const cardioToday = plan.cardio[0];
  const doneToday = plan.done;

  return (
    <View style={{ flex: 1 }}>
    <Screen>
        <Stack.Screen options={{ title: sel === date ? 'Today' : shortDate(sel), headerRight: () => <Bell /> }} />
        {/* The greeting, readiness as a small button beside it (details on its own screen), then the fuel. */}
        <Row style={{ marginTop: -space.sm, justifyContent: 'space-between' }}>
          <T v="title" color={colors.dim} style={{ fontWeight: '500', flexShrink: 1 }} numberOfLines={1}>
            {greeting()}{s.profile.name ? `, ${s.profile.name}` : ''}
          </T>
          <ReadyButton ready={ready} status={fatigue.status} checkedIn={checkedIn} onPress={() => router.push('/readiness')} />
        </Row>
        <FuelCard kcal={eaten.kcal} kcalGoal={s.targets.kcal} onPress={() => router.navigate('/(tabs)/food')}
          macros={{ protein: eaten.protein, carbs: eaten.carbs, fat: eaten.fat, goals: s.targets }} />

        <WeekCalendar selected={sel} onSelect={setSel} />

        {/* Swipe sideways for the day before or after; every day shows in full right here. */}
        <GestureDetector gesture={swipe}>
        <Animated.View style={[{ gap: space.lg }, slide]}>
        {sel !== date ? (
          <>
            <View style={{ gap: 2 }}>
              <T v="caption" color={colors.amber}>{relative(sel, date)}</T>
              <T v="title">{longDate(sel)}</T>
            </View>
            <DayDetail date={sel} />
          </>
        ) : (
        <>

        {/* Today's training: under way, done (with Completed instead of Start), then still planned */}
        {open && (
          <Shell>
            <Head label="● In progress" title={open.name} sub={`${plural(straight(open.sets).length, 'set')} logged so far`} tint={colors.cyan} />
            <Button title="Resume" icon="play.fill" onPress={() => router.push('/workout')} />
          </Shell>
        )}
        {doneToday.map((x) => <DoneWorkoutCard key={x.id} x={x} />)}
        {plan.cardioDone.map((c) => <DoneCardioCard key={c.id} c={c} />)}
        {todays && !open && (
          <PlanCard title={todays.name} label={todays.label} plan={todays.exercises} notes={planned?.notes} unit={s.profile.unit} onStart={() => {
            s.startSession(planned ? { sessionId: planned.id } : { dayId: plan.programDay!.id });
            router.push('/workout');
          }}
          coach={advice && !doneToday.length ? `${exercise(todays.exercises[0].exerciseId)?.name}: ${advice.title}` : undefined}
          removeLabel={planned ? 'Remove' : 'Skip today'}
          onRemove={() => (planned
            ? confirmRemove(`Remove ${planned.name}?`, 'It is taken off today. Your logged workouts are not touched.', 'Remove', () => s.removePlanned(planned.id))
            : confirmRemove(`Skip ${todays.name}?`, 'Today becomes a day off. The program itself does not change.', 'Skip', () => s.setOffDay(date, true)))} />
        )}
        {!open && !todays && !doneToday.length && !plan.cardioDone.length && !cardioToday && (!plan.program && !s.sessions.some((x) => x.source === 'import') ? (
          <Card>
            <T v="title">No program yet</T>
            <Button title="Choose a program" onPress={() => router.push('/templates')} />
          </Card>
        ) : (
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
            <Icon name="bed.double.fill" size={22} color={colors.dim} />
            <View style={{ flex: 1 }}>
              <T v="headline">Rest day</T>
              <T v="footnote" color={colors.dim}>Nothing planned today. Tap a day above to see what is next.</T>
            </View>
          </Card>
        ))}
        {cardioToday && <CardioPlanCard c={cardioToday} canStart={!s.cardioRun} />}
        {!open && <Button kind={todays || cardioToday ? 'ghost' : 'secondary'} small={!!(todays || cardioToday)} icon="plus" title={todays || cardioToday ? 'Plan another' : 'Plan a workout'} onPress={() => router.push({ pathname: '/plan-day', params: { date } })} />}

        {/* A workout whose day passed without it: options, never a debt. */}
        {missedNow.slice(0, 1).map((m) => (
          <Card key={m.key} onPress={() => { const id = m.open(); if (id) router.push({ pathname: '/reschedule', params: { id } }); }} style={{ borderColor: alpha(colors.amber, 0.5), borderWidth: 1 }}>
            <Row>
              <Icon name="calendar" color={colors.amber} size={20} />
              <View style={{ flex: 1, gap: 2 }}>
                <T v="caption" color={colors.faint}>Missed · {dayLabel(m.date)}</T>
                <T v="label">{m.name}: move it, merge the priority work, or keep the week as it is</T>
              </View>
              <Icon name="chevron.right" size={12} color={colors.faint} />
            </Row>
          </Card>
        ))}
        {s.rescheduleUndo && undoable(s.rescheduleUndo, s.sessions) && (
          <Press onPress={() => s.undoReschedule()} label="Undo the last change to this week">
            <T v="footnote" color={colors.cyan} style={{ textAlign: 'center' }}>Undo the last change to this week</T>
          </Press>
        )}

        {/* Cardio this week and Body Studio, small: the workout is the day's main thing. */}
        <Row style={{ alignItems: 'stretch' }} gap={space.sm}>
          <Mini icon="figure.run" title={`${cardioWeek} min`} sub={cardioToday ? `${cardioToday.activity} planned` : 'Cardio this week'} onPress={() => router.push('/cardio')} />
          <Mini icon="camera.fill" title="Body Studio" sub={bodyDue ? 'Body check today' : 'Photos, measures'} tint={bodyDue} onPress={() => router.push('/body-studio')} />
        </Row>
        </>
        )}
        </Animated.View>
        </GestureDetector>
    </Screen>
    </View>
  );
}

function Mini({ icon, title, sub, onPress, tint }: { icon: IconName; title: string; sub: string; onPress: () => void; tint?: boolean }) {
  return (
    <Press onPress={onPress} label={`${title}, ${sub}`} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 0.5, borderColor: tint ? alpha(colors.cyan, 0.5) : alpha('#FFFFFF', 0.08) }}>
      <Icon name={icon} size={18} color={tint ? colors.cyan : colors.dim} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <T v="headline" numberOfLines={1}>{title}</T>
        <T v="footnote" color={tint ? colors.cyan : colors.dim} numberOfLines={1}>{sub}</T>
      </View>
    </Press>
  );
}

function greeting() {
  const h = new Date().getHours();
  return h < 5 ? 'Late night' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}
