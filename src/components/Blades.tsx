// How far along something is, in blades like the ones in his eyes: filled up to there, the last one red where it is not red already.
// And his eye itself, one blade lit for each day done.
import { useId, useState } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Polygon, Stop } from 'react-native-svg';

import { colors } from '../theme';

const OFF = '#20262D';
export function Blades({ n, share, color, height = 14, edge, style }: { n: number; /** 0 to 1; past it all are full. */ share: number; /** Without it, chrome. */ color?: string; height?: number; /** The last filled one is red. */ edge?: boolean; style?: StyleProp<ViewStyle> }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, ''), [w, setW] = useState(0), gap = n > 16 ? 2.5 : 3, lean = height * 0.5, wide = (w - lean - gap * (n - 1)) / n;
  // A first bite shows, and full is only full when it is.
  const on = share <= 0 ? 0 : share >= 1 ? n : Math.min(n - 1, Math.max(1, Math.round(share * n)));
  return (
    <View pointerEvents="none" style={[{ height, minWidth: 0 }, style]} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      {w > 0 && wide > 0 && (
        <Svg width={w} height={height}>
          <Defs>
            <LinearGradient id={`${id}c`} x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#FFFFFF" /><Stop offset="0.49" stopColor="#B4BFCA" /><Stop offset="0.54" stopColor="#F4F7FA" /><Stop offset="1" stopColor="#8D98A4" /></LinearGradient>
            <LinearGradient id={`${id}r`} x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={colors.hot} /><Stop offset="1" stopColor={colors.accent} /></LinearGradient>
          </Defs>
          {Array.from({ length: n }, (_, i) => {
            const x = i * (wide + gap), lit = i < on;
            return <Path key={i} d={`M${x + lean} 0H${x + lean + wide}L${x + wide} ${height}H${x}Z`} fill={!lit ? OFF : edge && i === on - 1 && on < n ? `url(#${id}r)` : !color ? `url(#${id}c)` : color === colors.accent ? `url(#${id}r)` : color} />;
          })}
        </Svg>
      )}
    </View>
  );
}

const CELLS = ['200,337 232,324 312,335 265,346', '262,314 298,300 396,316 345,328', '320,291 357,276 468,296 412,307', '377,267 412,252 502,270 490,287', '428,243 462,229 520,240 502,258', '474,218 500,203 540,210 526,229', '518,193 556,165 563,172 545,200'];
/** `lit`: how many of its seven blades burn, from the inside out. */
export const YondEye = ({ lit, width = 58 }: { lit: number; width?: number }) => (
  <Svg width={width} height={width * 0.55} viewBox="84 104 524 286">
    <Path d="M95 335 192 380 507 308 598 115 556 220 494 296 200 364Z" fill={lit ? '#8D1A12' : '#2A1412'} />
    <Path d="M95 335 200 290 360 228 500 166 600 112 582 138 480 204 340 270 210 324 140 343Z" fill={lit ? '#FF2A1C' : '#5A6470'} />
    {CELLS.map((p, i) => <Polygon key={p} points={p} fill={i < lit ? '#FF3A28' : '#3A2220'} />)}
  </Svg>
);
