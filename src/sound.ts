// Timer sounds and cues. The audio session "ducks" other apps: Spotify or Apple Music gets
// quieter only while a cue plays, and expo-audio restores it when the cue finishes. Each countdown
// is one file, so music dips once per countdown rather than on every tick.
import { createAudioPlayer, setAudioModeAsync, setIsAudioActiveAsync, type AudioPlayer } from 'expo-audio';
import * as Haptics from 'expo-haptics';
import * as Notifications from 'expo-notifications';
import * as Speech from 'expo-speech';
import { AppState, Platform } from 'react-native';

import type { Cue } from './domain/types';
import { downloadVoice, voiceUri } from './storage';
import { useStore } from './store';
import { countdownSound, installSounds } from './notifySounds';
import { pack, type Clip } from './voices';

const S = {
  tick: require('../assets/sounds/tick.wav'),
  end: require('../assets/sounds/end.wav'),
  phase: require('../assets/sounds/phase.wav'),
  silence: require('../assets/sounds/silence.wav'),
  keepalive: require('../assets/sounds/keepalive.wav'),
  'count3-end': require('../assets/sounds/count3-end.m4a'),
  'count5-end': require('../assets/sounds/count5-end.m4a'),
  'count10-end': require('../assets/sounds/count10-end.m4a'),
  'count15-end': require('../assets/sounds/count15-end.m4a'),
  'count3-phase': require('../assets/sounds/count3-phase.m4a'),
  'count5-phase': require('../assets/sounds/count5-phase.m4a'),
  'count10-phase': require('../assets/sounds/count10-phase.m4a'),
  'count15-phase': require('../assets/sounds/count15-phase.m4a'),
};
export type Sound = keyof typeof S;

const players = new Map<string, AudioPlayer>();
let current: AudioPlayer | null = null;
let ready = false;
let cap: ReturnType<typeof setTimeout> | null = null;

// Two ways to share the audio with other apps. "duck" lowers their music while a cue plays (and lets it
// come back after); "mix" leaves it untouched, for the silent loop that keeps the app awake.
let mode: 'duck' | 'mix' | null = null;
async function audioMode(m: 'duck' | 'mix') {
  if (mode === m) return;
  mode = m;
  try {
    await setAudioModeAsync({ playsInSilentMode: true, interruptionMode: m === 'duck' ? 'duckOthers' : 'mixWithOthers', shouldPlayInBackground: true });
  } catch {}
}

export async function prepareAudio() {
  if (ready) return;
  ready = true;
  await audioMode(keeper ? 'mix' : 'duck');
}

let keeper: AudioPlayer | null = null;
let keeperSub: { remove(): void } | null = null;
/**
 * A silent loop that keeps the app running during a workout or cardio session, with the phone locked
 * or another app in front, so the rest countdown and its sounds play on time (iOS gives running time
 * to apps that play audio). It mixes with other audio, so music is not touched.
 *
 * The loop is 20 seconds long: a 0.1 s clip looped by expo-audio ran dry after about a second on the
 * iPhone ("waiting with no item to play"), and iOS then suspended the app as soon as it left the screen.
 */
export async function keepAlive(on: boolean) {
  if (on && keeper) {
    // Back after an interruption (a call): start the loop again.
    try { if (!keeper.playing) keeper.play(); } catch {}
    return;
  }
  if (on) {
    await audioMode('mix');
    try {
      const k = createAudioPlayer(S.keepalive);
      k.loop = true;
      k.play();
      keeper = k;
      // If the loop stops by itself while it is still wanted, it is started again at once; without it
      // iOS suspends the app within a second of it leaving the screen.
      keeperSub = k.addListener('playbackStatusUpdate', (st: any) => {
        if (keeper !== k || st?.playing !== false || !st?.isLoaded) return;
        setTimeout(() => { try { if (keeper === k && !k.playing) k.play(); } catch {} }, 250);
      });
    } catch {}
  } else if (keeper) {
    try { keeperSub?.remove(); keeper.pause(); (keeper as any).remove?.(); } catch {}
    keeperSub = null;
    keeper = null;
    ducked = false;
    await audioMode('duck');
  }
}
/** Whether the app is being kept awake (its sounds then play in the background, no notification needed). */
export const awake = () => !!keeper;

// Music dips for a cue or the coach's voice. iOS lowers other apps' audio when the session is *activated*
// with the duck option and brings it back when the session is deactivated (Apple, AVAudioSession
// duckOthers); switching the option on a session that is already active does nothing. While the
// keep-awake loop holds the session open, it is closed and reopened around each cue. The app stays
// running meanwhile (background location, keepAlive.ts) and the loop starts again right after.
let ducked = false;
let duckQueue: Promise<void> = Promise.resolve();
function duck(on: boolean) {
  duckQueue = duckQueue.then(async () => {
    if (!keeper || ducked === on) return;
    ducked = on;
    try {
      await setIsAudioActiveAsync(false);
      await audioMode(on ? 'duck' : 'mix');
      await setIsAudioActiveAsync(true);
    } catch {}
    try { keeper?.play(); } catch {}
  });
  return duckQueue;
}

