// Timer sounds and cues. The audio session "ducks" other apps: Spotify or Apple Music gets
// quieter only while a cue plays, and expo-audio restores it when the cue finishes. Each countdown
// is one file, so music dips once per countdown rather than on every tick.
import { createAudioPlayer, setAudioModeAsync, setIsAudioActiveAsync, type AudioPlayer } from 'expo-audio';
import * as Haptics from 'expo-haptics';
import * as Notifications from 'expo-notifications';
import * as Speech from 'expo-speech';
import { AppState, Platform } from 'react-native';

import type { Cue } from './domain/types';
import { yondSays } from './domain/yondVoice';
import { downloadVoice, voiceUri } from './storage';
import { useStore } from './store';
import { countdownSound, installSounds } from './notifySounds';
import { pack, type Clip } from './voices';
import { recorded, secondsOf, yondLine } from './yondLine';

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
const subs = new Map<AudioPlayer, { remove(): void }>();
let starts = 0; // counts plays, so a check made for one start never clears a later one
let current: AudioPlayer | null = null;
let ready = false;
let cap: ReturnType<typeof setTimeout> | null = null;

// Three ways to share the audio with other apps. "duck" lowers their music while a cue plays (and lets it
// come back after); "mix" leaves it untouched, for the silent loop that keeps the app awake; "quiet" leaves it
// untouched too and is silent when the phone is on silent, for the opening.
let mode: 'duck' | 'mix' | 'quiet' | null = null;
async function audioMode(m: 'duck' | 'mix' | 'quiet') {
  if (mode === m) return;
  mode = m;
  try {
    await setAudioModeAsync({ playsInSilentMode: m !== 'quiet', interruptionMode: m === 'duck' ? 'duckOthers' : 'mixWithOthers', shouldPlayInBackground: m !== 'quiet' });
  } catch {}
}

export async function prepareAudio() {
  if (ready) return;
  ready = true;
  await audioMode(keeper ? 'mix' : 'duck');
}

// The deck's own small sounds: a wheel's click and iron settling. They are not cues: they play over other apps'
// music without lowering it, and never over a beep or the voice. Several players of each in turn, each rewound
// once it has sounded, so the next one starts at once.
const FX = {
  click: { file: require('../assets/sounds/click.wav'), players: 6, gap: 90, ms: 60 },
  clank: { file: require('../assets/sounds/clank.wav'), players: 3, gap: 200, ms: 420 },
};
const fx = new Map<keyof typeof FX, { players: AudioPlayer[]; n: number; at: number }>();
function loadFx() {
  if (fx.size || Platform.OS === 'web') return;
  try {
    for (const name of ['click', 'clank'] as const) fx.set(name, { players: Array.from({ length: FX[name].players }, () => createAudioPlayer(FX[name].file, { keepAudioSessionActive: true })), n: 0, at: 0 });
  } catch {}
}
/** A wheel passed a value (`click`), or the load settled (`clank`). Follows the Sound switch, its volume and
 *  its own switch. Each play makes iOS open the audio session again and holds the app meanwhile, so `gap` keeps
 *  a fast spin from asking for one after another. */
export function touch(name: keyof typeof FX) {
  const { sound, volume, wheelSounds } = useStore.getState().timer;
  const own = fx.get(name), now = Date.now();
  // Only while the keep-awake loop holds the audio open to share: otherwise one click would dip the music.
  if (!own || !sound || wheelSounds === false || volume <= 0 || !keeper || ducked || switching || current || speaking > 0 || now - own.at < FX[name].gap) return;
  const p = own.players[own.n++ % own.players.length];
  own.at = now;
  try {
    p.volume = volume;
    p.play();
    setTimeout(() => { p.seekTo(0).catch(() => {}); }, FX[name].ms);
  } catch {}
}

/** How long the opening waits for its sound to be heard before it goes on without it, in milliseconds. */
const OPENING_WAIT = 900;
/**
 * The opening's sound, with the Sound switch and its volume. `heard` is called once, with how many seconds in it is, when
 * it is really playing (iOS takes a moment to open the audio), or with 0 when there will be none. Returns how to end it.
 */
