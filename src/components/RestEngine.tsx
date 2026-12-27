// Drives the rest countdown wherever the user is in the app, and with the phone locked while the app is
// kept awake (keepAlive.ts). The last seconds always beep; in voice mode the chosen clip plays when the
// rest is over. A notification is sent only when the app could not be kept awake.
import { usePathname } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { exercise } from '../catalog';
import { awake, buzz, cancelEnd, COUNTDOWN_READY, countdownTo, playCountdown, playVoice, preloadVoices, scheduleEnd, stopCue } from '../sound';
import { useStore } from '../store';
import { RestFury, useFuryReady } from './RestFury';

export function RestEngine() {
  const rest = useStore((s) => s.rest);
  const { countdown, cue } = useStore((s) => s.timer);
  const fired = useRef(false);
  const last = useRef<number | null>(null);
  const ended = useRef(false);
  // Over while the workout is in front: his eyes send you back to it.
  const inWorkout = usePathname() === '/workout', here = useRef(inWorkout);
  useEffect(() => { here.current = inWorkout; }, [inWorkout]);
  const [fury, setFury] = useState(false), ready = useFuryReady(inWorkout);
  const calm = useCallback(() => setFury(false), []);

  useEffect(() => {
    // Moved during its countdown (15 seconds more): the beeps for the old end stop.
    if (fired.current && rest.endsAt) stopCue();
    fired.current = false;
    last.current = null;
    if (!rest.endsAt) {
      // A pause or skip cuts the cue; a natural end lets the closing sound finish.
      if (!ended.current) stopCue();
      ended.current = false;
      cancelEnd();
      return;
    }
    const name = rest.exerciseId ? exercise(rest.exerciseId)?.name : null;
    if (!awake()) scheduleEnd(rest.endsAt, 'Rest over', name ? `Next set: ${name}` : 'Time for the next set', countdown, 'end');
    preloadVoices(cue);
    const voice = cue !== 'beeps';
    const tick = () => {
      const remaining = (rest.endsAt! - Date.now()) / 1000;
      const whole = Math.ceil(remaining - 1e-6);
      const shown = AppState.currentState === 'active';
      // Sounds play in front and, while the app is kept awake, behind the lock screen too.
      const audible = shown || awake();
      // The countdown is asked for once, a moment before its first beep, and falls exactly on the seconds.
      if (!fired.current && remaining <= countdown + COUNTDOWN_READY && remaining > 0.3) {
        fired.current = true;
        if (audible && countdown > 0) countdownTo(rest.endsAt!, countdown, voice ? 'phase' : 'end');
      }
      // A light tap each final second, so the countdown can be felt as well as heard.
      if (whole !== last.current && whole > 0 && whole <= countdown && shown) buzz('tick');
      last.current = whole;
      if (remaining <= 0) {
        // Over: the chosen voice, or (with no countdown) the closing tone.
        if (audible && remaining > -1.5) {
          if (voice) playVoice(cue);
          else if (!fired.current || countdown === 0) playCountdown(0, 'end');
        }
        if (shown) buzz('end');
        if (shown && here.current && remaining > -1.5) setFury(true);
        ended.current = true;
        cancelEnd();
        useStore.getState().stopRest();
      }
    };
    tick();
    const id = setInterval(tick, 100);
    return () => clearInterval(id);
  }, [rest.endsAt, countdown, cue]);

  return fury && ready ? <RestFury done={calm} /> : null;
}
