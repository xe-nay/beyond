// The whole workout at once: every exercise with every set of it, logged and still to do. Tap an exercise to
// go to it, a logged set to change it; hold an exercise and drag it to its new place.
import { useRef, useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { exercise } from '../../catalog';
import { straight } from '../../domain/calc';
import { planLine } from '../../domain/deck';
import { groupLabel } from '../../domain/planV2';
import { keyOf, ordinal, setsOf } from '../../domain/steps';
import type { Session } from '../../domain/types';
import { alpha, colors, radius, space, type } from '../../theme';
import { ExerciseImage } from '../ExerciseImage';
import { dropIndex, Movable, type Place } from '../ExerciseStrip';
import { Icon } from '../Icon';
import { Box } from '../Panel';
import { Press, Row, T } from '../ui';
import { SUPER } from '../WorkoutCard';

export function Overview({ session, index, tiles, onSelect, onMove, onRemove, onMenu, onAdd }: {
  session: Session; index: number; tiles: (i: number) => ReactNode;
  onSelect: (i: number) => void; onMove: (from: number, to: number) => void; onRemove: (i: number) => void; onMenu: (i: number) => void; onAdd: () => void;
}) {
  const { plan } = session;
  const reduced = useReducedMotion();
  const places = useRef<Place[]>([]);
  const [dragging, setDragging] = useState(false);
  return (
    <ScrollView scrollEnabled={!dragging} style={{ flexShrink: 1 }} contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: space.lg, gap: space.sm }} showsVerticalScrollIndicator={false}>
      {plan.map((x, i) => {
        const e = exercise(x.exerciseId);
        const nth = ordinal(plan, i);
        const name = `${e?.name ?? x.exerciseId}${nth ? ` #${nth + 1}` : ''}`;
        const n = straight(setsOf(session, i)).length;
        const here = i === index;
        return (
          <Movable key={`${keyOf(x)}#${nth}`} i={i} count={plan.length} reduced={reduced} down label={`${name}, ${n} of ${x.sets} sets logged${here ? ', open' : ''}`}
            onLayout={(l) => { places.current[i] = l; }} onSelect={() => onSelect(i)} onMenu={() => onMenu(i)} onLift={setDragging}
            onDrop={(by) => onMove(i, dropIndex(places.current.slice(0, plan.length), i, by))} onMove={(to) => onMove(i, to)} onRemove={() => onRemove(i)}
            around={(open) => (
              <Box style={[styles.row, here && { borderColor: alpha(colors.cyan, 0.6) }]}>
                <Row gap={space.sm}>
                  <View style={{ flex: 1, minWidth: 0 }}>{open}</View>
                  {n >= x.sets && <Icon name="checkmark.circle.fill" size={18} color={colors.lime} />}
                  <Press onPress={() => onMenu(i)} label={`Move, swap or remove ${name}`} hitSlop={8} style={styles.more}><Icon name="ellipsis" size={16} color={colors.dim} /></Press>
                </Row>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>{tiles(i)}</ScrollView>
              </Box>
            )}>
            <Row gap={space.sm}>
              <T style={{ ...type.num, width: 18, fontSize: 13, fontWeight: '700', color: x.superset ? SUPER : colors.faint }}>{x.superset ? groupLabel(plan, x.superset) : i + 1}</T>
              {e && <ExerciseImage exercise={e} thumb style={{ width: 40, height: 40, borderRadius: radius.md }} />}
              <View style={{ flex: 1, minWidth: 0 }}>
                <T v="headline" numberOfLines={1}>{name}</T>
                <T v="footnote" color={colors.dim} numberOfLines={1}>{planLine(x)}</T>
              </View>
            </Row>
          </Movable>
        );
      })}
      <Press onPress={onAdd} label="Add an exercise to the workout" style={styles.add}><Row gap={6}><Icon name="plus" size={14} color={colors.cyan} /><T v="label" color={colors.cyan} style={{ fontWeight: '600' }}>Add an exercise</T></Row></Press>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { gap: space.sm, padding: space.md, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.hairline },
  more: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  add: { height: 48, borderRadius: radius.lg, borderWidth: 1, borderStyle: 'dashed', borderColor: alpha(colors.cyan, 0.45), alignItems: 'center', justifyContent: 'center' },
});
