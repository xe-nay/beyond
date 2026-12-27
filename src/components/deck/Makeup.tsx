// What the weight is made of, under the drawing (a second line beside wide buttons): its plates as small black tokens ringed in their colours, the
// same one twice as "2 × 25", and what it comes to. The words are for VoiceOver.
import { StyleSheet, View } from 'react-native';

import type { LoadParts } from '../../domain/deck';
import type { Plate } from '../../domain/plates';
import { colors, type, radius } from '../../theme';
import { Box } from '../Panel';
import { Row, T } from '../ui';

export function Makeup({ parts, more }: { parts: LoadParts; /** The machine and its settings. */ more?: string }) {
  const runs: { plate: Plate; n: number }[] = [];
  for (const plate of parts.plates) {
    const last = runs[runs.length - 1];
    if (last?.plate.weight === plate.weight) last.n++;
    else runs.push({ plate, n: 1 });
  }
  const joined = parts.lead && runs.length > 0;
  return (
    <View accessible accessibilityLabel={[parts.words, more].filter(Boolean).join('. ')} style={{ flexShrink: 1 }}>
      <Row gap={5} style={{ flexWrap: 'wrap' }}>
        {!!parts.lead && <T numberOfLines={1} style={[styles.text, { flexShrink: 1 }]}>{parts.lead}</T>}
        {joined && <T style={styles.sign}>+</T>}
        {runs.map(({ plate, n }) => (
          <Box key={plate.weight} style={[styles.plate, { borderColor: plate.color }]}>
            <T style={styles.weight}>{n > 1 ? `${n} × ${plate.weight}` : plate.weight}</T>
          </Box>
        ))}
        {!!parts.after && <T style={styles.text}>{parts.after}</T>}
        {!!parts.total && <Row gap={5}><T style={styles.sign}>=</T><T style={[styles.text, { color: colors.text, fontWeight: '700' }]}>{parts.total}</T></Row>}
        {!!parts.short && <T numberOfLines={1} style={[styles.text, { color: colors.amber, flexShrink: 1 }]}>{parts.short}</T>}
        {!!more && <T numberOfLines={1} style={[styles.text, { flexShrink: 1 }]}>{more}</T>}
      </Row>
    </View>
  );
}

const styles = StyleSheet.create({
  text: { ...type.num, fontSize: 13, lineHeight: 18, color: colors.dim },
  sign: { ...type.num, fontSize: 13, lineHeight: 18, color: colors.faint },
  plate: { minWidth: 22, height: 20, paddingHorizontal: 5, borderRadius: radius.md, borderWidth: 1.5, backgroundColor: '#0A0D12', alignItems: 'center', justifyContent: 'center' },
  weight: { ...type.num, fontSize: 11, lineHeight: 14, fontWeight: '800', color: '#EEF2F7' },
});
