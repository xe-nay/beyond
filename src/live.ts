// Keeps the Lock Screen / Dynamic Island activity in step with the live session. Only changes the
// user can see are sent (a set logged, a rest started or ended, a new phase, a pause); the clocks are
// drawn by the system, so nothing needs to tick from here.
import { AppState } from 'react-native';

import { endLive, liveAvailable, liveLog, onRestPress, startLive, takeRestPresses, updateLive, type LiveState } from '../modules/live-activity';
import { exercise } from './catalog';
import { currentExercise } from './components/WorkoutDock';
import { straight, warmupAhead } from './domain/calc';
import { chainAt, targetAt } from './domain/planV2';
import { keyOf, setsOf, STEP_LABEL } from './domain/steps';
import { elapsed, phaseTitle, position, secondsSpan, timeline } from './domain/intervals';
import { formatWeight } from './domain/plates';
import type { Session } from './domain/types';
import { settingsText } from './domain/machines';
import { cueWords } from './domain/track';
import { useStore, type State } from './store';

const PHASE_COLOR = { warmup: '#FFB340', work: '#40E0F0', recovery: '#C2F95C', cooldown: '#7D8BFF' } as const;
const ACTIVITY: Record<string, string> = { Running: 'figure.run', Walking: 'figure.walk', Cycling: 'bicycle', Rowing: 'figure.rower', Swimming: 'figure.pool.swim', HIIT: 'figure.highintensity.intervaltraining' };

/**
 * The next set as the Lock Screen shows it, as four tiles and as one line.
 * Tiles: SET is W1 for a warm-up, 2/3 for a working set (TOP, BO1 for a top or back-off set, D1, RP1 for a
 * step); then the weight set up on the workout screen (— before it is), the target reps and the target RIR.
 * Line: "Warm-up 1 of 2 · 20 kg × 8", "Set 2 of 3 · 40 kg × 12 (8–12) · RIR 2",
 * "D1 · Drop set 1 of 2 · 32 kg × 12 (up to 30) · RIR 0".
 */
export interface NextSet { text: string; tag: string; warm: boolean; load: string | null; loadLabel: string; reps: string; repsLabel: string; rir: string }

