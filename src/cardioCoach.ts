// The sound of guided cardio: the countdown beeps before each change and the voice coach. It follows
// the store, not a screen, so it keeps going with the run screen closed or the phone locked in a
// pocket (the app stays awake there for the GPS and the audio). The voice says each phase as it
// starts (length, round, rounds left, cue, pace), halfway through long phases, and when the GPS pace
// leaves the phase's pace window.
import { usesGps } from './domain/machines';
import { announce, elapsed, position, spokenTime, timeline, upNext } from './domain/intervals';
import { paceVerdict, rollingPace, spokenPace, tracksDistance } from './domain/track';
import { gps } from './gps';
import { COUNTDOWN_READY, countdownTo, lineSeconds, play, say } from './sound';
import { useStore } from './store';

let timer: ReturnType<typeof setInterval> | null = null;
let following: string | null = null;

function coach(runId: string) {
  const said = new Set<string>();
  let index = -1;
  let verdict: 'slow' | 'fast' | 'on' = 'on';
  let since = Date.now();
  let last = 0;
  let warned = false;
  let ended = false;
  let first = true;
  let beepIndex = -1;
  let beeped = false;
  return () => {
    const s = useStore.getState();
    const run = s.cardioRun;
    if (!run || run.id !== runId) return;
    // Paused: the countdown was cut, and is given again for the time left.
    if (run.resumedAt === null) { beeped = false; return; }
    const phases = timeline(run.plan);
    const pos = position(phases, elapsed(run));
    const now = Date.now();

    // One countdown file per change (ticks and the change tone, or the closing tone at the very end),
    // falling exactly on the seconds before it; music under it dips once.
    if (pos.index !== beepIndex) {
      if (beepIndex >= 0 && !pos.phase && !beeped) play('end');
      beepIndex = pos.index;
      beeped = false;
    }
    const lead = run.plan.countdown;
    if (pos.phase && !beeped && pos.remaining <= lead + COUNTDOWN_READY) {
      beeped = true;
      countdownTo(now + pos.remaining * 1000, lead, phases[pos.index + 1] ? 'phase' : 'end');
    }

    if (s.timer.voiceCoach === false) return;
    // A line starts only if it is over before the countdown beeps (sound.ts would otherwise hold them).
    const fits = (text: string) => !pos.phase || pos.remaining > run.plan.countdown + lineSeconds(text) + 0.5;
    const speak = (key: string, text: string) => {
      if (said.has(key) || !fits(text)) return;
      said.add(key);
      last = now;
      say(text, { yond: true });
    };
    // A run already over when the coach starts (the app reopened on an unsaved run) says nothing.
    const fresh = first;
    first = false;
    if (!pos.phase) {
      // After the closing tone.
      if (!ended && !fresh) setTimeout(() => say(announce(run.plan, phases, phases.length), { yond: true }), 900);
      ended = true;
      return;
    }
    if (pos.index !== index) { index = pos.index; verdict = 'on'; since = now; warned = false; }
    const into = pos.phase.seconds - pos.remaining;
    // Quiet while the countdown beeps play.
    const quiet = pos.remaining <= run.plan.countdown + 1.5;
    const outdoor = usesGps(run.plan);
    // Just after the change tone; not when the app comes back mid-phase.
    if (into >= (pos.index === 0 ? 0.3 : 0.9) && into < 6 && !quiet) speak(`phase${pos.index}`, announce(run.plan, phases, pos.index, outdoor));
    if (pos.phase.seconds >= 240 && into >= pos.phase.seconds / 2 && pos.remaining > 20 && !quiet) speak(`half${pos.index}`, `Halfway. ${spokenTime(pos.remaining)} to go.`);
    // Before a machine change (a new incline, speed or level), a heads-up with time to reach the
    // console; in phases long enough that it does not run into the phase's own announcement.
    const ahead = upNext(phases, pos.index);
    if (ahead && pos.phase.seconds >= 60 && into >= 10 && pos.remaining <= run.plan.countdown + 9 && !quiet) speak(`next${pos.index}`, ahead);

    const range = outdoor ? pos.phase.pace : null;
    // The rolling pace looks 30 s back, so it waits until that is all this phase.
    const live = range && into >= 30 && !quiet ? rollingPace(gps().samples, now) : null;
    if (!range || !live) return;
    const v = paceVerdict(live, range);
    if (v !== verdict) { verdict = v; since = now; }
    const held = now - since;
    const unit = run.plan.paceUnit ?? 'km';
    const aim = range.fast === range.slow ? spokenPace(range.fast, unit) : `${spokenPace(range.fast, unit)} to ${spokenPace(range.slow, unit)}`;
    const warning = `${v === 'slow' ? 'Pick it up' : 'Ease off'}. You're at ${spokenPace(live, unit)}. Aim for ${aim}.`;
    if (v !== 'on' && held >= 8000 && now - last >= 40000 && fits(warning)) {
      last = now;
      warned = true;
      say(warning, { yond: true });
    } else if (v === 'on' && held >= 6000 && now - last >= 8000) {
      if (warned && fits('Back on pace.')) { warned = false; last = now; say('Back on pace.', { yond: true }); }
      else if (pos.phase.kind === 'work') speak(`on${pos.index}`, "You're on pace.");
    }
  };
}

useStore.subscribe((s) => {
  const id = s.cardioRun?.id ?? null;
  if (id === following) return;
  following = id;
  if (timer) clearInterval(timer);
  timer = id ? setInterval(coach(id), 200) : null;
});
