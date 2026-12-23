// Body Studio capture: the one state machine for a photo session, pure (no camera, no timers). The screen
// feeds it events (permission, frames from the camera's checks, the shutter, clock ticks, a captured file)
// and carries out the cues it returns (speech, beeps, haptics). The camera module only reports what it sees.
//
// prepare → permission → preview → (steady for holdMs, auto on) countdown → capturing → next pose … → final → commit
// - The manual shutter works in every live state, whatever the checks say, and its countdown is never
//   cancelled by the checks (only by the person).
// - An automatic countdown starts only after the checks pass without a break for holdMs, and stops with a
//   spoken reason as soon as they fail (tracking lost, a second person, the phone tilted).
// - One photo per pose: a capture that arrives in any other state, or twice, is ignored.
// - Front or back is never decided from the landmarks: the pose is the queue's, confirmed in review.
import type { PhotoQuality, PoseId } from './types.ts';

/** What the camera module reports for a frame (several times a second). */
export interface FrameSignals {
  people: number;
  /** Mean confidence of the body landmarks found, 0–1; null when no body. */
  confidence: number | null;
  /** Normalized landmark positions, origin top-left of the upright image, with their confidence. */
  points: Partial<Record<Landmark, { x: number; y: number; c: number }>>;
  rollDegrees: number | null; // sideways tilt of the phone
  pitchDegrees: number | null; // forward/back tilt from upright
  brightness: number | null; // 0–1
  sharpness: number | null; // relative
}
export type Landmark = 'nose' | 'neck' | 'leftShoulder' | 'rightShoulder' | 'leftHip' | 'rightHip' | 'leftAnkle' | 'rightAnkle' | 'leftWrist' | 'rightWrist';

export interface CaptureSettings {
  auto: boolean; // hands-free: the countdown starts by itself once the checks hold
  countdownSeconds: number; // default 10
  holdMs: number; // the checks must pass this long before an automatic countdown (1–2 s)
  maxRollDegrees: number;
  minConfidence: number;
  /** Space kept free above the head and below the feet, as a share of the frame height. */
  margin: number;
  /**
   * The voice is on: a countdown starts counting only once its announcement has been said in full
   * (the 'spoken' event), so the beeps never talk over the voice.
   */
  waitForVoice: boolean;
  /** A plain timer for every pose: one press starts it, then each photo follows its countdown, whatever the voice or the checks say. */
  timed: boolean;
}
const CAPTURE_DEFAULTS: CaptureSettings = { auto: false, countdownSeconds: 10, holdMs: 1500, maxRollDegrees: 3, minConfidence: 0.5, margin: 0.03, waitForVoice: false, timed: false };

export type Issue = 'noBody' | 'people' | 'stepBack' | 'stepIn' | 'level' | 'dark' | 'bright' | 'unsure';
export const ISSUE_TEXT: Record<Issue, string> = {
  noBody: 'Step into the frame',
  people: 'Only one person in view',
  stepBack: 'Step back a little',
  stepIn: 'Come a little closer',
  level: 'Straighten the phone',
  dark: 'More light, please',
  bright: 'Too bright: move away from the light',
  unsure: 'Hold still, finding you',
};

/** Checks a frame for the photo, never the body: one person, whole body inside the guide, phone level, light. */
export function assess(f: FrameSignals | null, s: CaptureSettings = CAPTURE_DEFAULTS): { ready: boolean; issues: Issue[] } {
  if (!f || f.people === 0) return { ready: false, issues: ['noBody'] };
  const issues: Issue[] = [];
  if (f.people > 1) issues.push('people');
  if (f.rollDegrees !== null && Math.abs(f.rollDegrees) > s.maxRollDegrees) issues.push('level');
  if (f.brightness !== null && f.brightness < 0.12) issues.push('dark');
  if (f.brightness !== null && f.brightness > 0.92) issues.push('bright');
  const head = f.points.nose ?? f.points.neck;
  const feet = [f.points.leftAnkle, f.points.rightAnkle].filter((p) => p && p.c >= s.minConfidence);
  if (!head || head.c < s.minConfidence || !feet.length) issues.push(head || feet.length ? 'stepBack' : 'unsure');
  else {
    const top = head.y - 0.08; // the top of the head is above the nose
    const bottom = Math.max(...feet.map((p) => p!.y));
    if (top < s.margin || bottom > 1 - s.margin) issues.push('stepBack');
    else if (bottom - top < 0.6) issues.push('stepIn');
  }
  if (f.confidence !== null && f.confidence < s.minConfidence && !issues.includes('stepBack')) issues.push('unsure');
  return { ready: issues.length === 0, issues: [...new Set(issues)] };
}