export function playOpening(heard: (seconds: number) => void) {
  const { sound, volume } = useStore.getState().timer;
  let p: AudioPlayer | null = null, sub: { remove(): void } | null = null, begun = false;
  const begin = (seconds: number) => { if (!begun) { begun = true; clearTimeout(late); heard(seconds); } };
  const stop = () => {
    begun = true;
    clearTimeout(late);
    sub?.remove();
    try { p?.pause(); p?.remove(); } catch {}
    p = null;
    if (mode === 'quiet') audioMode(keeper ? 'mix' : 'duck');
  };
  // Not heard in time: the opening goes on in silence, rather than with drums that fall beside the lines.
  const late = setTimeout(() => { const go = !begun; stop(); if (go) heard(0); }, sound && volume > 0 && Platform.OS !== 'web' ? OPENING_WAIT : 0);
  if (!sound || volume <= 0 || Platform.OS === 'web') return stop;
  audioMode('quiet').then(() => {
    if (begun) return;
    try {
      const mine = p = createAudioPlayer(require('../assets/sounds/opening.m4a'), { updateInterval: 50 });
      mine.volume = volume;
      sub = mine.addListener('playbackStatusUpdate', (st: any) => { if (st?.playing && st.currentTime > 0) begin(st.currentTime); });
      mine.play();
    } catch {}
  });
  return stop;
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
    loadFx();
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
/** While the session is closed and reopened: a click then would open it early, still lowering the music. */
let switching = false;
let duckQueue: Promise<void> = Promise.resolve();
function duck(on: boolean) {
  duckQueue = duckQueue.then(async () => {
    if (!keeper || ducked === on) return;
    ducked = on;
    switching = true;
    try {
      await setIsAudioActiveAsync(false);
      await audioMode(on ? 'duck' : 'mix');
      await setIsAudioActiveAsync(true);
    } catch {}
    try { keeper?.play(); } catch {}
    switching = false;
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

// One lane for the voice and the sounds, so neither cuts the other off: a line waits for the sound that
// is playing to finish, and a sound asked for while the voice speaks plays once the line is said.
// Ducking and handing the audio back happen only when both are quiet (closing the audio session in the
// middle of a line stopped the voice; the silent hand-back clip stopped a beep).
let speaking = 0; // lines being said or waiting their turn
let gen = 0; // stopCue moves it on: whatever was waiting before is dropped
let lane: Promise<void> = Promise.resolve();
let wave = 0; // the newest `latest` line

/** Resolves when this sound has finished (or was stopped or replaced); never waits past its length. */
function finished(p: AudioPlayer): Promise<void> {
  if (current !== p) return Promise.resolve();
  return new Promise((resolve) => {
    let done = false;
    const end = () => { if (done) return; done = true; sub.remove(); clearTimeout(t); resolve(); };
    const sub = p.addListener('playbackStatusUpdate', (st: any) => { if (st?.didJustFinish || current !== p) end(); });
    const left = Math.max(0, (p.duration || 0) - (p.currentTime || 0));
    const t = setTimeout(end, (left > 0 ? left + 0.5 : 4) * 1000);
  });
}

/**
 * expo-audio closes the audio session 0.1 s after any player ends or pauses, when no other is playing
 * (AudioModule.deactivateSession). A line begun in that moment is silenced with it, and one begun later speaks
 * into a closed session: in the photo camera only the first line, with no sound before it, was heard. So a line
 * lets that pass, then opens the session itself. While the keep-awake loop plays the session is never closed.
 */
const CLOSES_MS = 300;
let quietAt = 0; // when a player last ended or was paused
async function openSession() {
  if (keeper || Platform.OS === 'web') return;
  const left = quietAt + CLOSES_MS - Date.now();
  if (left > 0) await new Promise((r) => setTimeout(r, left));
  await audioMode('duck');
  try { await setIsAudioActiveAsync(true); } catch {}
}

/** Both quiet: the music comes back up. */
function release() {
  if (speaking > 0 || current || waiting) return;
  if (keeper) duck(false);
  else startNow('silence', S.silence);
}

interface Play {
  /** A clip of known length is cut there. */
  seconds?: number;
  /** At full volume, whatever the setting. */
  full?: boolean;
  /** When its first moment should be heard; begun later, it starts as far in as it is late, `most` seconds at most. */
  from?: number; most?: number;
  /** Held up by a line: whether it is still worth playing then. */
  still?: () => boolean;
}
function start(key: string, source: number | string, how: Play = {}) {
  const { sound, volume } = useStore.getState().timer;
  if (!sound || volume <= 0) return;
  if (speaking > 0) {
    const g = gen;
    lane = lane.then(() => {
      if (g !== gen) return;
      if (!how.still || how.still()) startNow(key, source, how);
    });
    return;
  }
  startNow(key, source, how);
}

function startNow(key: string, source: number | string, { seconds, full, from, most = 0 }: Play = {}) {
  const { volume } = useStore.getState().timer;
  try {
    current?.pause();
    const p = player(key, source);
    // Voices are recorded far quieter than the beeps, so they always play at full volume.
    p.volume = full ? 1 : volume;
    current = p;
    if (cap) clearTimeout(cap);
    // A clip of known length is cut there (some files carry trailing silence); only this clip, not a line waiting.
    cap = seconds ? setTimeout(() => { if (current !== p) return; try { p.pause(); } catch {} quietAt = Date.now(); current = null; release(); }, seconds * 1000) : null;
    const kept = keeper && key !== 'silence';
    subs.get(p)?.remove(); // one listener per player (players are reused)
    const sub = p.addListener('playbackStatusUpdate', (st: any) => {
      if (!st?.didJustFinish) return;
      quietAt = Date.now();
      sub.remove();
      subs.delete(p);
      if (current === p) current = null;
      if (kept) release();
    });
    subs.set(p, sub);
    whenLoaded(p, () => {
      if (current !== p) return;
      const go = () => {
        if (current !== p) return;
        const id = ++starts;
        const late = from === undefined ? 0 : Math.min(most, (Date.now() - from) / 1000);
        // Made ready before (countdownTo): nothing left to wait for.
        if (from !== undefined && late < 0.04 && (p.currentTime || 0) < 0.01) p.play();
        else p.seekTo(Math.max(0, late), 0, 0).then(() => p.play()).catch(() => p.play());
        // A clip that never starts (a voice clip offline) must not hold up the voice or keep music low;
        // only this start is checked, not a later restart of the same player.
        setTimeout(() => { if (current === p && starts === id && !p.playing) { current = null; release(); } }, 2500);
      };
      if (kept) duck(true).then(go);
      else go();
    });
  } catch {}
}

/** Stops whatever cue or line is playing, and anything waiting (pausing or skipping a rest); the music comes back up. */
export function stopCue() {
  gen++;
  if (waiting) { clearTimeout(waiting); waiting = null; }
  try { Speech.stop(); } catch {}
  try { yond?.pause(); } catch {}
  try {
    current?.pause();
  } catch {}
  quietAt = Date.now();
  current = null;
  if (keeper) duck(false);
}

export function buzz(kind: 'tick' | 'end' | 'boom') {
  if (!useStore.getState().timer.haptics || Platform.OS === 'web') return;
  if (kind === 'tick') Haptics.selectionAsync().catch(() => {});
  else if (kind === 'boom') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
  else Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
}

export function play(name: Sound) {
  buzz(name === 'tick' ? 'tick' : 'end');
  const at = Date.now();
  // A tick held up by a line more than a second is not played late; other sounds are.
  start(name, S[name], { still: () => name !== 'tick' || Date.now() - at <= 1000 });
}

// The phone's voice, for the camera and for a sentence with a word Yond never recorded: an English male one, most natural first. Naming it matters:
// asking only for "en-US" can fall back to the phone's own language voice (a French voice reading English).
const MALE = ['Evan', 'Nathan', 'Aaron', 'Arthur', 'Daniel', 'Tom', 'Alex', 'Oliver', 'Gordon', 'Rishi', 'Fred'];
const maleRank = (v: Speech.Voice) => {
  const i = MALE.findIndex((n) => v.name.startsWith(n));
  return (i < 0 ? 100 : i) - (v.quality === Speech.VoiceQuality.Enhanced ? 50 : 0);
};
let phoneVoice: string | undefined;
async function voiceFor() {
  if (phoneVoice) return phoneVoice;
  try {
    const all = (await Speech.getAvailableVoicesAsync()).filter((v) => /^en[-_]/i.test(v.language)).sort((a, b) => maleRank(a) - maleRank(b) || a.name.localeCompare(b.name));
    phoneVoice = (all.find((v) => maleRank(v) < 100) ?? all.find((v) => v.language === 'en-US') ?? all[0])?.identifier;
  } catch {}
  return phoneVoice;
}

let yond: AudioPlayer | null = null;
/** Plays a line put together from his recordings, and resolves when it is over or was stopped. */
async function sayRecorded(clips: string[], g: number, volume: number) {
  const uri = await yondLine(clips);
  if (g !== gen) return;
  await new Promise<void>((resolve) => {
    // One player says line after line: until this one is heard, the news it brings may be the end of the one before.
    let begun = false, sub: { remove(): void } | null = null;
    const done = () => { clearTimeout(t); sub?.remove(); quietAt = Date.now(); resolve(); };
    const t = setTimeout(done, (secondsOf(clips) + 2) * 1000);
    try {
      if (yond) yond.replace(uri); else yond = createAudioPlayer(uri, { updateInterval: 100 });
      yond.volume = volume;
      sub = yond.addListener('playbackStatusUpdate', (st: any) => { if (st?.playing && !st.didJustFinish) begun = true; if (g !== gen || (begun && (st?.didJustFinish || (st?.playing === false && !st?.isBuffering)))) done(); });
      yond.play();
    } catch { done(); }
  });
}

/**
 * Says a short line after the line or sound before it has finished: `yond` in his own voice (domain/yondVoice.ts), which is
 * cardio's alone, otherwise in the phone's. It resolves once it has been said in full (or was stopped). Music dips while it talks and comes back up
 * when nothing else is playing.
 */
export function say(text: string, opts: { latest?: boolean; yond?: boolean } = {}): Promise<void> {
  const { sound, volume } = useStore.getState().timer;
  if (!sound || volume <= 0) return Promise.resolve();
  buzz('end');
  const g = gen;
  // `latest`: a line that only describes the moment (hands-free capture, a voice sample); if a newer
  // such line is asked for before its turn, it is dropped rather than said late. A line being said is
  // never cut.
  const w = opts.latest ? ++wave : 0;
  speaking++;
  const mine = lane.then(async () => {
    if (g !== gen || (opts.latest && w !== wave)) return;
    // A beep or a clip ends first (not the silent hand-back clip, which only gives the audio back).
    if (current && current !== players.get('silence')) await finished(current);
    // The silent clip would close the session in the middle of the line when it ends.
    else if (current) { try { current.pause(); } catch {} current = null; quietAt = Date.now(); }
    for (const part of opts.yond ? yondSays(text, recorded) : [{ words: text }]) {
      if (g !== gen) return;
      const voice = 'words' in part ? await voiceFor() : undefined;
      if (g !== gen) return;
      if (keeper) await duck(true);
      else await openSession();
      if (g !== gen) return;
      if ('clips' in part) { await sayRecorded(part.clips, g, volume); continue; }
      await new Promise<void>((resolve) => {
        // Never wait forever on a lost callback: about half a second a word, and some margin.
        const t = setTimeout(resolve, (part.words.split(/\s+/).length * 0.5 + 3) * 1000);
        const done = () => { clearTimeout(t); resolve(); };
        try {
          Speech.speak(part.words, { language: 'en-US', voice, rate: 0.95, pitch: opts.yond ? 0.8 : 1, volume, useApplicationAudioSession: true, onDone: done, onStopped: done, onError: done });
        } catch { done(); }
      });
    }
  }).catch(() => {}).finally(() => { speaking--; release(); });
  lane = mine;
  return mine;
}

/** How long a line takes to say (the cardio coach starts one only if it ends before a countdown): his recordings are known, the phone's voice is guessed. */
export const lineSeconds = (text: string) => yondSays(text, recorded).reduce((n, x) => n + ('clips' in x ? secondsOf(x.clips) + 0.3 : x.words.split(/\s+/).length * 0.42 + 0.8), 0);

/** One file holding N ticks and the closing tone; N is rounded down to an available length. */
const countdownFile = (seconds: number, ending: 'end' | 'phase') => {
  const n = [15, 10, 5, 3].find((x) => x <= seconds) ?? 0;
  const key = (n ? `count${n}-${ending}` : ending) as Sound;
  return { n, key, source: S[key] };
};
/** Plays a countdown now (a sample, or the closing tone alone). */
export function playCountdown(seconds: number, ending: 'end' | 'phase') {
  const { key, source } = countdownFile(seconds, ending);
  start(key, source);
}

/** How long before its first beep `countdownTo` should be asked for. */
export const COUNTDOWN_READY = 1;
let waiting: ReturnType<typeof setTimeout> | null = null;
/**
 * A countdown whose closing tone falls exactly at `at`. Loading the file and lowering the music take a moment on
 * the phone (done at the first beep, they made every beep late), so both are done as soon as this is called and
 * only `play` is left for the first beep. Begun late all the same (held up by a line, or little time left), it
 * starts inside the file, so each beep still falls on its second. Says whether there will be one.
 */
export function countdownTo(at: number, seconds: number, ending: 'end' | 'phase') {
  const { sound, volume } = useStore.getState().timer;
  if (!sound || volume <= 0) return false;
  if (waiting) clearTimeout(waiting);
  const { n, key, source } = countdownFile(seconds, ending);
  const from = at - n * 1000;
  try { const p = player(key, source); if (current !== p) p.seekTo(0).catch(() => {}); } catch {}
  waiting = setTimeout(() => { waiting = null; start(key, source, { from, most: n }); release(); }, Math.max(0, from - Date.now()));
  if (keeper) duck(true);
  return true;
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
  start(key, source, { seconds: clip.seconds, full: true });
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
