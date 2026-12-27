// His light on the dark: a red glow around a point, gone before it reaches an edge.
import { useId } from 'react';
import { StyleSheet } from 'react-native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';

export function RedLight({ x, y, r, strength = 0.5 }: { x: number; y: number; r: number; strength?: number }) {
  const id = `l${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
  <Svg pointerEvents="none" width="100%" height="100%" style={StyleSheet.absoluteFill}>
    <Defs><RadialGradient id={id} gradientUnits="userSpaceOnUse" cx={x} cy={y} r={r}>
      <Stop offset="0" stopColor="#B81A0E" stopOpacity={strength} /><Stop offset="0.45" stopColor="#5E0E07" stopOpacity={strength * 0.7} /><Stop offset="1" stopColor="#1A0302" stopOpacity="0" />
    </RadialGradient></Defs>
    <Rect width="100%" height="100%" fill={`url(#${id})`} />
  </Svg>
  );
}
