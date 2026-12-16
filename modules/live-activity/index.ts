// The live session on the Lock Screen and in the Dynamic Island (iOS 16.2+). Missing elsewhere: every
// call then does nothing. The last failure is kept so the app can show why nothing appears.
import { requireOptionalNativeModule } from 'expo-modules-core';

export interface LiveState {
  mode: 'lift' | 'rest' | 'cardio' | 'paused';
  title: string;
  subtitle: string;
  symbol: string;
  accent: string;
  startedAt?: number | null;
  endsAt?: number | null;
  total: number;
  /** The next set as one line (with tempo and the target range); not drawn, the tiles below are. */
  detail?: string | null;
  /** The next set as tiles on the Lock Screen: W1 or 2/3, the weight (null before it is set), target reps and RIR. */
  setTag?: string | null;
  warm?: boolean | null;
  setLoad?: string | null;
  loadLabel?: string | null;
  setReps?: string | null;
  repsLabel?: string | null;
  setRir?: string | null;
  /** When the content is out of date by itself (a rest that has ended): the island then shows that, without an update. */
  staleAt?: number | null;
}

const native = requireOptionalNativeModule<{
  isAvailable(): boolean;
  log(message: string): void;
  status(): { supported: boolean; enabled: boolean; running: number };
  start(name: string, state: LiveState): Promise<string | null>;
  update(state: LiveState): Promise<void>;
  end(): Promise<void>;
  startIntake(title: string, items: string[], dueAt: number, slot: string): Promise<string | null>;
  endIntake(slot: string | null): Promise<void>;
  intakeSlot(): string | null;
  planIntakes(title: string, plans: IntakePlan[]): Promise<string[]>;
  intakeSlots(): string[];
  takeIntakeAnswers(): string[];
  takeRestPresses(): string[];
  addListener(event: 'onIntakeAnswer' | 'onRestPress', listener: () => void): { remove(): void };
}>('LiveActivity');

let lastError: string | null = null;
/** Writes to the device log (category BeyondLive), readable over USB. */
export const liveLog = (message: string) => { try { native?.log(message); } catch {} };
const fail = (e: any) => {
  lastError = String(e?.message ?? e);
  liveLog(`failed: ${lastError}`);
  return null;
};

export const liveAvailable = () => { try { return !!native?.isAvailable(); } catch { return false; } };
export const startLive = (name: string, state: LiveState) =>
  native ? native.start(name, state).then((id) => { lastError = null; return id; }).catch(fail) : Promise.resolve(null);
export const updateLive = (state: LiveState) => native?.update(state).catch(fail) ?? Promise.resolve();
export const endLive = () => native?.end().catch(fail) ?? Promise.resolve();

/** Why the island may stay empty: not built in, turned off in Settings, or the last error from iOS. */
export function liveStatus() {
  if (!native) {
    // Which native modules the app does see, to tell a missing registration from a broken bridge.
    const seen = Object.keys((globalThis as any).expo?.modules ?? {});
    return { ok: false, text: `Not in this build (app sees ${seen.length} modules${seen.length ? `: ${seen.filter((n) => /live|activ|audio|location/i.test(n)).join(', ') || seen.slice(0, 4).join(', ')}` : ''})` };
  }
  try {
    const st = native.status();
    if (!st.supported) return { ok: false, text: 'Needs iOS 16.2 or later' };
    if (!st.enabled) return { ok: false, text: 'Turned off: Settings › Beyond › Live Activities' };
    if (lastError) return { ok: false, text: lastError };
    return { ok: true, text: st.running ? 'Showing now' : 'Ready' };
  } catch (e: any) {
    return { ok: false, text: String(e?.message ?? e) };
  }
}

/** The daily intake reminder (Taken / Skip): shows the doses due at a time until answered. */
export const startIntake = (items: string[], dueAt: number, slot: string) =>
  native?.startIntake ? native.startIntake('Daily intake', items, dueAt, slot).catch(fail) : Promise.resolve(null);
export const endIntake = (slot: string | null = null) => native?.endIntake?.(slot).catch(fail) ?? Promise.resolve();
export const intakeSlot = () => { try { return native?.intakeSlot?.() ?? null; } catch { return null; } };
export interface IntakePlan { slot: string; items: string[]; dueAt: number }
/**
 * Sets the intake reminders to these times: one Live Activity each, from 15 minutes before (scheduled
 * ahead on iOS 26, so it appears with the app closed). Others are ended. Run with the app in front.
 * Returns the times that have one.
 */
export const planIntakes = (plans: IntakePlan[]) =>
  native?.planIntakes ? native.planIntakes('Daily intake', plans).catch((e) => { fail(e); return [] as string[]; }) : Promise.resolve([] as string[]);
/** The times the intake reminders cover, shown or waiting to start. */
export const intakeSlots = (): string[] => { try { return native?.intakeSlots?.() ?? []; } catch { return []; } };
/** Answers pressed on the reminder since the last call, as { slot, answer }; each is returned once. */
export function takeIntakeAnswers(): { date: string; time: string; answer: 'taken' | 'skip' }[] {
  let raw: string[] = [];
  try { raw = native?.takeIntakeAnswers?.() ?? []; } catch {}
  return raw.flatMap((r) => {
    const [date, time, answer] = r.split('|');
    return date && time && (answer === 'taken' || answer === 'skip') ? [{ date, time, answer }] : [];
  });
}
/** Called when an answer is pressed while the app is running. */
export const onIntakeAnswer = (listener: () => void) => { try { return native?.addListener?.('onIntakeAnswer', listener) ?? null; } catch { return null; } };

export interface RestPress { action: 'minus' | 'plus' | 'skip'; token: number; pressedAt: number }
/** −15 s / +15 s / Skip pressed on the Lock Screen since the last call, in order; each is returned once. */
export function takeRestPresses(): RestPress[] {
  let raw: string[] = [];
  try { raw = native?.takeRestPresses?.() ?? []; } catch {}
  return raw.flatMap((r) => {
    const [action, token, pressedAt] = r.split('|');
    return (action === 'minus' || action === 'plus' || action === 'skip') && Number(token) > 0 && Number(pressedAt) > 0 ? [{ action, token: Number(token), pressedAt: Number(pressedAt) }] : [];
  });
}
/** Called when a rest button is pressed while the app is running. */
export const onRestPress = (listener: () => void) => { try { return native?.addListener?.('onRestPress', listener) ?? null; } catch { return null; } };
