import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { HeaderHeightContext } from 'expo-router/react-navigation';
import { use, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Platform, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { Icon } from '../src/components/Icon';
import { PrivacyGate } from '../src/components/PrivacyGate';
import { bodyCamera } from '../modules/body-camera';
import { Box } from '../src/components/Panel';
import { Button, Chip, Press, Row, Screen, Segmented, T } from '../src/components/ui';
import { allViews, baselineOf, compareMatch, IDENTITY, placement, POSES, SCALE, sizedByHand, standardized, TILT, TURN, type ShownView } from '../src/domain/bodyStudio';
import type { PoseId } from '../src/domain/types';
import { dayLabel } from '../src/meals';
import { deleteTemp, photoUri } from '../src/storage';
import { useStore } from '../src/store';
import { alpha, colors, radius, space } from '../src/theme';

type Mode = 'split' | 'overlay' | 'blink';
const leaning = (deg: number) => (deg ? `Tilted ${Math.abs(deg)}° ${deg > 0 ? 'away' : 'closer'}` : 'No tilt');
const turned = (deg: number) => (deg ? `Turned ${Math.abs(deg)}° ${deg > 0 ? 'right' : 'left'}` : 'Not turned');

type Pair = { a: number; b: number };
/**
 * A dial for one angle of a photo (its turn, or how far its top leans): drag it and the photo follows, or a degree
 * at a time with the ends. `which` 1 the first photo, 2 the second, 3 both, each from where it was.
 */
function Dial({ label, text, live, which, max, onSet }: { label: string; text: string; live: SharedValue<Pair>; which: number; max: number; onSet: (p: Pair) => void }) {
  const wide = useSharedValue(1);
  const start = useSharedValue<Pair>({ a: 0, b: 0 });
  const by = (from: Pair, d: number): Pair => {
    'worklet';
    const to = (v: number) => Math.max(-max, Math.min(max, Math.round((v + d) * 2) / 2)); // half degrees
    return { a: which & 1 ? to(from.a) : from.a, b: which & 2 ? to(from.b) : from.b };
  };
  const drag = Gesture.Pan().activeOffsetX([-4, 4]).failOffsetY([-14, 14])
    .onStart(() => start.set(live.get()))
    .onUpdate((e) => live.set(by(start.get(), (e.translationX / wide.get()) * max * 2)))
    .onEnd(() => scheduleOnRN(onSet, live.get()));
  const step = (d: number) => { const p = by(live.get(), d); live.set(p); onSet(p); };
  const knob = useAnimatedStyle(() => { const p = live.get(); return { transform: [{ translateX: ((which === 2 ? p.b : p.a) / max / 2) * wide.get() }] }; });
  return (
    <Row gap={6}>
      <Press onPress={() => step(-1)} style={styles.end} label={`${label}, one degree less`}><Icon name="minus" size={14} color={colors.cyan} /></Press>
      <GestureDetector gesture={drag}>
        <Box style={styles.dial} onLayout={(e) => wide.set(Math.max(1, e.nativeEvent.layout.width - 28))}
          accessible accessibilityRole="adjustable" accessibilityLabel={label} accessibilityValue={{ text }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]} onAccessibilityAction={(e) => step(e.nativeEvent.actionName === 'increment' ? 1 : -1)}>
          <View style={styles.ticks} pointerEvents="none">
            {Array.from({ length: 11 }, (_, i) => <View key={i} style={{ width: 2, height: i === 5 ? 16 : 7, borderRadius: 1, backgroundColor: i === 5 ? colors.dim : colors.faint }} />)}
          </View>
          <Animated.View style={[styles.knob, knob]} pointerEvents="none" />
          <T v="footnote" color={colors.dim} style={styles.dialText}>{text}</T>
        </Box>
      </GestureDetector>
      <Press onPress={() => step(1)} style={styles.end} label={`${label}, one degree more`}><Icon name="plus" size={14} color={colors.cyan} /></Press>
    </Row>
  );
}

