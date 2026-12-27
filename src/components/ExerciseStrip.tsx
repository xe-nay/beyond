// The exercises of a running workout, side by side at the top of the workout screen. Tap one to open it.
// Hold one to lift it: let go where it is for a menu (remove it, move it), or drag it to a new place.
// VoiceOver offers the same as actions on each exercise.
import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View, type ViewProps } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { LinearTransition, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { exercise } from '../catalog';
import { straight } from '../domain/calc';
import { chainAt, groupLabel } from '../domain/planV2';
import { keyOf, ordinal, setsOf, STEP_LABEL } from '../domain/steps';
import type { Session } from '../domain/types';
import { alpha, colors, radius, space } from '../theme';
import { ExerciseImage } from './ExerciseImage';
import { menu } from './holdMenu';
import { Icon } from './Icon';
import { Box } from './Panel';
import { Press, T } from './ui';

interface Props {
  session: Session;
  index: number;
  onSelect: (i: number) => void;
  /** Moves entry `from` to place `to`. */
  onMove: (from: number, to: number) => void;
  /** Asks to remove entry `i` (the caller confirms). */
  onRemove: (i: number) => void;
  onAdd: () => void;
}

/** A place in a row or a list: where it starts and how long it is, along the way it is dragged. */
export interface Place { at: number; size: number }
/** Where one dropped `by` from its place lands: past every other one whose middle it passed. */
export function dropIndex(places: Place[], from: number, by: number) {
  const me = places[from];
  if (!me) return from;
  const mid = me.at + me.size / 2 + by;
  return places.filter((l, j) => j !== from && l && l.at + l.size / 2 < mid).length;
}

export function ExerciseStrip({ session, index, onSelect, onMove, onRemove, onAdd }: Props) {
  const plan = session.plan;
  const strip = useRef<ScrollView>(null);
  const chips = useRef<Place[]>([]);
  const [dragging, setDragging] = useState(false);
  const { width: screenW } = useWindowDimensions();
  const reduced = useReducedMotion();
  useEffect(() => {
    const c = chips.current[index];
    if (c) strip.current?.scrollTo({ x: Math.max(0, c.at + c.size / 2 - screenW / 2), animated: true });
  }, [index, screenW]);

  const options = (i: number) => {
    const name = exercise(plan[i].exerciseId)?.name ?? plan[i].exerciseId;
    menu([
      { label: `Remove ${name}`, go: () => onRemove(i) },
      ...(i > 0 ? [{ label: 'Move earlier', go: () => onMove(i, i - 1) }] : []),
      ...(i < plan.length - 1 ? [{ label: 'Move later', go: () => onMove(i, i + 1) }] : []),
    ]);
  };

  return (
    <ScrollView ref={strip} horizontal scrollEnabled={!dragging} showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: space.lg, gap: space.sm, paddingBottom: space.md }} style={{ flexGrow: 0, flexShrink: 0 }}>
      {plan.map((x, i) => {
        const e = exercise(x.exerciseId);
        const n = straight(setsOf(session, i)).length;
        const full = n >= x.sets;
        const nth = ordinal(plan, i);
        // The steps this exercise chains to its sets (D drop, RP rest-pause, M myo-reps…), visible before it starts.
        const kinds = [...new Set(Array.from({ length: x.sets }, (_, j) => chainAt(x, j)).flat().map((k) => k.kind))];
        const name = e?.name ?? x.exerciseId;
        return (
          <Movable key={`${keyOf(x)}#${nth}`} i={i} count={plan.length} reduced={reduced}
            label={`${name}${nth ? ` #${nth + 1}` : ''}, ${n} of ${x.sets} sets${x.superset ? `, group ${groupLabel(plan, x.superset)}` : ''}${i === index ? ', open' : ''}`}
            onLayout={(l) => {
              chips.current[i] = l;
              if (i === index && strip.current) strip.current.scrollTo({ x: Math.max(0, l.at + l.size / 2 - screenW / 2), animated: false });
            }}
            onSelect={() => onSelect(i)} onMenu={() => options(i)} onLift={setDragging}
            onDrop={(dx) => onMove(i, dropIndex(chips.current.slice(0, plan.length), i, dx))}
            onMove={(to) => onMove(i, to)} onRemove={() => onRemove(i)}>
            <Box style={[styles.chip, i === index && styles.chipOn]}>
              {e && <ExerciseImage exercise={e} thumb style={{ width: 28, height: 28, borderRadius: radius.md }} />}
              <View>
                <T v="label" numberOfLines={1} style={{ maxWidth: 110, fontWeight: '600' }} color={i === index ? colors.text : colors.dim}>{name}</T>
                <T v="caption" color={full ? colors.lime : colors.faint}>{n}/{x.sets}{nth ? ` · #${nth + 1}` : ''}{x.superset ? ` · ${groupLabel(plan, x.superset)}` : ''}
                  {kinds.length ? <T v="caption" color={colors.amber}> · +{kinds.map((k) => STEP_LABEL[k].short).join(' ')}</T> : null}
                </T>
              </View>
            </Box>
          </Movable>
        );
      })}
      <Press onPress={onAdd} style={[styles.chip, styles.addChip]} label="Add an exercise">
        <Box style={styles.addIcon}><Icon name="plus" size={14} color={colors.black} /></Box>
        <T v="footnote" color={colors.cyan} style={{ fontWeight: '600' }}>Add</T>
      </Press>
    </ScrollView>
  );
}