/** The camera's checks at the moment of a photo, as stored with it. */
function qualityOf(f: FrameSignals | null, s: CaptureSettings = CAPTURE_DEFAULTS): PhotoQuality {
  const a = assess(f, s);
  const expected: Landmark[] = ['nose', 'leftShoulder', 'rightShoulder', 'leftHip', 'rightHip', 'leftAnkle', 'rightAnkle'];
  return {
    framed: f ? !a.issues.some((i) => i === 'stepBack' || i === 'stepIn' || i === 'noBody') : null,
    rollDegrees: f?.rollDegrees ?? null,
    landmarkConfidence: f?.confidence ?? null,
    missingLandmarks: f ? expected.filter((k) => !f.points[k] || f.points[k]!.c < s.minConfidence).length : null,
    people: f?.people ?? null,
    brightness: f?.brightness ?? null,
    sharpness: f?.sharpness ?? null,
  };
}

/**
 * Why a photo taken should be looked at before it counts as standardized (null: nothing found). The same
 * thresholds as the live checks.
 */
export function needsReview(q: PhotoQuality, s: CaptureSettings = CAPTURE_DEFAULTS): string | null {
  if ((q.people ?? 1) > 1) return 'More than one person';
  if (q.framed === false) return 'Not fully inside the guide';
  if (Math.abs(q.rollDegrees ?? 0) > s.maxRollDegrees) return 'Phone tilted';
  if ((q.landmarkConfidence ?? 1) < s.minConfidence) return 'Body points uncertain';
  return null;
}

/** Whether a reviewed photo is saved as standardized: kept explicitly, or never flagged and not set aside. */
export const keptStandardized = (x: Shot) => x.accepted === true || (x.accepted === null && needsReview(x.quality) === null);

export interface Shot { pose: PoseId; uri: string; capturedAt: string; quality: PhotoQuality; mirrored: boolean; accepted: boolean | null }

type Phase =
  | { kind: 'prepare' }
  | { kind: 'permission'; status: 'denied' | 'restricted' | 'unavailable' }
  | { kind: 'preview'; steadySince: number | null }
  | { kind: 'countdown'; endsAt: number; auto: boolean; beeped: number | null; voiced?: true }
  | { kind: 'capturing' }
  | { kind: 'final' }
  | { kind: 'committing' }
  | { kind: 'done' };

export interface Capture {
  phase: Phase;
  queue: PoseId[];
  index: number; // the pose being taken
  shots: Shot[];
  skipped: PoseId[]; // left out of this session on purpose
  /** Hands-free put on hold by the person (they stopped a countdown): no automatic start until the next pose. */
  held: boolean;
  settings: CaptureSettings;
  last: FrameSignals | null;
  issues: Issue[];
  error: string | null;
}

export type Cue =
  | { kind: 'say'; text: string }
  | { kind: 'beep'; final: boolean }
  | { kind: 'shutter' } // take the photo now
  | { kind: 'haptic'; style: 'light' | 'success' | 'warning' };

export type Event =
  | { type: 'permission'; status: 'granted' | 'denied' | 'restricted' | 'unavailable' }
  | { type: 'frame'; at: number; signals: FrameSignals }
  | { type: 'shutter'; at: number } // the person pressed the shutter
  | { type: 'cancel' } // stop the countdown
  | { type: 'tick'; at: number }
  | { type: 'spoken'; at: number; saidAt: number } // a line asked for at saidAt was said in full at `at`
  | { type: 'captured'; uri: string; at: number; mirrored: boolean }
  | { type: 'captureFailed'; message: string }
  | { type: 'interrupted'; reason: string } // camera interrupted, app sent to the background, overheating
  | { type: 'skip'; at?: number } // leave this pose out (a partial session)
  | { type: 'settings'; patch: Partial<Pick<CaptureSettings, 'countdownSeconds' | 'timed' | 'waitForVoice'>> } // changed on the camera itself
  | { type: 'stop' } // end the sequence now and review what was taken
  | { type: 'retake'; pose: PoseId }
  | { type: 'accept'; pose: PoseId; accepted: boolean }
  | { type: 'commit' }
  | { type: 'committed' };

export function startCapture(queue: PoseId[], settings: Partial<CaptureSettings> = {}): Capture {
  return { phase: { kind: 'prepare' }, queue, index: 0, shots: [], skipped: [], held: false, settings: { ...CAPTURE_DEFAULTS, ...settings }, last: null, issues: ['noBody'], error: null };
}

