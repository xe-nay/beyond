// The rest as the deck draws it: a value from 0 to 1 that runs on the UI thread for as long as the rest does
// (the card's edge drains with it, the next load is put together with it), and the seconds left for the clock.
// The rest itself is the store's one timer; this only follows it.
import { useEffect, useState } from 'react';
import { cancelAnimation, Easing, ReduceMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { restLeft, useStore } from '../../store';

/** `quiet`: as if there were no rest (a logged set is being changed). */
export function useRestClock(quiet = false) {
  const rest = useStore((s) => s.rest);
  const countdown = useStore((s) => s.timer.countdown);
  const [, tick] = useState(0);
  const f = useSharedValue(1);
  const active = !quiet && (rest.endsAt !== null || rest.paused !== null);
  const left = rest.endsAt !== null ? restLeft() : (rest.paused ?? 0) / 1000;
  useEffect(() => {
    if (rest.endsAt === null) return;
    // Drawn again the moment a second passes, so the clock and the beeps change together.
    let id: ReturnType<typeof setTimeout>;
    const next = () => { id = setTimeout(() => { tick((n) => n + 1); next(); }, Math.min(250, (restLeft() * 1000) % 1000 || 250) + 3); };
    next();
    return () => clearTimeout(id);
  }, [rest.endsAt]);
  useEffect(() => {
    cancelAnimation(f);
    if (!active) { f.set(1); return; }
    f.set(Math.min(1, Math.max(0, 1 - left / Math.max(1, rest.total))));
    if (rest.endsAt !== null) f.set(withTiming(1, { duration: left * 1000, easing: Easing.linear, reduceMotion: ReduceMotion.Never }));
  }, [rest.endsAt, rest.paused, rest.total, active]);
  return { active, paused: rest.paused !== null, left, share: active ? 1 - left / Math.max(1, rest.total) : 1, final: active && countdown > 0 && left <= countdown, short: rest.total <= 30, f };
}
