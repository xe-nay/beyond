// The wheel for the reps in reserve: not rated, 0 to 4, "5 or more", and "?" for a set whose effort is left unknown on purpose.
import { Wheel, type WheelProps } from './Wheel';

/** Effort as it is entered; never filled in from the plan. */
export interface Effort { rir: number | null; rirUnknown?: boolean }

const ITEMS = ['–', '0', '1', '2', '3', '4', '5+', '?'], SPOKEN = ['not rated', '0', '1', '2', '3', '4', '5 or more', 'not assessed'];

export function RirWheel({ rir, rirUnknown, onPick, ...w }: Effort & { onPick: (e: { rir: number | null; rirUnknown: true | undefined }) => void } & Pick<WheelProps, 'tint' | 'height' | 'of' | 'onHold' | 'side' | 'goal'>) {
  const at = rir !== null ? Math.min(rir, 5) + 1 : rirUnknown ? 7 : 0;
  return <Wheel {...w} label="Reps in reserve" heading="RIR" items={ITEMS} index={at} spoken={SPOKEN[at]} onPick={(i) => onPick(i >= 1 && i <= 6 ? { rir: i - 1, rirUnknown: undefined } : { rir: null, rirUnknown: i === 7 ? true : undefined })} />;
}
