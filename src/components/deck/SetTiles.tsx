// The sets of the exercise as a row of tiles over the deck: warm-ups, working sets and the steps chained to
// them, done, now and still to do. Tap a done one to change it. The row keeps the current one in sight.
import { memo, useCallback, useEffect, useRef } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import Animated, { useReducedMotion, ZoomIn } from 'react-native-reanimated';

import { alpha, colors, space, type, radius } from '../../theme';
import { Effort } from '../WorkoutCard';
import { Box, type Side } from '../Panel';
import { Press, T } from '../ui';

export interface TileView {
  id: string; state: 'done' | 'now' | 'todo'; editing: boolean; step: boolean; tint: string;
  head: string; big: string; small: string; rir: number | null; label: string;
  onPress?: () => void;
}

const TILE = 84;

/** Drawn again only when what it shows changes; its press goes through `press`, which always has the latest. */
const SHOWN = ['id', 'state', 'editing', 'step', 'tint', 'head', 'big', 'small', 'rir', 'label'] as const;
export const Tile = memo(function Tile({ t, press, height = 72, width = TILE, side = 'middle' }: { t: TileView; side?: Side; press?: (id: string) => void; height?: number; width?: number }) {
  const todo = t.state === 'todo';
  const body = (
    <Box side={side} style={[styles.tile, { height, width, borderColor: t.editing ? colors.text : todo ? alpha('#FFFFFF', 0.18) : alpha(t.tint, t.state === 'now' ? 1 : 0.5) },
      todo && { borderStyle: 'dashed', backgroundColor: 'transparent' }, t.state === 'now' && { borderWidth: 1.5, backgroundColor: alpha(t.tint, 0.1) }, t.editing && { borderWidth: 2 }]}>
      <T numberOfLines={1} style={{ ...type.num, fontSize: 10, lineHeight: 12, fontWeight: '700', color: todo ? alpha(t.tint, 0.75) : t.tint }}>{t.head}</T>
      <T fit style={{ ...type.num, fontSize: t.big.length > 6 ? 14 : t.big.length > (width < TILE ? 4 : 5) ? 16 : 19, lineHeight: 22, fontWeight: '700', letterSpacing: -0.4, color: todo ? colors.dim : colors.text }}>{t.big}</T>
      <T numberOfLines={1} style={{ ...type.num, fontSize: 11, lineHeight: 13, letterSpacing: -0.1, color: colors.dim }}>{t.small}</T>
      {height > 60 && <View style={{ marginTop: 4 }}><Effort rir={t.rir} color={todo ? alpha(t.tint, 0.55) : t.tint} /></View>}
    </Box>
  );
  return t.onPress ? <Press onPress={press ? () => press(t.id) : t.onPress} label={t.label}>{body}</Press> : <View accessible accessibilityLabel={t.label}>{body}</View>;
}, (a, b) => a.height === b.height && a.width === b.width && a.side === b.side && a.press === b.press && !!b.press && !a.t.onPress === !b.t.onPress && SHOWN.every((x) => a.t[x] === b.t[x]));
/** A press for the tiles that stays the same while what each does may change. */
function useTilePress(tiles: TileView[]) {
  const now = useRef(tiles);
  useEffect(() => { now.current = tiles; });
  return useCallback((id: string) => now.current.find((t) => t.id === id)?.onPress?.(), []);
}

export function SetTiles({ tiles, height, onAdd, onAll, at }: { tiles: TileView[]; height: number; onAdd: () => void; onAll: () => void; /** Told where the current tile is, for the card that flies to it. */ at?: (x: number) => void }) {
  const press = useTilePress(tiles);
  const row = useRef<ScrollView>(null);
  const reduced = useReducedMotion();
  const focus = tiles.findIndex((t) => t.editing || t.state === 'now');
  const gap = 8, x = Math.max(0, (focus < 0 ? tiles.length : focus) * (TILE + gap) - 130);
  useEffect(() => { row.current?.scrollTo({ x, animated: !reduced }); at?.(Math.min((focus < 0 ? tiles.length - 1 : focus) * (TILE + gap), 130) + TILE / 2); }, [x, reduced]);
  return (
    <ScrollView ref={row} horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap, paddingHorizontal: space.lg }}>
      {tiles.map((t, i) => <Animated.View key={`${t.id}-${t.state === 'done'}`} entering={reduced || t.state !== 'done' ? undefined : ZoomIn.duration(260)}><Tile t={t} side={i ? 'middle' : 'left'} press={press} height={height} /></Animated.View>)}
      <Press onPress={onAdd} label="Add a set"><Box style={[styles.more, { height }]}><T v="footnote" color={colors.cyan} style={{ fontWeight: '600' }}>+ Set</T></Box></Press>
      <Press onPress={onAll} label="All sets"><Box side="right" style={[styles.more, { height }]}><T v="footnote" color={colors.dim} style={{ fontWeight: '600' }}>All sets</T></Box></Press>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  tile: { borderRadius: radius.sm, paddingHorizontal: 10, justifyContent: 'center', backgroundColor: '#12151A', borderWidth: 1 },
  more: { paddingHorizontal: 14, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: alpha('#FFFFFF', 0.05) },
});
