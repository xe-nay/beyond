import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useMemo, useState } from 'react';
import { Alert, Platform, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { Icon } from '../src/components/Icon';
import { PrivacyGate } from '../src/components/PrivacyGate';
import { bodyCamera } from '../modules/body-camera';
import { Button, Chip, Press, Row, Screen, Segmented, T, Toggle } from '../src/components/ui';
import { allViews, baselineOf, compareMatch, IDENTITY, placement, POSES, SCALE, sizedByHand, standardized, type ShownView } from '../src/domain/bodyStudio';
import type { PoseId } from '../src/domain/types';
import { dayLabel } from '../src/meals';
import { deleteTemp, photoUri } from '../src/storage';
import { useStore } from '../src/store';
import { alpha, colors, radius, space } from '../src/theme';

type Mode = 'split' | 'overlay' | 'blink';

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
  // Turned by the buttons, per photo; moved and zoomed by the fingers (below).
  const [turn, setTurn] = useState({ a: 0, b: 0 });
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
  const handSized = sizedByHand({ ...IDENTITY, scale: sizes.a }, { ...IDENTITY, scale: sizes.b }, scaleKnown);

  const W = width - space.lg * 2;
  const H = W / 0.75;
  // Each photo's own place and zoom (on the UI thread), and the line for split.
  const ax = useSharedValue(0), ay = useSharedValue(0), as = useSharedValue(1);
  const bx = useSharedValue(0), by = useSharedValue(0), bs = useSharedValue(1);
  // Where each gesture started: the pinch keeps its own sizes, the pans their own places, so a pinch and a
  // drag that begin a moment apart never count the other's change twice.
  const startSize = useSharedValue({ as: 1, bs: 1 });
  const startPlace = useSharedValue({ ax: 0, ay: 0, bx: 0, by: 0 });
  const which = useSharedValue(0); // 1 the first photo, 2 the second, 3 both, 4 the line
  const divider = useSharedValue(W / 2);
  const split = mode === 'split';
  const picked = together ? 3 : target === 'a' ? 1 : 2;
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
  const styleA = useAnimatedStyle(() => ({ transform: [{ translateX: ax.get() }, { translateY: ay.get() }, { rotate: `${turn.a}deg` }, { scale: as.get() }] }));
  const styleB = useAnimatedStyle(() => ({ transform: [{ translateX: bx.get() }, { translateY: by.get() }, { rotate: `${turn.b}deg` }, { scale: bs.get() }] }));
  const clip = useAnimatedStyle(() => ({ width: divider.get() }));
  const bar = useAnimatedStyle(() => ({ left: divider.get() - 1 }));
  const reset = () => { for (const v of [ax, ay, bx, by]) v.set(0); as.set(1); bs.set(1); divider.set(W / 2); setTurn({ a: 0, b: 0 }); setSizes({ a: 1, b: 1 }); };
  // The buttons: a few points or a degree at a time, on the photo picked (both with Together).
  const nudge = (dx: number, dy: number, deg: number) => {
    const on = (k: 'a' | 'b') => together || target === k;
    if (on('a')) { ax.set(inX(ax.get() + dx, as.get())); ay.set(inY(ay.get() + dy, as.get())); }
    if (on('b')) { bx.set(inX(bx.get() + dx, bs.get())); by.set(inY(by.get() + dy, bs.get())); }
    if (deg) setTurn((t) => ({ a: on('a') ? placement({ ...IDENTITY, rotation: t.a + deg }).rotation : t.a, b: on('b') ? placement({ ...IDENTITY, rotation: t.b + deg }).rotation : t.b }));
  };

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

  const photo = (v: ShownView | undefined, style?: object) => v ? <Image source={photoUri(v.asset.path)} style={[{ width: W, height: H }, style]} contentFit="contain" accessibilityLabel={`${dayLabel(v.date)}, ${POSES.find((x) => x.id === v.view.pose)!.name}`} /> : null;

  return (
    <PrivacyGate>
      <Screen style={{ gap: space.md }}>
        <Segmented options={[{ value: 'split', label: 'Split' }, { value: 'overlay', label: 'Overlay' }, { value: 'blink', label: 'Blink' }]} value={mode} onChange={setMode} />
        <View style={{ gap: 6 }}>
          <T v="caption" color={colors.cyan}>First · {dateOf(aId) ? dayLabel(dateOf(aId)!) : '—'}</T>
          {picker(aId, setA, bId, colors.cyan)}
          <Row style={{ justifyContent: 'space-between' }}>
            <T v="caption" color={colors.lime}>Second · {dateOf(bId) ? dayLabel(dateOf(bId)!) : '—'}</T>
            <Press onPress={() => { setA(bId); setB(aId); }} label="Swap the dates" hitSlop={10}><Icon name="arrow.left.arrow.right" size={16} color={colors.cyan} /></Press>
          </Row>
          {picker(bId, setB, aId, colors.lime)}
        </View>

        <GestureDetector gesture={Gesture.Simultaneous(pinch, pan2, pan1)}>
          <View style={[styles.frame, { width: W, height: H }]}>
            {/* Each photo moves inside the frame; the cut is made outside the photos, so it stays on the line. */}
            {mode === 'split' && (<>
              <Animated.View style={[StyleSheet.absoluteFill, styleB]}>{photo(b)}</Animated.View>
              <Animated.View style={[styles.cut, { height: H }, clip]}>
                <Animated.View style={[{ width: W, height: H }, styleA]}>{photo(a)}</Animated.View>
              </Animated.View>
            </>)}
            {mode === 'overlay' && (<>
              <Animated.View style={[StyleSheet.absoluteFill, styleA]}>{photo(a)}</Animated.View>
              <Animated.View style={[StyleSheet.absoluteFill, styleB, { opacity }]}>{photo(b)}</Animated.View>
            </>)}
            {mode === 'blink' && (blink
              ? <Animated.View style={[StyleSheet.absoluteFill, styleB]}>{photo(b)}</Animated.View>
              : <Animated.View style={[StyleSheet.absoluteFill, styleA]}>{photo(a)}</Animated.View>)}
            {mode === 'split' && <Animated.View style={[styles.divider, { height: H }, bar]} pointerEvents="none"><View style={styles.handle}><Icon name="arrow.left.arrow.right" size={14} color={colors.black} /></View></Animated.View>}
            <View style={[styles.tag, { left: 8, backgroundColor: alpha(colors.cyan, 0.2) }]} pointerEvents="none"><T v="footnote" color={colors.cyan}>{dateOf(aId) ? dayLabel(dateOf(aId)!) : ''}</T></View>
            <View style={[styles.tag, { right: 8, backgroundColor: alpha(colors.lime, 0.2) }]} pointerEvents="none"><T v="footnote" color={colors.lime}>{dateOf(bId) ? dayLabel(dateOf(bId)!) : ''}</T></View>
          </View>
        </GestureDetector>
        <T v="footnote" color={colors.faint} style={{ textAlign: 'center' }}>
          {mode === 'split' ? 'Pinch or drag on a side to move that photo · drag the line to compare' : `Pinch or drag with two fingers to move the ${together ? 'two photos' : target === 'a' ? 'first photo' : 'second photo'}`}
        </T>

        {mode === 'overlay' && (
          <Row style={{ justifyContent: 'space-between' }}>
            <T v="caption" color={colors.dim}>Second photo opacity</T>
            <Row gap={6}>{[0.25, 0.5, 0.75].map((o) => <Chip key={o} label={`${o * 100}%`} active={opacity === o} onPress={() => setOpacity(o)} />)}</Row>
          </Row>
        )}
        {mode === 'blink' && <Press onPressIn={() => setBlink(true)} onPressOut={() => setBlink(false)} style={styles.hold} label="Hold to see the second photo"><T v="headline" color={colors.cyan}>{blink ? 'Second photo' : 'Hold to see the second photo'}</T></Press>}

        {poses.length > 0 && <Row gap={6} style={{ flexWrap: 'wrap' }}>{poses.map((x) => <Chip key={x.id} label={x.short} active={x.id === shownPose} onPress={() => setPose(x.id)} />)}</Row>}

        {match && (
          <View style={{ gap: space.sm }}>
            <Row gap={6} style={{ flexWrap: 'wrap' }}>
              {match.items.map((i) => (
                <View key={i.key} style={[styles.match, { backgroundColor: alpha(i.status === 'same' ? colors.lime : i.status === 'different' ? colors.amber : colors.steel, 0.16) }]} accessible accessibilityLabel={`${i.label}: ${i.status}. ${i.detail}`}>
                  <T v="footnote" color={i.status === 'same' ? colors.lime : i.status === 'different' ? colors.amber : colors.dim}>{i.status === 'same' ? '✓' : i.status === 'different' ? '≠' : '?'} {i.label}</T>
                </View>
              ))}
            </Row>
            <T v="footnote" color={match.comparable ? colors.dim : colors.amber}>
              {match.comparable ? 'Like for like. Still a visual comparison: no sizes are measured from photos.' : 'Not like for like (see the marks above): a visual look only.'}
            </T>
          </View>
        )}

        <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
          {!split && <Chip label="First" active={!together && target === 'a'} onPress={() => { setTogether(false); setTarget('a'); }} />}
          {!split && <Chip label="Second" active={!together && target === 'b'} onPress={() => { setTogether(false); setTarget('b'); }} />}
          <Chip label="Together" icon="link" active={together} onPress={() => setTogether(!together)} />
          <Chip label={align ? 'Done' : 'Fine-tune'} icon="arrow.up.and.down.and.arrow.left.and.right" active={align} onPress={() => setAlign(!align)} />
          <Chip label="Reset" icon="arrow.counterclockwise" onPress={reset} />
        </Row>
        {align && (
          <View style={{ gap: 6 }}>
            {split && (
              <Row gap={6}>
                <Chip label="First" active={!together && target === 'a'} onPress={() => { setTogether(false); setTarget('a'); }} />
                <Chip label="Second" active={!together && target === 'b'} onPress={() => { setTogether(false); setTarget('b'); }} />
              </Row>
            )}
            <Row gap={6} style={{ flexWrap: 'wrap' }}>
              {([['←', -4, 0, 0], ['→', 4, 0, 0], ['↑', 0, -4, 0], ['↓', 0, 4, 0], ['⟲ 1°', 0, 0, -1], ['⟳ 1°', 0, 0, 1]] as const).map(([l, dx, dy, deg]) => (
                <Chip key={l} label={l} onPress={() => nudge(dx, dy, deg)} />
              ))}
            </Row>
          </View>
        )}
        {handSized && <T v="footnote" color={colors.amber}>Sizes set by hand: the two photos are zoomed differently, so this is a visual look only, not like for like.</T>}
        {b && Platform.OS !== 'web' && (
          <View style={{ gap: space.sm, paddingTop: space.md }}>
            <T v="caption" color={colors.dim}>Share a copy</T>
            <Row style={{ justifyContent: 'space-between', minHeight: 44 }}><T v="label">Pixelate faces</T><Toggle value={hideFace} onChange={setHideFace} /></Row>
            <T v="footnote" color={colors.faint}>Only the photo on the right ({dayLabel(b.date)}). A new copy is made: no location or camera details, faces pixelated where the iPhone finds one. Check the preview before sending; your original stays private.</T>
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
  // Solid, so the second photo never shows through around a zoomed-out first photo.
  cut: { position: 'absolute', top: 0, left: 0, overflow: 'hidden', backgroundColor: colors.surface },
  divider: { position: 'absolute', top: 0, width: 2, backgroundColor: '#ffffff', alignItems: 'center', justifyContent: 'center' },
  handle: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#ffffff', alignItems: 'center', justifyContent: 'center' },
  tag: { position: 'absolute', top: 8, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 3 },
  match: { borderRadius: radius.pill, paddingHorizontal: 9, paddingVertical: 4 },
  hold: { minHeight: 56, borderRadius: radius.lg, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
});