function nextSet(session: Session, unit: 'kg' | 'lb', history: Session[] = []): NextSet | null {
  const now = currentExercise(session);
  const p = now && session.plan[now.index];
  if (!now || !p || !now.of) return null;
  const d = session.drafts?.[keyOf(p)];

  const w = (kg: number) => `${formatWeight(kg, unit)} ${unit}${d?.implements === 2 ? ' each' : ''}`;
  const tile = { load: d?.kg ? formatWeight(d.kg, unit) : null, loadLabel: `${unit.toUpperCase()}${d?.implements === 2 ? ' EACH' : ''}`, repsLabel: 'REPS' };
  if (d?.technique) {
    // A step (drop, rest-pause mini-set, myo-rep, cluster bout, easier variation, partials): its weight, the
    // reps set up for it with the plan's cap, and its RIR, as for a set. The step belongs to the set it
    // was chained to (by hand: chainOf), else to the last working set done.
    const n = d.count ?? p.technique?.count ?? 1;
    const step = d.step ?? 1;
    const at = d.chainOf ?? Math.max(0, straight(setsOf(session, now.index)).length - 1);
    // Only the planned step of the same kind: a drop started by hand on a set with a planned rest-pause is not it.
    const e0 = chainAt(p, at)[step - 1];
    const e = e0?.kind === d.technique ? e0 : undefined;
    const label = `${STEP_LABEL[d.technique].short}${step} · ${STEP_LABEL[d.technique].name} ${step} of ${n}`;
    const reps = d.reps > 0 ? `${d.reps}${e && e.maxReps !== d.reps ? ` (up to ${e.maxReps})` : ''}` : e ? `up to ${e.maxReps}` : '';
    const load = d.kg ? w(d.kg) : '';
    const what = load ? [load, reps].filter(Boolean).join(' × ') : reps ? `${reps} reps` : '';
    return {
      ...tile, text: [label, what || null, e ? `RIR ${e.rir}` : null].filter(Boolean).join(' · '),
      tag: `${STEP_LABEL[d.technique].short}${step}`, warm: false,
      reps: d.reps > 0 ? String(d.reps) : e ? `≤${e.maxReps}` : '—', rir: e ? String(e.rir) : '—',
    };
  }
  // Warm-ups have no target effort: they are logged at 5+ in reserve unless rated lower.
  const warm = warmupAhead(session, now.index, history);
  if (warm) return { ...tile, text: `Warm-up ${warm.n} of ${warm.of} · ${d?.kg ? `${w(d.kg)} × ${warm.reps}` : `${warm.reps} reps, light`}`, tag: `W${warm.n}`, warm: true, reps: String(warm.reps), rir: '5+' };
  if (d?.warmup) return { ...tile, text: `Warm-up · ${w(d.kg)} × ${d.reps}`, tag: 'W', warm: true, reps: String(d.reps), rir: '5+' };
  const done = straight(setsOf(session, now.index)).length;
  // Plan v2: the set's own target (a top set, a back-off, a hold).
  const at = Math.min(done, p.sets - 1);
  const t = targetAt(p, at);
  const kindWord = t.kind === 'topSet' ? 'Top set' : t.kind === 'backOff' ? 'Back-off' : 'Set';
  const head = `${kindWord} ${Math.min(done + 1, p.sets)} of ${p.sets}`;
  const tag = t.kind === 'topSet' ? 'TOP' : t.kind === 'backOff' ? `BO${(p.setPlan ?? []).slice(0, at + 1).filter((x) => x.kind === 'backOff').length}` : `${Math.min(done + 1, p.sets)}/${p.sets}`;
  const span = (a: number, b: number) => (a === b ? `${a}` : `${a}–${b}`);
  const range = t.hold ? secondsSpan(t.hold.minSeconds, t.hold.maxSeconds) : span(t.minReps, t.maxReps);
  const tempo = t.tempo ? ` · tempo ${t.tempo}` : '';
  const tiles = { ...tile, tag, warm: false, rir: t.hold && !p.setPlan ? '—' : String(t.rir), ...(t.hold ? { reps: span(t.hold.minSeconds, t.hold.maxSeconds), repsLabel: 'SEC' } : { reps: range }) };
  if (t.hold) return { ...tiles, text: `${head} · ${d?.kg ? `${w(d.kg)} · ` : ''}${range}${tempo}` };
  return { ...tiles, text: d?.kg ? `${head} · ${w(d.kg)} × ${d.reps} (${range}) · RIR ${t.rir}${tempo}` : `${head} · ${range} reps · RIR ${t.rir}${tempo}` };
}

/** The next set as one line (nextSet). */
export const nextSetText = (session: Session, unit: 'kg' | 'lb', history: Session[] = []) => nextSet(session, unit, history)?.text ?? '';

/** The next set's tiles for the Lock Screen (none when no set is ahead). */
function tilesOf(n: NextSet | null): Partial<LiveState> {
  if (!n) return {};
  return { detail: n.text, setTag: n.tag, warm: n.warm, setLoad: n.load, loadLabel: n.loadLabel, setReps: n.reps, repsLabel: n.repsLabel, setRir: n.rir };
}