function player(key: string, source: number | string) {
  let p = players.get(key);
  if (!p) {
    p = createAudioPlayer(typeof source === 'string' ? { uri: source } : source);
    players.set(key, p);
  }
  return p;
}

/** Plays once the file is loaded: a clip asked for before it is ready would otherwise stay silent. */
function whenLoaded(p: AudioPlayer, go: () => void) {
  if ((p as any).isLoaded !== false) return go();
  let done = false;
  const once = () => {
    if (done) return;
    done = true;
    sub.remove();
    go();
  };
  const sub = p.addListener('playbackStatusUpdate', (st: any) => st?.isLoaded && once());
  setTimeout(once, 1500);
}

function start(key: string, source: number | string, seconds?: number, full = false) {
  const { sound, volume } = useStore.getState().timer;
  if (!sound || volume <= 0) return;
  try {
    current?.pause();
    const p = player(key, source);
    // Voices are recorded far quieter than the beeps, so they always play at full volume.
    p.volume = full ? 1 : volume;
    current = p;
    if (cap) clearTimeout(cap);
    cap = seconds ? setTimeout(() => current === p && stopCue(), seconds * 1000) : null;
    const kept = keeper && key !== 'silence';
    if (kept) {
      const sub = p.addListener('playbackStatusUpdate', (st: any) => {
        if (!st?.didJustFinish) return;
        sub.remove();
        if (current === p) current = null;
        if (!current) duck(false);
      });
    }
    whenLoaded(p, () => {
      if (current !== p) return;
      const go = () => { if (current === p) p.seekTo(0).then(() => p.play()).catch(() => p.play()); };
      if (kept) duck(true).then(go);
      else go();
    });
  } catch {}
}

/** Stops whatever cue is playing (pausing or skipping a rest); the music comes back up. */
export function stopCue() {
  try {
    current?.pause();
  } catch {}
  current = null;
  if (keeper) duck(false);
}

export function buzz(kind: 'tick' | 'end') {
  if (!useStore.getState().timer.haptics || Platform.OS === 'web') return;
  if (kind === 'tick') Haptics.selectionAsync().catch(() => {});
  else Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
}

export function play(name: Sound) {
  buzz(name === 'tick' ? 'tick' : 'end');
  start(name, S[name]);
}

// English male iPhone voices, most natural first. The novelty voices (Grandpa, Rocko...) are left out.
const MALE = ['Evan', 'Nathan', 'Aaron', 'Arthur', 'Daniel', 'Tom', 'Alex', 'Oliver', 'Gordon', 'Rishi', 'Fred'];
const isEnglish = (v: Speech.Voice) => /^en[-_]/i.test(v.language);
const maleRank = (v: Speech.Voice) => {
  const i = MALE.findIndex((n) => v.name.startsWith(n));
  return (i < 0 ? 100 : i) - (v.quality === Speech.VoiceQuality.Enhanced ? 50 : 0);
};

let voices: Speech.Voice[] | null = null;
/** The phone's English voices, male ones first (better quality first among them). */
export async function englishVoices() {
  if (!voices?.length) {
    try {
      voices = (await Speech.getAvailableVoicesAsync()).filter(isEnglish).sort((a, b) => maleRank(a) - maleRank(b) || a.name.localeCompare(b.name));
    } catch {
      voices = [];
    }
  }
  return voices;
}

/**
 * The voice to speak with: the one picked in settings, else the best English male voice. Naming the
 * voice matters: asking only for "en-US" can fall back to the phone's own language voice (a French
 * voice reading English).
 */
async function voiceFor() {
  const all = await englishVoices();
  const picked = useStore.getState().timer.voiceId;
  return (all.find((v) => v.identifier === picked) ?? all.find((v) => maleRank(v) < 100) ?? all.find((v) => v.language === 'en-US') ?? all[0])?.identifier;
}
englishVoices();

/**
 * Speaks a short line in an English iPhone voice. Music dips while it talks; a silent clip played
 * afterwards hands the audio session back so the music comes up again.
 */
export function say(text: string) {
  const { sound, volume } = useStore.getState().timer;
  if (!sound || volume <= 0) return;
  buzz('end');
  voiceFor().then(async (voice) => {
    // While kept awake the session is open, so the music is lowered by reopening it (duck above), and
    // brought back up afterwards; otherwise a silent clip hands the session back.
    const after = () => { if (keeper) duck(false); else start('silence', S.silence); };
    if (keeper) await duck(true);
    try {
      Speech.stop();
      Speech.speak(text, { language: 'en-US', voice, rate: 0.95, volume, useApplicationAudioSession: true, onDone: after, onStopped: after, onError: after });
    } catch {}
  });
}

