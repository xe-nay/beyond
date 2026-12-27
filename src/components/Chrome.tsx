// Words in chrome: the light of his skin runs down the letters. For titles and the one number that counts; what is read is plain.
// The browser cuts a gradient by the letters itself; on the phone each line is drawn where the text stood once it was laid out.
import { useState } from 'react';
import { Platform, StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, Stop, Text as SvgText } from 'react-native-svg';

import { colors } from '../theme';

const LIGHT = [[0, '#FFFFFF'], [0.24, '#D5DDE6'], [0.49, '#A6B1BD'], [0.53, '#F4F7FA'], [0.78, '#AEB9C5'], [1, '#77838F']] as const;
const WEB = { backgroundImage: `linear-gradient(176deg, ${LIGHT.map(([k, c]) => `${c} ${k * 100}%`).join(', ')})`, backgroundClip: 'text', WebkitBackgroundClip: 'text', color: 'transparent' } as unknown as TextStyle;
interface Laid { w: number; h: number; lines: { text: string; x: number; y: number }[] }

export function Chrome({ children, style, box, numberOfLines, header }: { children: string; style?: StyleProp<TextStyle>; /** Where it stands. */ box?: StyleProp<ViewStyle>; numberOfLines?: number; header?: boolean }) {
  const [laid, setLaid] = useState<Laid | null>(null), f = StyleSheet.flatten(style) ?? {};
  const web = Platform.OS === 'web';
  return (
    <View style={box} accessible={!web} accessibilityLabel={web ? undefined : children} accessibilityRole={header ? 'header' : 'text'}>
      <Text allowFontScaling={false} numberOfLines={numberOfLines} style={[{ color: colors.text }, style, web ? WEB : laid && { opacity: 0 }]}
        onTextLayout={web ? undefined : ({ nativeEvent: { lines } }) => setLaid({
          w: Math.max(...lines.map((l) => l.x + l.width), 0) + 8, h: Math.max(...lines.map((l) => l.y + l.height), 0) + 4,
          lines: lines.map((l) => ({ text: l.text.trimEnd(), x: l.x, y: l.y + l.ascender })),
        })}>{children}</Text>
      {laid && laid.lines.length > 0 && (
        <Svg pointerEvents="none" width={laid.w} height={laid.h} style={{ position: 'absolute', left: 0, top: 0 }}>
          <Defs><LinearGradient id="chrome" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2={laid.h}>{LIGHT.map(([k, c]) => <Stop key={k} offset={k} stopColor={c} />)}</LinearGradient></Defs>
          {laid.lines.map((l, i) => <SvgText key={i} x={l.x} y={l.y} fill="url(#chrome)" fontFamily={f.fontFamily} fontSize={f.fontSize} letterSpacing={f.letterSpacing}>{l.text}</SvgText>)}
        </Svg>
      )}
    </View>
  );
}