export function liveState(s: State): { name: string; state: LiveState } | null {
  const run = s.cardioRun;
  // A cardio run that finished but was never saved must not hide a workout in progress.
  const pos = run ? position(timeline(run.plan), elapsed({ banked: run.banked, resumedAt: run.resumedAt })) : null;
  if (run && pos?.phase) {
    const kind = pos.phase.kind;
    const paused = run.resumedAt === null;
    return {
      name: run.plan.activity,
      state: {
        mode: paused ? 'paused' : 'cardio',
        title: run.plan.activity,
        // On a machine, the settings to hold (what a glance at the island is for); otherwise the cue.
        subtitle: [phaseTitle(run.plan, pos.phase), settingsText(pos.phase.settings) || cueWords(pos.phase.cue)].filter(Boolean).join(' · '),
        symbol: ACTIVITY[run.plan.activity] ?? 'figure.run',
        accent: PHASE_COLOR[kind],
        endsAt: paused ? null : Date.now() + pos.remaining * 1000,
        total: pos.phase.seconds,
      },
    };
  }
  const session = s.sessions.find((x) => x.id === s.activeSession && !x.finishedAt);
  if (!session) return null;
  const now = currentExercise(session);
  const name = now ? exercise(now.exerciseId)?.name ?? '' : '';
  const history = s.sessions.filter((x) => x.finishedAt);
  if (s.rest.endsAt || s.rest.paused !== null) {
    return {
      name: session.name,
      state: {
        mode: s.rest.endsAt ? 'rest' : 'paused',
        title: s.rest.endsAt ? 'Rest' : 'Rest paused',
        // The exercise; its next set is in the tiles under it.
        subtitle: `Next: ${name}`,
        symbol: 'timer',
        accent: '#40E0F0',
        endsAt: s.rest.endsAt,
        total: s.rest.total,
        // With the phone locked the app may not get to update the island when the rest ends, so the
        // island turns itself to "rest over" then, still showing the session's clock.
        startedAt: session.startedAt ? Date.parse(session.startedAt) : null,
        staleAt: s.rest.endsAt,
        ...tilesOf(nextSet(session, s.profile.unit, history)),
      },
    };
  }
  return {
    name: session.name,
    state: {
      mode: 'lift',
      title: session.name,
      subtitle: name,
      symbol: 'dumbbell.fill',
      accent: '#C2F95C',
      startedAt: session.startedAt ? Date.parse(session.startedAt) : Date.now(),
      total: 0,
      ...tilesOf(nextSet(session, s.profile.unit, history)),
    },
  };
}

let running = false;
let last = '';
let phaseTimer: ReturnType<typeof setTimeout> | null = null;

let busy = false;
let again = false;
/**
 * Updates go out one at a time; one asked for while another is on its way follows it with the latest
 * state. Two updates sent together could land out of order and leave the older one showing (the
 * session clock over a rest that had just started).
 */
async function sync() {
  if (busy) { again = true; return; }
  busy = true;
  try {
    do { again = false; await push(); } while (again);
  } finally {
    busy = false;
  }
}

async function push() {
  if (!liveAvailable()) return liveLog('sync: Live Activities not available or turned off');
  const s = useStore.getState();
  const next = liveState(s);
  if (!next) {
    liveLog(`sync: nothing live (running=${running})`);
    if (running) await endLive();
    running = false;
    last = '';
    return;
  }
  // Rounded so a phase countdown that is already right is not resent every time.
  const key = JSON.stringify({ ...next.state, endsAt: next.state.endsAt ? Math.round(next.state.endsAt / 2000) : null });
  if (key === last) return;
  last = key;
  liveLog(`sync: ${running ? 'update' : 'start'} ${next.state.mode} "${next.state.title}"`);
  if (!running) running = !!(await startLive(next.name, next.state));
  else await updateLive(next.state);
  // Cardio moves to its next phase on its own; wake up then to show it.
  if (phaseTimer) clearTimeout(phaseTimer);
  if (next.state.mode === 'cardio' && next.state.endsAt) phaseTimer = setTimeout(sync, Math.max(500, next.state.endsAt - Date.now() + 300));
}

/** Applies −15 s / +15 s / Skip pressed on the Lock Screen, in order, to the one rest timer. */
function applyRestPresses() {
  if (!useStore.getState().ready) return;
  for (const p of takeRestPresses()) liveLog(`rest ${p.action}: ${useStore.getState().restPress(p) ? 'applied' : 'ignored (that rest is over)'}`);
}
onRestPress(applyRestPresses);

useStore.subscribe((s, prev) => {
  if (s.ready && !prev.ready) applyRestPresses();
  if (s.ready && (s.sessions !== prev.sessions || s.rest !== prev.rest || s.cardioRun !== prev.cardioRun || s.activeSession !== prev.activeSession)) sync();
});
/** Shows the live session again from scratch (after the Dynamic Island test in Timer settings replaced it). */
export function resyncLive() {
  running = false;
  last = '';
  return sync();
}

// Coming back always resends: an update sent from the background can be dropped by iOS (while the app
// plays audio), and the island would otherwise keep the old state although the app thinks it is shown.
AppState.addEventListener('change', (st) => {
  if (st !== 'active') return;
  applyRestPresses();
  last = '';
  sync();
});
