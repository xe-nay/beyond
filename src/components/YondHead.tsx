// Yond's head, flat: the first tab and wherever he speaks in a small space.
import Svg, { ClipPath, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import { colors } from '../theme';

const HEAD = 'M7 2.5h12l3 4-.6 13-4 4.5H8.6l-4-4.5L4 6.5Z', EYES = 'M5.5 11.5 12 13.6v2L6.6 14Z M20.5 11.5 14 13.6v2l5.4-1.6Z';

export function YondHead({ size = 26, on = true }: { size?: number; /** Lit: chrome with his eyes burning. */ on?: boolean }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 26 26">
      <Defs><LinearGradient id="yhead" x1="0" y1="0" x2="0.35" y2="1"><Stop offset="0" stopColor="#FFFFFF" /><Stop offset="0.5" stopColor="#B4BFCA" /><Stop offset="0.54" stopColor="#F4F7FA" /><Stop offset="1" stopColor="#7C8894" /></LinearGradient></Defs>
      <Path d={HEAD} fill={on ? 'url(#yhead)' : colors.steel} />
      <Path d={EYES} fill={on ? colors.accent : '#0B0D11'} />
    </Svg>
  );
}

/** What is left of a rest or a phase: his head filled up to there, the same as in the Dynamic Island (targets/widget). */
export function YondLevel({ size = 26, left, color = colors.accent }: { size?: number; /** 0 to 1. */ left: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 26 26">
      <Defs><ClipPath id="ylevel"><Rect x="0" y={24 - 21.5 * Math.min(1, Math.max(0, left))} width="26" height="26" /></ClipPath></Defs>
      <Path d={HEAD} fill={colors.surface3} /><Path d={HEAD} fill={color} clipPath="url(#ylevel)" /><Path d={EYES} fill={colors.text} />
    </Svg>
  );
}

/** His head in one colour, his eyes cut out of it: beside words on a coloured ground. */
export const YondMark = ({ size = 18, ink }: { size?: number; ink: string }) => <Svg width={size} height={size} viewBox="3 1.5 20 23.5"><Path d={`${HEAD}${EYES}`} fill={ink} fillRule="evenodd" /></Svg>;
