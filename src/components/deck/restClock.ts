// The rest as the deck draws it: a value from 0 to 1 that runs on the UI thread for as long as the rest does
// (the screen of the rest and its button drain with it), and the seconds left for the clock.
// The rest itself is the store's one timer; this only follows it.
import { useEffect, useState } from 'react';
import { cancelAnimation, Easing, ReduceMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { restLeft, useStore } from '../../store';

/** The last seconds, in the colour of the next set: ten, or the last third of a short rest. */
const LAST = 10;

export function useRestClock() {
  const rest = useStore((s) => s.rest);
  const [, second] = useState(0);
  const f = useSharedValue(1);
  const active = rest.endsAt !== null || rest.paused !== null;
  const left = rest.endsAt !== null ? restLeft() : (rest.paused ?? 0) / 1000;
  useEffect(() => {
    if (rest.endsAt === null) return;
    // Drawn again the moment a second passes, so the clock and the beeps change together, and at no other time.
    let id: ReturnType<typeof setTimeout>;
    const next = () => { id = setTimeout(() => { second(Math.ceil(restLeft())); next(); }, Math.min(250, (restLeft() * 1000) % 1000 || 250) + 3); };
    next();
    return () => clearTimeout(id);
  }, [rest.endsAt]);
  useEffect(() => {
    cancelAnimation(f);
    if (!active) { f.set(1); return; }
    f.set(Math.min(1, Math.max(0, 1 - left / Math.max(1, rest.total))));
    if (rest.endsAt !== null) f.set(withTiming(1, { duration: left * 1000, easing: Easing.linear, reduceMotion: ReduceMotion.Never }));
  }, [rest.endsAt, rest.paused, rest.total, active]);
  return { active, total: rest.total, paused: rest.paused !== null, left, final: active && left <= Math.min(LAST, rest.total / 3), f };
}