/** One file holding N ticks and the closing tone; N is rounded down to an available length. */
export function playCountdown(seconds: number, ending: 'end' | 'phase') {
  const n = [15, 10, 5, 3].find((x) => x <= seconds);
  start(n ? `count${n}-${ending}` : ending, n ? S[`count${n}-${ending}` as Sound] : S[ending]);
}

/** Clips of a pack the user kept in rotation (all of them when every clip was removed). */
export function keptClips(cue: Cue) {
  const muted = useStore.getState().timer.muted ?? [];
  const p = pack(cue);
  const kept = p.clips.filter((c) => !muted.includes(c.id));
  return kept.length ? kept : p.clips;
}

function clipSource(cue: Cue, clip: Clip) {
  const local = pack(cue).remote ? voiceUri(clip.id) : null;
  // The key changes once a clip is downloaded, so a player made from the web address is not reused.
  return { key: `${clip.id}:${local ? 'file' : 'src'}`, source: local ?? clip.source };
}

let restoreMix: ReturnType<typeof setTimeout> | null = null;
async function playClipNow(cue: Cue, clip: Clip) {
  const { key, source } = clipSource(cue, clip);
  if (useStore.getState().timer.pauseMusic) {
    // Music pauses for the clip and comes back when the session is released after it.
    try { await setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'doNotMix', shouldPlayInBackground: true }); } catch {}
    if (restoreMix) clearTimeout(restoreMix);
    restoreMix = setTimeout(() => {
      setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'duckOthers', shouldPlayInBackground: true }).catch(() => {});
    }, ((clip.seconds ?? 4) + 0.5) * 1000);
  }
  start(key, source, clip.seconds, true);
}

/** Loads the kept clips of a pack ahead of time, so the one picked plays the moment it is due. */
export function preloadVoices(cue: Cue) {
  if (cue === 'beeps') return;
  for (const clip of keptClips(cue)) {
    const { key, source } = clipSource(cue, clip);
    try { player(key, source); } catch {}
  }
}

/** A random kept clip from the chosen voice pack: the downloaded copy when there is one. */
export function playVoice(cue: Cue) {
  const clips = keptClips(cue);
  if (!clips.length) return play('end');
  buzz('end');
  playClipNow(cue, clips[Math.floor(Math.random() * clips.length)]);
}

/** Plays one clip, for listening before keeping or removing it. */
export function playClip(cue: Cue, clipId: string) {
  const clip = pack(cue).clips.find((c) => c.id === clipId);
  if (clip) playClipNow(cue, clip);
}

export function packReady(cue: Cue) {
  const p = pack(cue);
  return !p.remote || Platform.OS === 'web' || p.clips.every((c) => voiceUri(c.id));
}

/** Downloads a coach pack onto the phone so it plays offline. */
export async function downloadPack(cue: Cue, progress?: (done: number, total: number) => void) {
  const p = pack(cue);
  let done = 0;
  for (const c of p.clips) {
    if (!voiceUri(c.id)) await downloadVoice(c.id, c.source as string);
    progress?.(++done, p.clips.length);
  }
}

// A notification is the backstop when the phone is locked or the app is in the background.
// Timer notifications are the backstop for a locked phone: in the app the timer beeps itself, so they
// stay silent there. Reminders always show.
Notifications.setNotificationHandler?.({
  handleNotification: async (n) => {
    const timer = (n.request.content.data as any)?.kind === 'timer' && AppState.currentState === 'active';
    return { shouldShowBanner: !timer, shouldShowList: !timer, shouldPlaySound: !timer, shouldSetBadge: false };
  },
});

let scheduled: string | null = null;
/** The rest-end alert's fixed id: the Lock Screen rest buttons (RestIntent.swift) move or cancel it by this id. */
const REST_END_ID = 'beyond-rest-end';
/**
 * A notification that sounds the countdown so it ends exactly at `at`: it fires `lead` seconds early
 * (rounded down to a countdown length that exists) with that countdown as its sound.
 */
export async function scheduleEnd(at: number, title: string, body: string, lead = 5, ending: 'end' | 'phase' = 'end') {
  if (Platform.OS === 'web') return;
  await cancelEnd();
  const sound = countdownSound(lead, ending);
  const seconds = Math.round((at - Date.now()) / 1000) - sound.seconds;
  if (seconds < 2) return;
  try {
    await installSounds();
    const perm = await Notifications.getPermissionsAsync();
    if (!perm.granted && perm.canAskAgain) await Notifications.requestPermissionsAsync();
    scheduled = await Notifications.scheduleNotificationAsync({
      identifier: REST_END_ID,
      // lead: seconds the alert fires before the end (its countdown sound), read by RestIntent to move it.
      content: { title, body, sound: sound.file, data: { kind: 'timer', lead: sound.seconds }, interruptionLevel: 'timeSensitive' },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds },
    });
  } catch {}
}

export async function cancelEnd() {
  if (!scheduled) return;
  const id = scheduled;
  scheduled = null;
  await Notifications.cancelScheduledNotificationAsync(id).catch(() => {});
}
