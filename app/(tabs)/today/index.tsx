import { useRouter } from 'expo-router';
import { useState } from 'react';
import { GestureDetector } from 'react-native-gesture-handler';
import Animated from 'react-native-reanimated';
import { View } from 'react-native';

import { exercise, helps, loadKind } from '../../../src/catalog';
import { barOf, profileOf } from '../../../src/domain/equipment';
import { CardioPlanCard } from '../../../src/components/CardioPlanCard';
import { DayDetail, longDate, relative } from '../../../src/components/DayDetail';
import { shortDate } from '../../../src/components/DayFlash';
import { DoneCardioCard } from '../../../src/components/DoneCards';
import { DoneWorkoutCard, Head, PlanCard, Shell } from '../../../src/components/WorkoutCard';
import { FuelCard, ReadyButton } from '../../../src/components/DayPulse';
import { Icon } from '../../../src/components/Icon';
import { useYondToday } from '../../../src/components/YondToday';
import { Hero } from '../../../src/components/Hero';
import { WeekCalendar } from '../../../src/components/WeekCalendar';
import { Button, Card, Press, Row, Shortcut, Screen, T } from '../../../src/components/ui';
import { nextCheck } from '../../../src/domain/bodyStudio';
import { missedSessions, undoable } from '../../../src/domain/reschedule';
import { fatigueReport, startFor, weekStart, straight } from '../../../src/domain/calc';
import { eased, easeOn } from '../../../src/domain/yond';
import { readiness } from '../../../src/domain/readiness';
import { confirmRemove } from '../../../src/confirm';
import { missedProgramDays, plannedFor } from '../../../src/schedule';
import { eatenOn, today, useStore } from '../../../src/store';
import { colors, plural, space } from '../../../src/theme';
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
  const advice = first ? startFor(done, first, { kind: loadKind(exercise(first.exerciseId)), unit: s.profile.unit, ...profileOf(first.exerciseId, s.profileUse, s.equipmentProfiles), bar: barOf(exercise(first.exerciseId), s.bars, s.profile.unit), place: 0, help: helps(first.exerciseId) }).advice : null;
  const cardioWeek = s.cardio.filter((c) => c.completed && Date.parse(c.date) >= monday.getTime()).reduce((n, c) => n + c.minutes, 0);
  const cardioToday = plan.cardio[0];
  const doneToday = plan.done;
  // What is planned as it will start: lighter where you agreed to that.
  const ease = easeOn(s.yond, date), exercises = todays && (ease ? eased(todays.exercises, ease) : todays.exercises);
  const startIt = () => { s.startSession(planned ? { sessionId: planned.id } : { dayId: plan.programDay!.id }); router.push('/workout'); };
  const ask = useYondToday({ planned: todays && !open && !doneToday.length ? todays.name : null, missed: missedNow[0] ?? null, start: startIt, plan: () => router.push({ pathname: '/plan-day', params: { date } }),
    first: todays && !open && first ? { name: exercise(first.exerciseId)?.name ?? 'The first one', title: advice?.title, basis: advice?.basis } : null });
  const about = sel !== date ? shortDate(sel) : open?.name ?? (todays && !doneToday.length ? todays.name : doneToday.length ? 'Done today' : cardioToday ? 'Cardio day' : plan.cardioDone.length ? 'Done today' : 'Rest day');

  return (
    <View style={{ flex: 1 }}>
    <Screen bleed>
        {/* Him and today's workout; readiness is a small button under it (details on its own screen), then the fuel. */}
        <Hero title={about} over={`${greeting()}${s.profile.name ? `, ${s.profile.name}` : ''}`} pose="crossed" height={232} onAsk={ask}>
          <View style={{ alignSelf: 'flex-start', marginTop: 4 }}><ReadyButton ready={ready} status={fatigue.status} checkedIn={checkedIn} onPress={() => router.push('/readiness')} /></View>
        </Hero>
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
          <PlanCard title={todays.name} label={todays.label} plan={exercises!} notes={planned?.notes} unit={s.profile.unit} onStart={startIt}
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

        {s.rescheduleUndo && undoable(s.rescheduleUndo, s.sessions) && (
          <Press onPress={() => s.undoReschedule()} label="Undo the last change to this week">
            <T v="footnote" color={colors.cyan} style={{ textAlign: 'center' }}>Undo the last change to this week</T>
          </Press>
        )}

        {/* Cardio this week and Body Studio, small: the workout is the day's main thing. */}
        <Row style={{ alignItems: 'stretch' }} gap={space.sm}>
          <Shortcut quiet side="left" icon="figure.run" title={`${cardioWeek} min`} sub={cardioToday ? `${cardioToday.activity} planned` : 'Cardio this week'} onPress={() => router.push('/cardio')} />
          <Shortcut quiet side="right" icon="camera.fill" title="Body Studio" sub={bodyDue ? 'Body check today' : 'Photos, measures'} tint={bodyDue} onPress={() => router.push('/body-studio')} />
        </Row>
        </>
        )}
        </Animated.View>
        </GestureDetector>
    </Screen>
    </View>
  );
}

function greeting() {
  const h = new Date().getHours();
  return h < 5 ? 'Late night' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}
