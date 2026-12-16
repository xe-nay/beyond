// The last error that stopped a screen or closed the app, kept on the phone so it can be read after the
// restart. iOS crash reports keep only where the app stopped, not the JavaScript error's message, so
// without this a crash on the phone can't be traced. Nothing leaves the phone (the file sits with the
// app's data, so it is in the user's own backups like the rest).
import { loadJson, saveJson } from './storage';

export interface LastError { at: string; where: 'screen' | 'fatal'; message: string; stack: string; shown?: boolean }

// A screen error and an error that closed the app are kept apart, so one never hides the other.
const NAME = { screen: 'last-screen-error.json', fatal: 'last-error.json' } as const;

/** Keeps the error (its message and the first lines of where it happened); never throws. */
export function recordError(error: unknown, where: LastError['where']) {
  try {
    const e = error as { message?: unknown; stack?: unknown } | null;
    const message = String(e?.message ?? error ?? 'Unknown error').slice(0, 500);
    const stack = String(e?.stack ?? '').split('\n').slice(0, 14).join('\n').slice(0, 2000);
    saveJson(NAME[where], { at: new Date().toISOString(), where, message, stack } satisfies LastError);
  } catch {}
}

/** The error that closed the app last time, once: marked shown when read. */
export function takeFatal(): LastError | null {
  try {
    const e = loadJson<LastError>(NAME.fatal);
    if (!e || e.where !== 'fatal' || e.shown) return null;
    saveJson(NAME.fatal, { ...e, shown: true });
    return e;
  } catch {
    return null;
  }
}

// An error nothing else caught closes the app (React Native's own handler); it is kept first.
const utils = (globalThis as { ErrorUtils?: { getGlobalHandler(): (e: unknown, fatal?: boolean) => void; setGlobalHandler(h: (e: unknown, fatal?: boolean) => void): void } }).ErrorUtils;
// Installed once (a reload in development runs this file again).
const g = globalThis as { __beyondCrashLog?: boolean };
if (utils && !g.__beyondCrashLog) {
  g.__beyondCrashLog = true;
  const before = utils.getGlobalHandler();
  utils.setGlobalHandler((e, fatal) => {
    if (fatal) recordError(e, 'fatal');
    before(e, fatal);
  });
}
