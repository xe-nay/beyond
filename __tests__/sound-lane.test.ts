/// <reference types="jest" />
// The voice and the beeps share one lane (src/sound.ts): a line is never cut by a beep, a beep is never
// cut by the end of a line, and lines wait for each other instead of stopping the one being said.
type Listener = (st: unknown) => void;
type FakePlayer = { play: jest.Mock; pause: jest.Mock; listeners: Listener[]; source: unknown };
let players: FakePlayer[] = [];
let speak: jest.Mock;
let stop: jest.Mock;
const said = () => speak.mock.calls.map((c) => c[0]);
const finishLine = (i: number) => speak.mock.calls[i][1].onDone();
const flush = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
/** Past the moment expo-audio closes the audio session after a sound ends (sound.ts, openSession). */
const settle = async () => { await new Promise((r) => setTimeout(r, 340)); await flush(); };
const played = () => players.filter((p) => p.play.mock.calls.length > 0);

let sound: typeof import('../src/sound');
beforeEach(() => {
  jest.resetModules();
  // The modules sound.ts will load, fresh for each test.
  const Speech = require('expo-speech');
  speak = Speech.speak;
  stop = Speech.stop;
  players = [];
  require('expo-audio').createAudioPlayer.mockImplementation((source: unknown) => {
    const p: any = { play: jest.fn(), pause: jest.fn(), seekTo: jest.fn(() => Promise.resolve()), listeners: [] as Listener[], source, volume: 1, loop: false, playing: false, duration: 1, currentTime: 0 };
    p.addListener = jest.fn((_: string, f: Listener) => { p.listeners.push(f); return { remove: () => { p.listeners = p.listeners.filter((x: Listener) => x !== f); } }; });
    players.push(p);
    return p;
  });
  require('expo-audio').setIsAudioActiveAsync = jest.fn(() => Promise.resolve());
  sound = require('../src/sound');
});

test('a beep asked for while the voice speaks plays once the line is said', async () => {
  sound.say('Hold still. 5 seconds.');
  await flush();
  expect(said()).toEqual(['Hold still. 5 seconds.']);
  sound.play('tick');
  await flush();
  expect(played()).toHaveLength(0); // not over the voice
  finishLine(0);
  await flush();
  expect(played().length).toBeGreaterThan(0);
  expect(stop).not.toHaveBeenCalled();
});

test('the next line waits for the beep to finish, and for the line before it', async () => {
  sound.play('end');
  await flush();
  const beep = played()[0];
  sound.say('Next: back relaxed');
  sound.say('Hold still.');
  await flush();
  expect(said()).toEqual([]); // the beep is still playing
  beep.listeners.forEach((f) => f({ didJustFinish: true }));
  await settle();
  expect(said()).toEqual(['Next: back relaxed']);
  finishLine(0);
  await flush();
  expect(said()).toEqual(['Next: back relaxed', 'Hold still.']);
  expect(stop).not.toHaveBeenCalled(); // no line stopped another
  expect(beep.pause).not.toHaveBeenCalled(); // and the end of a line did not stop the beep
});

test('say resolves when the line is said in full; stopCue drops what was waiting', async () => {
  let done = false;
  sound.say('First').then(() => { done = true; });
  await flush();
  expect(done).toBe(false);
  finishLine(0);
  await flush();
  expect(done).toBe(true);
  sound.say('Second');
  sound.say('Third');
  await settle();
  sound.stopCue();
  speak.mock.calls[1][1].onStopped();
  await flush();
  expect(said()).toEqual(['First', 'Second']);
});

// Every beep was late: the file was loaded and the music lowered only when the first one was due.
test('a countdown is made ready ahead and starts exactly on its second, alongside music', async () => {
  jest.useFakeTimers({ now: new Date('2030-01-01T10:00:00Z'), doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] });
  const audio = require('expo-audio');
  await sound.keepAlive(true);
  const before = players.length;
  sound.countdownTo(Date.now() + 6000, 5, 'end'); // asked for one second before the first beep
  await flush();
  const file = players[before];
  expect(file.source).toBe(require('../assets/sounds/count5-end.m4a'));
  expect(audio.setAudioModeAsync).toHaveBeenLastCalledWith(expect.objectContaining({ interruptionMode: 'duckOthers' })); // the music is already down
  jest.advanceTimersByTime(999);
  await flush();
  expect(file.play).not.toHaveBeenCalled();
  (file as any).seekTo.mockClear();
  jest.advanceTimersByTime(1);
  expect(file.play).toHaveBeenCalledTimes(0); // the session is already open: only the queue's turn is left
  await flush();
  expect(file.play).toHaveBeenCalledTimes(1);
  expect((file as any).seekTo).not.toHaveBeenCalled(); // from its start, with nothing to wait for
  jest.useRealTimers();
});