/**
 * Two photos of the same pose, three ways to look: split (drag the line), overlay (an opacity control) and
 * blink (hold to see the other). Each photo has its own zoom and place, to line them up by hand: in split,
 * pinch or drag on a side to move that side's photo (a drag starting on the line moves the line); in overlay
 * and blink, the photo picked below. "Together" moves both. The cut stays on the line whatever the zoom.
 * Never stretched (one scale for both axes); sizes set apart by hand are said. The files are never changed.
 */
export default function BodyCompare() {
  const router = useRouter();
  const s = useStore();
  const { width } = useWindowDimensions();
  const views = useMemo(() => allViews(s.body, s.photoSessions, s.photoAssets), [s.body, s.photoSessions, s.photoAssets]);
  const sessions = [...new Map(views.map((v) => [v.session.id, v])).values()]; // newest first
  const base = baselineOf(s.bodyPrefs.baselineSessionId, s.photoSessions, s.body).session;
  const [aId, setA] = useState<string | null>(base?.id ?? sessions[sessions.length - 1]?.session.id ?? null);
  const [bId, setB] = useState<string | null>(sessions.find((v) => v.session.id !== (base?.id ?? null))?.session.id ?? null);
  const [mode, setMode] = useState<Mode>('split');
  const [pose, setPose] = useState<PoseId>('front-relaxed');
  const [opacity, setOpacity] = useState(0.5);
  const [blink, setBlink] = useState(false);
  const [align, setAlign] = useState(false);
  const page = useRef<ScrollView>(null);
  // The page starts under the iPhone's see-through title bar, so its top is above zero.
  const headerHeight = use(HeaderHeightContext) ?? 0;
  const pageTop = Platform.OS === 'ios' ? -headerHeight : 0;
  // Lining up starts with the photo and its tools in view (after the date rows have gone, so nothing moves under it).
  useEffect(() => { if (align) page.current?.scrollTo({ y: pageTop, animated: false }); }, [align, pageTop]);
  // Per photo, as last set: said in words. The photos themselves follow the shared values below, while a finger moves.
  const [turn, setTurn] = useState({ a: 0, b: 0 });
  const [tilt, setTilt] = useState({ a: 0, b: 0 });
  const [target, setTarget] = useState<'a' | 'b'>('b');
  const [together, setTogether] = useState(false);
  const [sizes, setSizes] = useState({ a: 1, b: 1 });
  // Starts from the Body Studio setting (unset: on); changed here for this share only.
  const [hideFace, setHideFace] = useState(s.bodyPrefs.hideFace !== false);

  const inA = views.filter((v) => v.session.id === aId);
  const inB = views.filter((v) => v.session.id === bId);
  const poses = POSES.filter((p) => inA.some((v) => v.view.pose === p.id) && inB.some((v) => v.view.pose === p.id));
  const shownPose = poses.some((p) => p.id === pose) ? pose : poses[0]?.id ?? (inA[0]?.view.pose ?? 'unknown');
  const a: ShownView | undefined = inA.find((v) => v.view.pose === shownPose) ?? inA[0];
  const b: ShownView | undefined = inB.find((v) => v.view.pose === shownPose) ?? inB[0];
  const match = a && b ? compareMatch(a, b) : null;
  const scaleKnown = match?.items.find((i) => i.key === 'scale')?.status === 'same';
  const handSized = sizedByHand({ ...IDENTITY, scale: sizes.a, tilt: tilt.a }, { ...IDENTITY, scale: sizes.b, tilt: tilt.b }, scaleKnown);

  const W = width - space.lg * 2;
  const H = W / 0.75;
  // Each photo's own place and zoom (on the UI thread), and the line for split.
  const ax = useSharedValue(0), ay = useSharedValue(0), as = useSharedValue(1);
  const bx = useSharedValue(0), by = useSharedValue(0), bs = useSharedValue(1);
  const spin = useSharedValue<Pair>({ a: 0, b: 0 }), lean = useSharedValue<Pair>({ a: 0, b: 0 });
  // Where each gesture started: the pinch keeps its own sizes, the pans their own places, so a pinch and a
  // drag that begin a moment apart never count the other's change twice.
  const startSize = useSharedValue({ as: 1, bs: 1 });
  const startPlace = useSharedValue({ ax: 0, ay: 0, bx: 0, by: 0 });
  const which = useSharedValue(0); // 1 the first photo, 2 the second, 3 both, 4 the line
  const divider = useSharedValue(W / 2);
  const split = mode === 'split';
  const picked = together ? 3 : target === 'a' ? 1 : 2;
  // Blink shows the photo picked, so what is adjusted is what is seen; held, the other one.
  const second = (picked === 2) !== blink, other = picked === 2 ? 'first' : 'second';
  const keepSize = () => { 'worklet'; startSize.set({ as: as.get(), bs: bs.get() }); };
  const keepPlace = () => { 'worklet'; startPlace.set({ ax: ax.get(), ay: ay.get(), bx: bx.get(), by: by.get() }); };
  const sideAt = (x: number) => { 'worklet'; return together ? 3 : x < divider.get() ? 1 : 2; };
  const clampS = (v: number) => { 'worklet'; return Math.min(SCALE.max, Math.max(SCALE.min, v)); };
  // A photo can be zoomed out past the frame's edges (blank around it) and moved, but at least a quarter of
  // it stays inside the frame, so it can never be lost off the screen.
  const inX = (x: number, sc: number) => { 'worklet'; const m = (W / 2) * (1 + sc) - (W * sc) / 4; return Math.max(-m, Math.min(m, x)); };
  const inY = (y: number, sc: number) => { 'worklet'; const m = (H / 2) * (1 + sc) - (H * sc) / 4; return Math.max(-m, Math.min(m, y)); };
  const sized = () => setSizes({ a: as.get(), b: bs.get() });
  const pinch = Gesture.Pinch()
    .onStart((e) => { keepSize(); which.set(split ? sideAt(e.focalX) : picked); })
    .onUpdate((e) => {
      const w = which.get(), st = startSize.get();
      if (w & 1) as.set(clampS(st.as * e.scale));
      if (w & 2) bs.set(clampS(st.bs * e.scale));
    })
    .onEnd(() => scheduleOnRN(sized));
  const move = (e: { translationX: number; translationY: number }) => {
    'worklet';
    const w = which.get(), st = startPlace.get();
    if (w === 4) return;
    if (w & 1) { ax.set(inX(st.ax + e.translationX, as.get())); ay.set(inY(st.ay + e.translationY, as.get())); }
    if (w & 2) { bx.set(inX(st.bx + e.translationX, bs.get())); by.set(inY(st.by + e.translationY, bs.get())); }
  };
  // Two fingers: move the photo under them. One finger: in split, on the line moves the line, beside it
  // moves that side's photo; elsewhere it moves the photo picked.
  const pan2 = Gesture.Pan().minPointers(2).onStart((e) => { keepPlace(); which.set(split ? sideAt(e.x) : picked); }).onUpdate(move);
  // One finger only sideways, so an up or down swipe on the photos still scrolls the page.
  const pan1 = Gesture.Pan().maxPointers(1).activeOffsetX([-10, 10]).failOffsetY([-14, 14])
    .onStart((e) => { keepPlace(); which.set(split && Math.abs(e.x - divider.get()) < 30 ? 4 : split ? sideAt(e.x) : picked); })
    .onUpdate((e) => { if (which.get() === 4) divider.set(Math.min(W - 8, Math.max(8, e.x))); else move(e); });
  const styleA = useAnimatedStyle(() => ({ transform: [{ translateX: ax.get() }, { translateY: ay.get() }, { rotate: `${spin.get().a}deg` }, { perspective: W * 2 }, { rotateX: `${lean.get().a}deg` }, { scale: as.get() }] }));
  const styleB = useAnimatedStyle(() => ({ transform: [{ translateX: bx.get() }, { translateY: by.get() }, { rotate: `${spin.get().b}deg` }, { perspective: W * 2 }, { rotateX: `${lean.get().b}deg` }, { scale: bs.get() }] }));
  const clip = useAnimatedStyle(() => ({ width: split ? divider.get() : W }));
  const bar = useAnimatedStyle(() => ({ left: divider.get() - 1 }));
  const reset = () => { for (const v of [ax, ay, bx, by]) v.set(0); as.set(1); bs.set(1); divider.set(W / 2); spin.set({ a: 0, b: 0 }); lean.set({ a: 0, b: 0 }); setTurn({ a: 0, b: 0 }); setTilt({ a: 0, b: 0 }); setSizes({ a: 1, b: 1 }); };
  // The arrows: a few points at a time, on the photo picked (both with Together).
  const nudge = (dx: number, dy: number) => {
    if (picked & 1) { ax.set(inX(ax.get() + dx, as.get())); ay.set(inY(ay.get() + dy, as.get())); }
    if (picked & 2) { bx.set(inX(bx.get() + dx, bs.get())); by.set(inY(by.get() + dy, bs.get())); }
  };
  const shownSide = picked === 2 ? 'b' : 'a';

  // Faces hidden: the photos shown are copies with the head pixelated, made when first needed and deleted on
  // leaving, so what you see is what a shared copy holds. The photos themselves are not touched.
  // Per photo: the copy to show and how many heads were hidden in it (none: said below, never assumed done).
  const [hidden, setHidden] = useState<Record<string, { uri: string | null; heads: number }>>({});
  const copies = useRef<Record<string, string>>({});
  const paths = [a?.asset.path, b?.asset.path].filter((x): x is string => !!x).join('|');
  useEffect(() => {
    if (!hideFace || !paths) return;
    let gone = false;
    (async () => {
      for (const path of paths.split('|')) {
        if (gone) return;
        if (copies.current[path]) continue;
        const made = await bodyCamera.shareCopy(photoUri(path), true).catch(() => null);
        if (!made) { if (!gone) setHidden((h) => ({ ...h, [path]: { uri: null, heads: 0 } })); continue; }
        // Left (or switched off) while it was being made: no copy stays behind.
        if (gone) { deleteTemp(made.uri); return; }
        copies.current[path] = made.uri;
        setHidden((h) => ({ ...h, [path]: { uri: made.uri, heads: made.faces } }));
      }
    })();
    return () => { gone = true; };
  }, [hideFace, paths]);
  useEffect(() => () => { for (const uri of Object.values(copies.current)) deleteTemp(uri); }, []);

  const shownPaths = paths ? paths.split('|') : [];
  const hiding = hideFace && shownPaths.some((x) => !hidden[x]);
  const named = (test: (x: { uri: string | null; heads: number }) => boolean) => {
    const at = hideFace ? [a, b].flatMap((v, i) => (v && hidden[v.asset.path] && test(hidden[v.asset.path]) ? [i === 0 ? 'first' : 'second'] : [])) : [];
    return at.length === 2 ? 'both photos' : at.length ? `the ${at[0]} photo` : null;
  };
  const noHead = named((x) => x.uri !== null && x.heads === 0), notMade = named((x) => x.uri === null);

  const dateOf = (id: string | null) => sessions.find((v) => v.session.id === id)?.date;
  const picker = (current: string | null, set: (id: string) => void, other: string | null, tint: string) => (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
      {sessions.filter((v) => v.session.id !== other).map((v) => (
        <Chip key={v.session.id} label={`${dayLabel(v.date)}${v.session.id === base?.id ? ' · baseline' : ''}${standardized(v.session) ? '' : ' · unstd.'}`} active={v.session.id === current} onPress={() => set(v.session.id)} />
      ))}
      <View style={{ width: 4, backgroundColor: tint }} />
    </ScrollView>
  );

  if (sessions.length < 2) {
    return (
      <PrivacyGate>
        <View style={{ flex: 1, padding: space.xxl, justifyContent: 'center', gap: space.lg }}>
          <T v="title3">Two sessions needed</T>
          <T v="footnote" color={colors.dim}>Comparing starts once there are photos from two different days.</T>
          <Button kind="primary" icon="camera.fill" title="Take photos" onPress={() => router.replace('/photo-session')} />
        </View>
      </PrivacyGate>
    );
  }

  // Nothing is shown of a photo whose face is still being hidden (the chip says so).
  const photo = (v: ShownView | undefined, style?: object) => v && !(hideFace && !hidden[v.asset.path]) ? <Image source={(hideFace && hidden[v.asset.path]?.uri) || photoUri(v.asset.path)} style={[{ width: W, height: H }, style]} contentFit="contain" accessibilityLabel={`${dayLabel(v.date)}, ${POSES.find((x) => x.id === v.view.pose)!.name}`} /> : null;

  return (
    <PrivacyGate>
      <Screen ref={page} style={{ gap: space.md }}>
        <Segmented options={[{ value: 'split', label: 'Split' }, { value: 'overlay', label: 'Overlay' }, { value: 'blink', label: 'Blink' }]} value={mode} onChange={(m: Mode) => { setMode(m); if (m === 'blink') setTarget('a'); }} />
        {/* Out of the way while lining up, so the photo and its tools fit one screen (the dates are on the photos). */}
        {!align && (
          <View style={{ gap: 6 }}>
            <T v="caption" color={colors.cyan}>First · {dateOf(aId) ? dayLabel(dateOf(aId)!) : '—'}</T>
            {picker(aId, setA, bId, colors.cyan)}
            <Row style={{ justifyContent: 'space-between' }}>
              <T v="caption" color={colors.lime}>Second · {dateOf(bId) ? dayLabel(dateOf(bId)!) : '—'}</T>
              <Press onPress={() => { setA(bId); setB(aId); }} label="Swap the dates" hitSlop={10}><Icon name="arrow.left.arrow.right" size={16} color={colors.cyan} /></Press>
            </Row>
            {picker(bId, setB, aId, colors.lime)}
          </View>
        )}

        <GestureDetector gesture={Gesture.Simultaneous(pinch, pan2, pan1)}>
          <Box style={[styles.frame, { width: W, height: H }]}>
            {/* Both photos stay loaded in every mode, each in a frame of its own. Its own, or a photo tilted in depth would cut
                through the other one (iOS sorts what shares a frame by depth); loaded, or it would come in unzoomed. In split
                the cut is the first one's frame, so it stays on the line whatever the zoom. */}
            <View style={[styles.pane, { width: W, height: H, zIndex: mode === 'overlay' ? 2 : 1, opacity: mode === 'overlay' ? opacity : mode === 'blink' && !second ? 0 : 1 }]}>
              <Animated.View style={[{ width: W, height: H }, styleB]}>{photo(b)}</Animated.View>
            </View>
            <Animated.View style={[styles.pane, { height: H, zIndex: mode === 'overlay' ? 1 : 2, opacity: mode === 'blink' && second ? 0 : 1 }, split && { backgroundColor: colors.surface }, clip]}>
              <Animated.View style={[{ width: W, height: H }, styleA]}>{photo(a)}</Animated.View>
            </Animated.View>
            {mode === 'split' && <Animated.View style={[styles.divider, { height: H }, bar]} pointerEvents="none"><Box style={styles.handle}><Icon name="arrow.left.arrow.right" size={14} color={colors.black} /></Box></Animated.View>}
            <Box style={[styles.tag, { left: 8, backgroundColor: alpha(colors.black, 0.72) }]} pointerEvents="none"><T v="footnote" color={colors.cyan}>{dateOf(aId) ? dayLabel(dateOf(aId)!) : ''}</T></Box>
            <Box style={[styles.tag, { right: 8, backgroundColor: alpha(colors.black, 0.72) }]} pointerEvents="none"><T v="footnote" color={colors.lime}>{dateOf(bId) ? dayLabel(dateOf(bId)!) : ''}</T></Box>
          </Box>
        </GestureDetector>
        {!align && <T v="footnote" color={colors.faint} style={{ textAlign: 'center' }}>
          {mode === 'split' ? 'Pinch or drag on a side to move that photo · drag the line to compare' : `Pinch or drag with two fingers to move the ${together ? 'two photos' : target === 'a' ? 'first photo' : 'second photo'}`}
        </T>}
        {align && (
          <View style={{ gap: space.sm }}>
            <Row gap={6} style={{ justifyContent: 'space-between' }}>
              <Row gap={6}>
                <Chip label="First" active={picked === 1} onPress={() => { setTogether(false); setTarget('a'); }} />
                <Chip label="Second" active={picked === 2} onPress={() => { setTogether(false); setTarget('b'); }} />
                <Chip label="Together" active={together} onPress={() => setTogether(!together)} />
              </Row>
              <Chip label="Done" icon="checkmark" active onPress={() => setAlign(false)} />
            </Row>
            {/* A phone held higher or lower than last time: lean the photo's top away or closer until both match. */}
            <Dial label="Lean the top" text={leaning(tilt[shownSide])} live={lean} which={picked} max={TILT} onSet={(p) => setTilt({ a: placement({ ...IDENTITY, tilt: p.a }).tilt ?? 0, b: placement({ ...IDENTITY, tilt: p.b }).tilt ?? 0 })} />
            <Dial label="Turn" text={turned(turn[shownSide])} live={spin} which={picked} max={TURN} onSet={(p) => setTurn({ a: placement({ ...IDENTITY, rotation: p.a }).rotation, b: placement({ ...IDENTITY, rotation: p.b }).rotation })} />
            <Row gap={6} style={{ justifyContent: 'space-between' }}>
              {([['chevron.left', 'left', -2, 0], ['chevron.right', 'right', 2, 0], ['chevron.up', 'up', 0, -2], ['chevron.down', 'down', 0, 2]] as const).map(([icon, way, dx, dy]) => (
                <Press key={way} onPress={() => nudge(dx, dy)} style={[styles.end, { flex: 1 }]} label={`Move ${way}`}><Icon name={icon} size={14} color={colors.cyan} /></Press>
              ))}
              <Press onPress={reset} style={[styles.end, { flex: 1 }]} label="Reset"><Icon name="arrow.counterclockwise" size={14} color={colors.cyan} /></Press>
            </Row>
          </View>
        )}
        {!align && (
          <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
            {!split && <Chip label="First" active={!together && target === 'a'} onPress={() => { setTogether(false); setTarget('a'); }} />}
            {!split && <Chip label="Second" active={!together && target === 'b'} onPress={() => { setTogether(false); setTarget('b'); }} />}
            <Chip label="Together" icon="link" active={together} onPress={() => setTogether(!together)} />
            <Chip label="Fine-tune" icon="arrow.up.and.down.and.arrow.left.and.right" onPress={() => setAlign(true)} />
            <Chip label={hiding ? 'Hiding…' : hideFace ? 'Faces hidden' : 'Hide faces'} icon={hideFace ? 'eye.slash' : 'eye'} active={hideFace} onPress={() => setHideFace(!hideFace)} />
            <Chip label="Reset" icon="arrow.counterclockwise" onPress={reset} />
          </Row>
        )}
        {noHead && <T v="footnote" color={colors.amber}>No head was found in {noHead}: nothing is hidden there.</T>}
        {notMade && <T v="footnote" color={colors.amber}>The face could not be hidden in {notMade}, shown as it is.</T>}
        {!hideFace && <T v="footnote" color={colors.faint}>A photo taken with Hide my face on stays hidden: it was done in the photo itself. For the next ones, change it in Body Studio settings.</T>}
        {handSized && <T v="footnote" color={colors.amber}>Adjusted by hand: the two photos are zoomed or tilted differently, so this is a visual look only, not like for like.</T>}

        {mode === 'overlay' && (
          <Row style={{ justifyContent: 'space-between' }}>
            <T v="caption" color={colors.dim}>Second photo opacity</T>
            <Row gap={6}>{[0.25, 0.5, 0.75].map((o) => <Chip key={o} label={`${o * 100}%`} active={opacity === o} onPress={() => setOpacity(o)} />)}</Row>
          </Row>
        )}
        {mode === 'blink' && <Press onPressIn={() => setBlink(true)} onPressOut={() => setBlink(false)} style={styles.hold} label={`Hold to see the ${other} photo`}><T v="headline" color={colors.cyan}>{blink ? `${other === 'first' ? 'First' : 'Second'} photo` : `Hold to see the ${other} photo`}</T></Press>}

        {poses.length > 0 && <Row gap={6} style={{ flexWrap: 'wrap' }}>{poses.map((x) => <Chip key={x.id} label={x.short} active={x.id === shownPose} onPress={() => setPose(x.id)} />)}</Row>}

        {match && (
          <View style={{ gap: space.sm }}>
            <Row gap={6} style={{ flexWrap: 'wrap' }}>
              {match.items.map((i) => (
                <Box key={i.key} style={[styles.match, { backgroundColor: alpha(i.status === 'same' ? colors.lime : i.status === 'different' ? colors.amber : colors.steel, 0.16) }]} accessible accessibilityLabel={`${i.label}: ${i.status}. ${i.detail}`}>
                  <T v="footnote" color={i.status === 'same' ? colors.lime : i.status === 'different' ? colors.amber : colors.dim}>{i.status === 'same' ? '✓' : i.status === 'different' ? '≠' : '?'} {i.label}</T>
                </Box>
              ))}
            </Row>
            <T v="footnote" color={match.comparable ? colors.dim : colors.amber}>
              {match.comparable ? 'Like for like. Still a visual comparison: no sizes are measured from photos.' : 'Not like for like (see the marks above): a visual look only.'}
            </T>
          </View>
        )}

        {b && Platform.OS !== 'web' && (
          <View style={{ gap: space.sm, paddingTop: space.md }}>
            <T v="caption" color={colors.dim}>Share a copy</T>
            <T v="footnote" color={colors.faint}>Only the photo on the right ({dayLabel(b.date)}). A new copy is made: no location or camera details, {hideFace ? 'the face hidden as you see it above' : 'the face as you see it above'}. Check the preview before sending; your original stays private.</T>
            <Button small kind="secondary" icon="square.and.arrow.up" title="Share this photo" onPress={() => {
              Alert.alert('Share this photo?', 'It leaves Body Studio\u2019s private storage once you send it.', [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Share', onPress: async () => {
                  let copy: string | null = null;
                  try {
                    const made = await bodyCamera.shareCopy(photoUri(b.asset.path), hideFace);
                    if (!made) throw new Error('Not available on this device');
                    copy = made.uri;
                    // Pixelation asked for but no face found: said before anything leaves, never assumed done.
                    const go = hideFace && made.faces === 0
                      ? await new Promise<boolean>((done) => Alert.alert('No face found', 'Nothing was pixelated: the iPhone found no face in this photo. Share it as it is?', [{ text: 'Cancel', style: 'cancel', onPress: () => done(false) }, { text: 'Share', onPress: () => done(true) }]))
                      : true;
                    if (go) await Sharing.shareAsync(copy, { mimeType: 'image/jpeg', UTI: 'public.jpeg', dialogTitle: 'Body Studio photo' });
                  } catch (e) {
                    Alert.alert('Not shared', String((e as Error)?.message ?? e));
                  } finally {
                    if (copy) deleteTemp(copy);
                  }
                } },
              ]);
            }} />
          </View>
        )}
      </Screen>
    </PrivacyGate>
  );
}

const styles = StyleSheet.create({
  frame: { borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.surface },
  // In split solid as well, so the second photo never shows through around a zoomed-out first photo.
  pane: { position: 'absolute', top: 0, left: 0, overflow: 'hidden' },
  divider: { position: 'absolute', top: 0, zIndex: 3, width: 2, backgroundColor: '#ffffff', alignItems: 'center', justifyContent: 'center' },
  handle: { width: 36, height: 36, borderRadius: radius.lg, backgroundColor: '#ffffff', alignItems: 'center', justifyContent: 'center' },
  tag: { position: 'absolute', top: 8, zIndex: 3, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 4 },
  match: { borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 4 },
  end: { width: 44, height: 44, borderRadius: radius.lg, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  dial: { flex: 1, height: 44, borderRadius: radius.lg, backgroundColor: colors.surface, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  ticks: { position: 'absolute', left: 13, right: 13, top: 5, flexDirection: 'row', justifyContent: 'space-between' },
  knob: { position: 'absolute', top: 4, width: 4, height: 18, borderRadius: radius.sm, backgroundColor: colors.lime },
  dialText: { position: 'absolute', bottom: 3, textAlign: 'center' },
  hold: { minHeight: 56, borderRadius: radius.lg, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
});
