// Last time, under the load and right over the wheels: what this same set was then, its weight over the weight
// wheel, its reps over the reps, its reps in reserve over the RIR, and how what the wheels show now compares.
// It only shows; nothing is copied into the set. Tapping it turns the card to all of last time's sets.
import { StyleSheet, View } from 'react-native';

import { alpha, colors, type } from '../../theme';
import { Effort } from '../WorkoutCard';
import { Press, Row, T } from '../ui';

export interface LastColumn { text: string; /** Now against then: "+2.5", "=", "−1"; null where nothing compares. */ diff?: string | null; flex?: number }

export function LastTime({ title, columns, rir, rirText, beats, note, small, onPress }: {
  /** "Last time · Set 2 · 16 Dec" */
  title: string; columns: LastColumn[]; rir: number | null; rirText: string; beats: boolean;
  /** Instead of the columns when there is nothing to compare with. */
  note?: string; small?: boolean; onPress: () => void;
}) {
  const spoken = note ?? `${columns.map((c) => `${c.text}${c.diff && c.diff !== '=' ? ` (now ${c.diff})` : ''}`).join(' by ')}, reps in reserve ${rirText}`;
  if (note || small) return (
    <Press onPress={onPress} haptic={false} label={`${title}: ${spoken}`}>
      <Row gap={8} style={[styles.strip, { height: 30, alignItems: 'center', paddingHorizontal: 15 }]}>
        <T v="footnote" color={colors.dim} numberOfLines={1} style={{ flex: 1, fontSize: 12 }}>{title}</T>
        <T v="footnote" color={note ? colors.dim : colors.text} numberOfLines={1} style={[type.num, { fontWeight: '700' }]}>{note ?? `${columns.map((c) => c.text).join(' × ')} · RIR ${rirText}`}</T>
        {!note && beats && <T v="footnote" color={colors.lime} style={{ fontWeight: '700' }}>▲</T>}
      </Row>
    </Press>
  );
  return (
    <Press onPress={onPress} haptic={false} label={`${title}: ${spoken}`}>
      <View style={[styles.strip, { height: 54, paddingTop: 5 }]}>
        <Row gap={6} style={{ paddingHorizontal: 15 }}>
          <T numberOfLines={1} style={styles.title}>{title}</T>
          {beats && <T style={[styles.title, { color: colors.lime, flex: 0 }]}>more than last time</T>}
        </Row>
        <Row gap={8} style={{ alignItems: 'center', flex: 1 }}>
          {columns.map((c, i) => {
            const up = c.diff?.startsWith('+'), down = c.diff?.startsWith('−');
            return (
              <Row key={i} gap={5} style={{ flex: c.flex ?? 1, justifyContent: 'center', alignItems: 'baseline' }}>
                <T numberOfLines={1} style={[styles.big, c.text.length > 5 && { fontSize: 16 }]}>{c.text}</T>
                {!!c.diff && <T style={[styles.diff, { color: up ? colors.lime : down ? colors.amber : colors.faint }]}>{c.diff}</T>}
              </Row>
            );
          })}
          <Row gap={6} style={{ flex: 1, justifyContent: 'center' }}>
            <T style={styles.big}>{rirText}</T>
            {rir !== null && <Effort rir={rir} color={colors.steel} />}
          </Row>
        </Row>
      </View>
    </Press>
  );
}

const styles = StyleSheet.create({
  strip: { backgroundColor: alpha('#FFFFFF', 0.055), borderTopWidth: StyleSheet.hairlineWidth, borderColor: alpha('#FFFFFF', 0.12) },
  title: { ...type.num, flex: 1, fontSize: 11, lineHeight: 14, fontWeight: '600', color: colors.dim },
  big: { ...type.num, fontSize: 20, lineHeight: 26, fontWeight: '700', color: '#DCE2EE', letterSpacing: -0.4 },
  diff: { ...type.num, fontSize: 12, fontWeight: '700' },
});
