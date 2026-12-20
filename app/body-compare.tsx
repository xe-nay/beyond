import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useMemo, useState } from 'react';
import { Alert, Platform, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';

import { Icon } from '../src/components/Icon';
import { PrivacyGate } from '../src/components/PrivacyGate';
import { bodyCamera } from '../modules/body-camera';
import { Button, Chip, Press, Row, Screen, Segmented, T, Toggle } from '../src/components/ui';
import { allViews, baselineOf, compareMatch, IDENTITY, placement, POSES, standardized, type Placement, type ShownView } from '../src/domain/bodyStudio';
import type { PoseId } from '../src/domain/types';
import { dayLabel } from '../src/meals';
import { deleteTemp, photoUri } from '../src/storage';
import { useStore } from '../src/store';
import { alpha, colors, radius, space } from '../src/theme';

type Mode = 'split' | 'overlay' | 'blink';

/**
 * Two photos of the same pose, three ways to look: split (drag the divider), overlay (two tints, an opacity
 * control) and blink (hold to see the other). Zoom and pan move both together; the second photo can be
 * moved and turned to line up, never stretched. The files themselves are never changed.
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
  const [place, setPlace] = useState<Placement>(IDENTITY);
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
  const p = placement(place, scaleKnown);

  const W = width - space.lg * 2;
  const H = W / 0.75;
  // Shared view zoom and pan (both photos together), and the divider for split.
  const zoom = useSharedValue(1), savedZoom = useSharedValue(1), tx = useSharedValue(0), ty = useSharedValue(0), sx = useSharedValue(0), sy = useSharedValue(0);
  const divider = useSharedValue(W / 2);
  const pinch = Gesture.Pinch().onUpdate((e) => { zoom.set(Math.min(4, Math.max(1, savedZoom.get() * e.scale))); }).onEnd(() => { savedZoom.set(zoom.get()); });
  const pan = Gesture.Pan().minPointers(2).onUpdate((e) => { tx.set(sx.get() + e.translationX); ty.set(sy.get() + e.translationY); }).onEnd(() => { sx.set(tx.get()); sy.set(ty.get()); });
  const drag = Gesture.Pan().maxPointers(1).onUpdate((e) => { divider.set(Math.min(W - 8, Math.max(8, e.x))); });
  const view = useAnimatedStyle(() => ({ transform: [{ translateX: tx.get() }, { translateY: ty.get() }, { scale: zoom.get() }] }));
  const clip = useAnimatedStyle(() => ({ width: divider.get() }));
  const bar = useAnimatedStyle(() => ({ left: divider.get() - 1 }));
  const reset = () => { zoom.set(1); savedZoom.set(1); tx.set(0); ty.set(0); sx.set(0); sy.set(0); divider.set(W / 2); setPlace(IDENTITY); };
  const follow = { transform: [{ translateX: p.x }, { translateY: p.y }, { rotate: `${p.rotation}deg` }, { scale: p.scale }] };
  const nudge = (patch: Partial<Placement>) => setPlace((x) => ({ ...x, ...patch }));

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

        <GestureDetector gesture={Gesture.Simultaneous(pinch, pan, ...(mode === 'split' ? [drag] : []))}>
          <View style={[styles.frame, { width: W, height: H }]}>
            <Animated.View style={[{ width: W, height: H }, view]}>
              {mode === 'split' && (<>
                <View style={[StyleSheet.absoluteFill, follow]}>{photo(b)}</View>
                <Animated.View style={[StyleSheet.absoluteFill, { overflow: 'hidden' }, clip]}>{photo(a)}</Animated.View>
              </>)}
              {mode === 'overlay' && (<>
                <View style={StyleSheet.absoluteFill}>{photo(a)}</View>
                <View style={[StyleSheet.absoluteFill, follow, { opacity }]}>{photo(b)}</View>
              </>)}
              {mode === 'blink' && <View style={[StyleSheet.absoluteFill, blink && follow]}>{photo(blink ? b : a)}</View>}
            </Animated.View>
            {mode === 'split' && <Animated.View style={[styles.divider, { height: H }, bar]}><View style={styles.handle}><Icon name="arrow.left.arrow.right" size={14} color={colors.black} /></View></Animated.View>}
            <View style={[styles.tag, { left: 8, backgroundColor: alpha(colors.cyan, 0.2) }]}><T v="footnote" color={colors.cyan}>{dateOf(aId) ? dayLabel(dateOf(aId)!) : ''}</T></View>
            <View style={[styles.tag, { right: 8, backgroundColor: alpha(colors.lime, 0.2) }]}><T v="footnote" color={colors.lime}>{dateOf(bId) ? dayLabel(dateOf(bId)!) : ''}</T></View>
          </View>
        </GestureDetector>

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
          <Chip label={align ? 'Done aligning' : 'Line up the second'} icon="arrow.up.and.down.and.arrow.left.and.right" active={align} onPress={() => setAlign(!align)} />
          <Chip label="Reset" icon="arrow.counterclockwise" onPress={reset} />
        </Row>
        {align && (
          <Row gap={6} style={{ flexWrap: 'wrap' }}>
            {([['←', { x: p.x - 4 }], ['→', { x: p.x + 4 }], ['↑', { y: p.y - 4 }], ['↓', { y: p.y + 4 }], ['⟲ 1°', { rotation: p.rotation - 1 }], ['⟳ 1°', { rotation: p.rotation + 1 }]] as const).map(([l, patch]) => (
              <Chip key={l} label={l} onPress={() => nudge(patch)} />
            ))}
            <T v="footnote" color={colors.faint}>Moved and turned only{scaleKnown ? '' : '; no zoom between photos without a known common scale'}.</T>
          </Row>
        )}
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
  divider: { position: 'absolute', top: 0, width: 2, backgroundColor: '#ffffff', alignItems: 'center', justifyContent: 'center' },
  handle: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#ffffff', alignItems: 'center', justifyContent: 'center' },
  tag: { position: 'absolute', top: 8, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 3 },
  match: { borderRadius: radius.pill, paddingHorizontal: 9, paddingVertical: 4 },
  hold: { minHeight: 56, borderRadius: radius.lg, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
});