test('a countdown stopped or moved before its first beep is never heard', async () => {
  jest.useFakeTimers({ now: new Date('2030-01-01T10:00:00Z'), doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] });
  sound.countdownTo(Date.now() + 6000, 5, 'end');
  sound.stopCue();
  jest.advanceTimersByTime(8000);
  await flush();
  expect(played()).toHaveLength(0);
  jest.useRealTimers();
});

test('a countdown held up by a line still falls on its seconds: it starts as far in as it is late', async () => {
  jest.useFakeTimers({ now: new Date('2030-01-01T10:00:00Z'), doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] });
  sound.say('Recover. Two minutes, easy jog.');
  await flush();
  sound.countdownTo(Date.now() + 5000, 5, 'phase');
  jest.advanceTimersByTime(0);
  jest.setSystemTime(new Date('2030-01-01T10:00:03.200Z')); // the line took 3.2 s: 1.8 s of the countdown left
  finishLine(0);
  await flush();
  const first = played()[0] as any;
  expect(first.source).toBe(require('../assets/sounds/count5-phase.m4a'));
  expect(first.seekTo.mock.calls.at(-1)[0]).toBeCloseTo(3.2, 2);
  jest.useRealTimers();
});

test('lines that only describe the moment: one overtaken before its turn is dropped, the one being said is not cut', async () => {
  sound.say('Hold still. 10 seconds.', { latest: true });
  await flush(); // being said
  sound.say('Paused. Step back a little.', { latest: true });
  sound.say('Hold still. 10 seconds.', { latest: true });
  await flush();
  finishLine(0);
  await flush();
  expect(said()).toEqual(['Hold still. 10 seconds.', 'Hold still. 10 seconds.']);
  expect(stop).not.toHaveBeenCalled();
});

// The photo camera: only the first line was heard. expo-audio closes the audio session 0.1 s after a sound ends,
// so the line right after the shutter beep was silenced with it.
test('a line after a beep waits for the session to be closed, opens it again, and only then is said', async () => {
  const active = require('expo-audio').setIsAudioActiveAsync as jest.Mock;
  sound.say('First: front, relaxed.');
  await settle();
  finishLine(0);
  await settle();
  sound.play('end');
  await flush();
  sound.say('Next: back, relaxed.');
  const beep = players[players.length - 1]; // the shutter beep, made last
  active.mockClear();
  beep.listeners.forEach((f) => f({ didJustFinish: true }));
  await flush();
  expect(said()).toEqual(['First: front, relaxed.']); // not in the moment the session closes
  await settle();
  expect(said()).toEqual(['First: front, relaxed.', 'Next: back, relaxed.']);
  expect(active).toHaveBeenLastCalledWith(true);
  expect(active.mock.invocationCallOrder.at(-1)!).toBeLessThan(speak.mock.invocationCallOrder.at(-1)!);
});

// The deck's wheels vibrated but made no sound (1.0.80).
test('a wheel clicks at each value, over the music and never over a beep, and not with Sound off', async () => {
  const { useStore } = require('../src/store');
  const clicks = () => players.slice(0, 6).reduce((n, p) => n + p.play.mock.calls.length, 0);
  const now = jest.spyOn(Date, 'now');
  let at = 1e12;
  const turn = (ms = 100) => { now.mockReturnValue(at += ms); sound.touch('click'); };
  sound.touch('click'); // no workout open: nothing is loaded
  expect(players).toHaveLength(0);
  await sound.keepAlive(true); // six clicks, three clanks, and the workout's silent loop
  expect(players).toHaveLength(10);
  for (let i = 0; i < 8; i++) turn();
  expect(clicks()).toBe(8);
  turn(50); // a fast spin: each play holds the app while iOS opens the audio again, so not every value clicks
  expect(clicks()).toBe(8);
  expect(require('expo-audio').setAudioModeAsync).toHaveBeenLastCalledWith(expect.objectContaining({ interruptionMode: 'mixWithOthers' }));
  useStore.getState().setTimer({ sound: false });
  turn();
  expect(clicks()).toBe(8);
  // The wheels muted on their own: they are silent, the beeps are not.
  useStore.getState().setTimer({ sound: true, wheelSounds: false });
  turn();
  expect(clicks()).toBe(8);
  useStore.getState().setTimer({ wheelSounds: true });
  sound.play('end');
  turn();
  expect(clicks()).toBe(8);
  await flush();
  // The beep over, the session is closed and reopened to give the music back: a click in between would open it early.
  let reopen = () => {};
  require('expo-audio').setIsAudioActiveAsync.mockImplementationOnce(() => new Promise<void>((r) => { reopen = r; }));
  const beep = players[players.length - 1];
  [...beep.listeners].forEach((f) => f({ didJustFinish: true }));
  await flush();
  turn();
  expect(clicks()).toBe(8);
  reopen();
  await flush();
  turn();
  expect(clicks()).toBe(9);
  now.mockRestore();
});