/** An exercise that can be tapped, held for its menu, and dragged to a new place: along a row, or down a list (`down`). */
export function Movable({ i, count, reduced, down = false, label, children, around, onLayout, onSelect, onMenu, onLift, onDrop, onMove, onRemove }: {
  i: number; count: number; reduced: boolean; down?: boolean; label: string; children: React.ReactNode;
  /** Other buttons that move along with it: laid out around the part that opens it, so VoiceOver reaches each one. */
  around?: (open: React.ReactNode) => React.ReactNode;
  onLayout: (l: Place) => void; onSelect: () => void; onMenu: () => void; onLift: (on: boolean) => void;
  onDrop: (by: number) => void; onMove: (to: number) => void; onRemove: () => void;
}) {
  const by = useSharedValue(0);
  const lifted = useSharedValue(0);
  const moved = useSharedValue(0);
  // Held still: lifted, and let go there it opens the menu. Moved while held: dragged to a new place.
  const hold = Gesture.LongPress().minDuration(350).maxDistance(12)
    .onBegin(() => { moved.set(0); })
    .onStart(() => { lifted.set(withTiming(1, { duration: 140 })); scheduleOnRN(onLift, true); })
    .onEnd((_e, ok) => { if (ok && !moved.get()) scheduleOnRN(onMenu); })
    .onFinalize(() => { if (!moved.get()) { lifted.set(withTiming(0, { duration: 160 })); scheduleOnRN(onLift, false); } });
  const pan = Gesture.Pan().activateAfterLongPress(350)
    .onUpdate((e) => { const d = down ? e.translationY : e.translationX; by.set(d); if (Math.abs(d) > 8) moved.set(1); })
    .onEnd((e) => { if (moved.get()) scheduleOnRN(onDrop, down ? e.translationY : e.translationX); })
    .onFinalize(() => {
      by.set(reduced ? 0 : withSpring(0, { damping: 26, stiffness: 320 }));
      lifted.set(withTiming(0, { duration: 160 }));
      scheduleOnRN(onLift, false);
    });
  const look = useAnimatedStyle(() => ({
    zIndex: lifted.get() > 0 ? 10 : 0,
    transform: [down ? { translateY: by.get() } : { translateX: by.get() }, { scale: 1 + (down ? 0.02 : 0.06) * lifted.get() }],
    shadowOpacity: 0.45 * lifted.get(),
  }));
  const spoken: ViewProps = {
    accessible: true, accessibilityRole: 'button', accessibilityLabel: label, accessibilityHint: 'Actions: move earlier, move later, remove',
    accessibilityActions: [{ name: 'activate' }, ...(i > 0 ? [{ name: 'earlier', label: 'Move earlier' }] : []), ...(i < count - 1 ? [{ name: 'later', label: 'Move later' }] : []), { name: 'remove', label: 'Remove from the workout' }],
    onAccessibilityTap: onSelect,
    onAccessibilityAction: (ev) => {
      const a = ev.nativeEvent.actionName;
      if (a === 'activate') onSelect();
      else if (a === 'earlier') onMove(i - 1);
      else if (a === 'later') onMove(i + 1);
      else if (a === 'remove') onRemove();
    },
  };
  const open = <Press onPress={onSelect}>{children}</Press>;
  return (
    <GestureDetector gesture={Gesture.Simultaneous(hold, pan)}>
      <Animated.View layout={reduced ? undefined : LinearTransition.duration(220)} style={[styles.lift, look]}
        onLayout={(e) => onLayout(down ? { at: e.nativeEvent.layout.y, size: e.nativeEvent.layout.height } : { at: e.nativeEvent.layout.x, size: e.nativeEvent.layout.width })}
        {...(around ? {} : spoken)}>
        {around ? around(<View {...spoken}>{open}</View>) : open}
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  lift: { shadowColor: '#000', shadowOffset: { width: 0, height: 6 }, shadowRadius: 12, shadowOpacity: 0 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: 6, paddingRight: space.md, height: 46, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.hairline },
  addChip: { borderStyle: 'dashed', borderColor: alpha(colors.cyan, 0.45), backgroundColor: alpha(colors.cyan, 0.06) },
  addIcon: { width: 28, height: 28, borderRadius: radius.md, backgroundColor: colors.cyan, alignItems: 'center', justifyContent: 'center' },
  chipOn: { borderColor: alpha(colors.cyan, 0.6), backgroundColor: alpha(colors.cyan, 0.08) },
});
