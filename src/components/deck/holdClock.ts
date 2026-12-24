// The timer of a set that is held or done for time. The seconds run on the UI thread, straight from the phone's clock, so
// nothing the app is busy with can hold the numbers up, and they are always the seconds that will be logged. The beeps are
// the rest's own countdown (sound.countdownTo): made ready before the first one, and ending exactly on the target.
import { useCallback, useEffect } from 'react';
import { useFrameCallback, useSharedValue, type SharedValue } from 'react-native-reanimated';

import { buzz, COUNTDOWN_READY, countdownTo, stopCue } from '../../sound';
import { nowMs, useStore } from '../../store';

export interface HoldClock { seconds: SharedValue<number>; target: number }

/** `from`: when it was started (undefined while it does not run). `most`: where a timer forgotten on stops. */
export function useHoldClock(from: number | undefined, target: number, most: number): HoldClock {
  const countdown = useStore((s) => s.timer.countdown);
  const seconds = useSharedValue(0);
  const follow = useCallback(() => {
    'worklet';
    if (from !== undefined) seconds.set(Math.min(most, Math.max(0, (Date.now() - from) / 1000)));
  }, [from, most, seconds]);
  // Reanimated reads the second argument only as the screen opens: it is switched on and off by hand, and again
  // whenever what follows the clock changes, because it takes that up switched off.
  const frames = useFrameCallback(follow, false);
  useEffect(() => { seconds.set(0); frames.setActive(from !== undefined); }, [from, follow, frames, seconds]);
  useEffect(() => {
    if (from === undefined) return;
    const end = from + target * 1000, left = end - nowMs();
    if (left <= 0) return;
    let asked = false;
    const ready = setTimeout(() => { asked = countdownTo(end, countdown, 'end'); }, Math.max(0, left - (countdown + COUNTDOWN_READY) * 1000));
    const there = setTimeout(() => buzz('end'), left);
    // Stopped, or another target: the beeps for this one stop.
    return () => { clearTimeout(ready); clearTimeout(there); if (asked && nowMs() < end) stopCue(); };
  }, [from, target, countdown]);
  return { seconds, target };
}
