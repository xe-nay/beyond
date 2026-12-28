// Yond on Today: the one thing he has to say now (domain/yond.lineToday), what he answers when you tap him, and what each
// answer does. He takes the screen, over the tabs (YondPop).
import { useIsFocused, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';

import { exercise } from '../catalog';
import { ASK, checkFrom, easeAfter, eatLine, liftLine, lineToday, myWeek, proteinIdeas, remember, talkOf, type Line } from '../domain/yond';
import { daysBetween, addDays } from '../domain/dates';
import { NEWS } from '../news';
import { eatenOn, nowMs, today, useStore } from '../store';
import { usePopOver } from './YondPop';
import { useTalk } from './YondTalk';

export interface MissedDay { key: string; name: string; date: string; /** Its workout, written down when it was only in the program. */ open: () => string | null }

/** Returns what opens him when he is tapped. */
export function useYondToday({ planned, missed, first, start, plan }: { /** Today's workout not started yet. */ planned: string | null; missed: MissedDay | null;
  /** Its first exercise and what is meant for it. */ first: { name: string; title?: string; basis?: string } | null; start: () => void; plan: () => void }): () => void {
  const router = useRouter(), s = useStore(), date = today();
  /** Something you asked him: it comes before what he has to say himself. */
  const [chat, setChat] = useState<Line | null>(null), focused = useIsFocused();
  const eaten = Math.round(eatenOn(s, date).protein), now = new Date(nowMs()), memory = s.yond;
  const names = (id: string) => exercise(id)?.name ?? 'That lift';
  const line = chat ?? lineToday({
    date, minute: now.getHours() * 60 + now.getMinutes(), sessions: s.sessions, checks: s.checks, planned, training: !!s.activeSession, missed,
    protein: { eaten, goal: s.targets.protein }, news: NEWS.id, names,
  }, memory);
  const keep = (answer?: string) => { if (line) s.set({ yond: remember(useStore.getState().yond, line.key, date, answer) }); };
  // Shown is said: it counts for today.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (line && !chat && focused) keep(); }, [line?.key, focused]);
  const act = (id: string) => {
    if (!line) return;
    if (chat) {
      const cal = eatenOn(s, date), foods = proteinIdeas(Object.values(s.foods), s.targets.protein - cal.protein);
      setChat(id === 'lift' ? liftLine(first, s.sessions.some((x) => x.finishedAt && x.date === date)) : id === 'eat' ? eatLine({ eaten: cal, goal: s.targets, ideas: foods }) : id === 'myweek' ? myWeek({ date, sessions: s.sessions, names }) : null);
      if (id === 'start') start();
      if (id === 'plan') plan();
      if (id === 'food') router.navigate('/(tabs)/food');
      if (id === 'week') router.navigate('/(tabs)/progress');
      return;
    }
    const topic = line.key.split(':')[0], check = s.checks.find((c) => c.date === date);
    keep(id);
    if (topic === 'checkin' && id === 'hurts') return router.push('/check-in');
    const told = checkFrom(line.key, id);
    if (told) s.saveCheck({ energy: null, soreness: null, sleepHours: null, ...check, ...told, date });
    const ease = (to: string, e: { share: number; rir: number }) => s.set({ yond: { ...useStore.getState().yond!, ease: { from: date, to, ...e } } });
    if (topic === 'break' && id === 'break') ease(date, easeAfter(daysBetween(line.key.slice(6), date))!);
    if (id === 'light') ease(addDays(date, 6), { share: 2 / 3, rir: 3 });
    // Opening it writes it down: only for an answer that needs it.
    if (topic === 'missed' && missed && (id === 'move' || id === 'leave')) {
      const at = missed.open();
      if (id === 'move' && at) router.push({ pathname: '/reschedule', params: { id: at } });
      if (id === 'leave' && at) s.patchSession(at, { missed: new Date().toISOString() });
    }
    if (id === 'ideas') {
      const list = proteinIdeas(Object.values(s.foods), s.targets.protein - eaten);
      setChat({ key: 'ideas', pose: 'shake', say: `${Math.round(s.targets.protein - eaten)} g, from your foods.`, more: list.length ? list.join('\n') : 'Nothing with enough protein in your foods yet.' });
    }
    if (id === 'week') router.navigate('/(tabs)/progress');
    if (topic === 'new') { s.set({ yond: { ...useStore.getState().yond!, news: NEWS.id } }); if (id === 'news') router.push('/news'); }
  };
  usePopOver(useTalk(line && talkOf(line, act)), focused);
  return () => setChat(ASK);
}
