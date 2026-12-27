// The back of the card: the exercise itself, the muscles it works, every set of last time, and how it is set up.
import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import type { Exercise } from '../../domain/types';
import { alpha, colors, radius, space, type } from '../../theme';
import { ExerciseImage } from '../ExerciseImage';
import { Icon, type IconName } from '../Icon';
import { MusclePanel } from '../MusclePeek';
import { Press, Row, T } from '../ui';
import { Effort } from '../WorkoutCard';

export function CardBack({ e, attachment, name, plan, width, actions, last, lines, onTurn, children }: {
  e: Exercise; attachment?: string; name: string; plan: string; width: number;
  actions: { icon: IconName; label: string; onPress: () => void }[];
  last: { date: string; rows: { id: string; tag: string; tint: string; text: string; rir: number | null; now: boolean }[] } | null;
  /** The plan's own setup and notes for it. */
  lines: string[];
  onTurn: () => void; children?: ReactNode;
}) {
  const inner = width - 30, hero = Math.min(170, Math.round(inner * 0.48));
  return (
    <>
      <Row gap={8} style={{ paddingHorizontal: 15, paddingTop: 12, paddingBottom: 8, alignItems: 'flex-start' }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <T v="headline" numberOfLines={2}>{name}</T>
          <T v="footnote" color={colors.dim} numberOfLines={2}>{plan}</T>
        </View>
        {actions.map((a) => <Press key={a.label} onPress={a.onPress} label={a.label} hitSlop={4} style={styles.round}><Icon name={a.icon} size={14} /></Press>)}
        <Press onPress={onTurn} label="Back to the set" hitSlop={6} style={styles.round}><Icon name="arrow.triangle.2.circlepath" size={14} color={colors.cyan} /></Press>
      </Row>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 15, paddingBottom: 14, gap: space.md }} showsVerticalScrollIndicator={false} nestedScrollEnabled>
        <Row gap={8}>
          <ExerciseImage exercise={e} style={{ width: hero, height: hero, borderRadius: radius.md }} />
          <MusclePanel e={e} attachment={attachment} width={inner - 8 - hero} height={hero} />
        </Row>
        {last ? (
          <View style={{ gap: 5 }}>
            <T v="caption" color={colors.faint}>Last time · {last.date}</T>
            {last.rows.map((r) => (
              <Row key={r.id} gap={10} style={[styles.row, r.now && { backgroundColor: alpha(r.tint, 0.12), borderColor: alpha(r.tint, 0.5) }]}>
                <T numberOfLines={1} style={{ ...type.num, width: 38, fontSize: 13, fontWeight: '700', color: r.tint }}>{r.tag}</T>
                <T numberOfLines={1} style={{ ...type.num, flex: 1, fontSize: 15, fontWeight: '600' }}>{r.text}</T>
                <T v="footnote" color={colors.dim} style={type.num}>{r.rir === null ? 'RIR –' : `RIR ${r.rir >= 5 ? '5+' : r.rir}`}</T>
                <Effort rir={r.rir} color={r.tint} />
              </Row>
            ))}
          </View>
        ) : <T v="footnote" color={colors.dim}>First time: last time’s sets will be here next time.</T>}
        {lines.map((l) => <T key={l} v="footnote" color={colors.dim}>{l}</T>)}
        {children}
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  round: { width: 32, height: 32, borderRadius: radius.md, backgroundColor: alpha('#FFFFFF', 0.08), alignItems: 'center', justifyContent: 'center' },
  row: { height: 34, paddingHorizontal: 10, borderRadius: radius.md, backgroundColor: alpha('#FFFFFF', 0.045), borderWidth: 1, borderColor: 'transparent' },
});