const say = (text: string): Cue => ({ kind: 'say', text });
/** Whether a countdown waits for its announcement: never with the plain timer. */
const waits = (c: Capture) => c.settings.waitForVoice && !c.settings.timed;
const live = (p: Phase) => p.kind === 'preview' || p.kind === 'countdown';
export const currentPose = (c: Capture) => c.queue[c.index];
/** The seconds a countdown shows: all of them while its announcement is still being said. */
export const secondsLeft = (c: Capture, now: number) => (c.phase.kind !== 'countdown' ? 0
  : waits(c) && !c.phase.voiced ? c.settings.countdownSeconds
  : Math.max(0, Math.ceil((c.phase.endsAt - now) / 1000)));

/** After a photo or a skip: the next pose in the queue not yet taken or skipped, or the final review. */
function advance(c: Capture, cues: Cue[], at?: number): { state: Capture; cues: Cue[] } {
  const open = (p: PoseId) => !c.shots.some((x) => x.pose === p) && !c.skipped.includes(p);
  const next = c.queue.findIndex((p, i) => i > c.index && open(p));
  if (next < 0) return { state: { ...c, held: false, phase: { kind: 'final' } }, cues: [...cues, say('All done. Check your photos.')] };
  // The plain timer goes straight on to the next pose's countdown (unless the person stopped it).
  const phase: Phase = c.settings.timed && !c.held && at !== undefined ? { kind: 'countdown', endsAt: at + c.settings.countdownSeconds * 1000, auto: false, beeped: null } : { kind: 'preview', steadySince: null };
  return { state: { ...c, index: next, held: false, phase }, cues: [...cues, say(`Next: ${POSE_SPOKEN[c.queue[next]]}`)] };
}

const POSE_SPOKEN: Record<PoseId, string> = {
  'front-relaxed': 'front, relaxed. Face the phone.',
  'side-relaxed-right': 'right side, relaxed. Turn so your right side faces the phone.',
  'side-relaxed-left': 'left side, relaxed. Turn so your left side faces the phone.',
  'back-relaxed': 'back, relaxed. Turn your back to the phone.',
  'front-double-biceps': 'front double biceps. Face the phone.',
  'back-double-biceps': 'back double biceps. Turn your back to the phone.',
  unknown: 'next photo.',
};

