// Yond on Today: the one thing he has to say now (domain/yond.lineToday), and what each answer does.
import { useRouter } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';

import { exercise } from '../catalog';
import { easeAfter, lineToday, proteinIdeas, remember, talkOf, type Line } from '../domain/yond';
import { daysBetween, addDays } from '../domain/dates';
import { NEWS } from '../news';
import { eatenOn, nowMs, today, useStore } from '../store';
import { useTalk } from './YondTalk';

export interface MissedDay { key: string; name: string; date: string; /** Its workout, written down when it was only in the program. */ open: () => string | null }

export function useYondToday({ planned, missed }: { /** Today's workout not started yet. */ planned: string | null; missed: MissedDay | null }): ReactNode {
  const router = useRouter(), s = useStore(), date = today();
  const [ideas, setIdeas] = useState<Line | null>(null);
  const eaten = Math.round(eatenOn(s, date).protein), now = new Date(nowMs()), memory = s.yond;
  const line = ideas ?? lineToday({
    date, minute: now.getHours() * 60 + now.getMinutes(), sessions: s.sessions, checks: s.checks, planned, training: !!s.activeSession, missed,
    protein: { eaten, goal: s.targets.protein }, news: NEWS.id, names: (id) => exercise(id)?.name ?? 'That lift',
  }, memory);
  const keep = (answer?: string) => { if (line) s.set({ yond: remember(useStore.getState().yond, line.key, date, answer) }); };
  // Shown is said: it counts for today.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (line && !ideas) keep(); }, [line?.key]);
  const act = (id: string) => {
    if (!line) return;
    if (ideas) return setIdeas(null);
    const topic = line.key.split(':')[0], check = s.checks.find((c) => c.date === date);
    keep(id);
    if (topic === 'checkin') {
      if (id === 'hurts') return router.push('/check-in');
      s.saveCheck({ energy: id === 'ready' ? 4 : 2, soreness: null, sleepHours: null, ...check, date });
    }
    if (topic === 'sleep' && id !== 'skip' && check) s.saveCheck({ ...check, sleepHours: Number(id) });
    const ease = (to: string, e: { share: number; rir: number }) => s.set({ yond: { ...useStore.getState().yond!, ease: { from: date, to, ...e } } });
    if (topic === 'break' && id === 'break') ease(date, easeAfter(daysBetween(line.key.slice(6), date))!);
    if (id === 'light') ease(addDays(date, 6), { share: 2 / 3, rir: 3 });
    if (topic === 'missed' && missed) {
      const at = id === 'did' ? null : missed.open();
      if (id === 'move' && at) router.push({ pathname: '/reschedule', params: { id: at } });
      if (id === 'leave' && at) s.patchSession(at, { missed: new Date().toISOString() });
    }
    if (id === 'ideas') {
      const list = proteinIdeas(Object.values(s.foods), s.targets.protein - eaten);
      setIdeas({ key: 'ideas', pose: 'shake', say: `${Math.round(s.targets.protein - eaten)} g, from your foods.`, more: list.length ? list.join('\n') : 'Nothing with enough protein in your foods yet.' });
    }
    if (id === 'week') router.navigate('/(tabs)/progress');
    if (topic === 'new') { s.set({ yond: { ...useStore.getState().yond!, news: NEWS.id } }); if (id === 'news') router.push('/news'); }
  };
  return useTalk(line && talkOf(line, act));
}