export function step(c: Capture, e: Event): { state: Capture; cues: Cue[] } {
  const same = { state: c, cues: [] as Cue[] };
  switch (e.type) {
    case 'permission':
      if (e.status === 'granted') return c.phase.kind === 'prepare' || c.phase.kind === 'permission' ? { state: { ...c, phase: { kind: 'preview', steadySince: null } }, cues: [say(`First: ${POSE_SPOKEN[currentPose(c)]}`)] } : same;
      return { state: { ...c, phase: { kind: 'permission', status: e.status } }, cues: [] };

    case 'frame': {
      if (!live(c.phase)) return { state: { ...c, last: e.signals }, cues: [] };
      const a = assess(e.signals, c.settings);
      const base = { ...c, last: e.signals, issues: a.issues };
      if (c.phase.kind === 'preview') {
        if (!c.settings.auto || c.settings.timed || c.held) return { state: base, cues: [] };
        if (!a.ready) return { state: { ...base, phase: { kind: 'preview', steadySince: null } }, cues: [] };
        const since = c.phase.steadySince ?? e.at;
        if (e.at - since < c.settings.holdMs) return { state: { ...base, phase: { kind: 'preview', steadySince: since } }, cues: [] };
        return { state: { ...base, phase: { kind: 'countdown', endsAt: e.at + c.settings.countdownSeconds * 1000, auto: true, beeped: null } }, cues: [say(`Hold still. ${c.settings.countdownSeconds} seconds.`), { kind: 'haptic', style: 'light' }] };
      }
      // An automatic countdown stops as soon as the checks fail; a manual one is the person's call.
      if (c.phase.kind === 'countdown' && c.phase.auto && !a.ready) {
        return { state: { ...base, phase: { kind: 'preview', steadySince: null } }, cues: [say(`Paused. ${ISSUE_TEXT[a.issues[0]]}.`), { kind: 'haptic', style: 'warning' }] };
      }
      return { state: base, cues: [] };
    }

    case 'shutter':
      if (c.phase.kind === 'preview') {
        if (c.settings.countdownSeconds <= 0) return { state: { ...c, phase: { kind: 'capturing' } }, cues: [{ kind: 'shutter' }] };
        return { state: { ...c, held: c.settings.timed ? false : c.held, phase: { kind: 'countdown', endsAt: e.at + c.settings.countdownSeconds * 1000, auto: false, beeped: null } }, cues: [say(`${c.settings.countdownSeconds} seconds.`)] };
      }
      // Pressed during a countdown: take it now.
      if (c.phase.kind === 'countdown') return { state: { ...c, phase: { kind: 'capturing' } }, cues: [{ kind: 'shutter' }] };
      return same;

    case 'cancel':
      // Stopped by the person: hands-free waits for the shutter (or the next pose) instead of starting again.
      return c.phase.kind === 'countdown' ? { state: { ...c, held: c.settings.auto || c.settings.timed, phase: { kind: 'preview', steadySince: null } }, cues: [say(c.settings.auto ? 'Countdown stopped. Press the shutter when ready.' : 'Countdown stopped.')] } : same;

    case 'spoken': {
      // The countdown's own announcement is over (not an older line): it counts from now.
      if (c.phase.kind !== 'countdown' || c.phase.voiced) return same;
      if (e.saidAt < c.phase.endsAt - c.settings.countdownSeconds * 1000) return same;
      return { state: { ...c, phase: { ...c.phase, endsAt: e.at + c.settings.countdownSeconds * 1000, beeped: null, voiced: true } }, cues: [] };
    }

    case 'tick': {
      if (c.phase.kind !== 'countdown') return same;
      if (waits(c) && !c.phase.voiced) return same; // still announcing
      const left = Math.ceil((c.phase.endsAt - e.at) / 1000);
      if (left <= 0) return { state: { ...c, phase: { kind: 'capturing' } }, cues: [{ kind: 'shutter' }] };
      // One beep per second in the last three, however often the clock ticks.
      if (left > 3 || c.phase.beeped === left) return same;
      return { state: { ...c, phase: { ...c.phase, beeped: left } }, cues: [{ kind: 'beep', final: false }] };
    }

    case 'captured': {
      if (c.phase.kind !== 'capturing') return same; // late or repeated: one photo per pose
      const pose = currentPose(c);
      const shot: Shot = { pose, uri: e.uri, capturedAt: new Date(e.at).toISOString(), quality: qualityOf(c.last, c.settings), mirrored: e.mirrored, accepted: null };
      const next = { ...c, shots: [...c.shots.filter((x) => x.pose !== pose), shot] };
      return advance(next, [{ kind: 'beep', final: true }, { kind: 'haptic', style: 'success' }], e.at);
    }

    case 'captureFailed':
      return c.phase.kind === 'capturing' ? { state: { ...c, phase: { kind: 'preview', steadySince: null }, error: e.message }, cues: [say('The photo failed. Try again.'), { kind: 'haptic', style: 'warning' }] } : same;

    case 'interrupted':
      if (!live(c.phase) && c.phase.kind !== 'capturing') return same;
      return { state: { ...c, phase: { kind: 'preview', steadySince: null }, error: e.reason }, cues: c.phase.kind === 'countdown' ? [say('Paused.')] : [] };

    case 'skip':
      return live(c.phase) ? advance({ ...c, skipped: [...c.skipped, currentPose(c)], held: c.phase.kind !== 'countdown', phase: { kind: 'preview', steadySince: null } }, [], e.at) : same;

    case 'settings':
      return { state: { ...c, settings: { ...c.settings, ...e.patch } }, cues: [] };

    case 'stop':
      return live(c.phase) || c.phase.kind === 'prepare' ? { state: { ...c, phase: { kind: 'final' } }, cues: [] } : same;

    case 'retake': {
      if (c.phase.kind !== 'final') return same;
      const i = c.queue.indexOf(e.pose);
      if (i < 0) return same;
      return { state: { ...c, index: i, shots: c.shots.filter((x) => x.pose !== e.pose), skipped: c.skipped.filter((p) => p !== e.pose), phase: { kind: 'preview', steadySince: null } }, cues: [say(`Again: ${POSE_SPOKEN[e.pose]}`)] };
    }

    case 'accept':
      return c.phase.kind === 'final' ? { state: { ...c, shots: c.shots.map((x) => (x.pose === e.pose ? { ...x, accepted: e.accepted } : x)) }, cues: [] } : same;

    case 'commit':
      return c.phase.kind === 'final' && c.shots.length ? { state: { ...c, phase: { kind: 'committing' } }, cues: [] } : same;

    case 'committed':
      return c.phase.kind === 'committing' ? { state: { ...c, phase: { kind: 'done' } }, cues: [] } : same;
  }
}
