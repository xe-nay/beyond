import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, Linking, Platform, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Line, Path } from 'react-native-svg';

import { BodyCameraView, bodyCamera, signalsOf, type BodyCameraHandle, type CameraStatus } from '../modules/body-camera';
import { Icon } from '../src/components/Icon';
import { chrome } from '../src/components/overlayChrome';
import { PrivacyGate } from '../src/components/PrivacyGate';
import { Button, Press, Row, T } from '../src/components/ui';
import { allViews, baselineOf, defaultQueue, POSES, PROTOCOL } from '../src/domain/bodyStudio';
import { assess, currentPose, ISSUE_TEXT, keptStandardized, needsReview, startCapture, step, type Capture, type Cue, type Event, secondsLeft } from '../src/domain/capture';
import type { CaptureSetup, PhotoAsset, PhotoSession, PhotoView } from '../src/domain/types';
import { useScreenOn } from '../src/keepAwake';
import { play, say, stopCue } from '../src/sound';
import { commitPhoto, deleteTemp, photoUri, stagePhoto, uncommitPhoto } from '../src/storage';
import { today, uid, useStore } from '../src/store';
import { alpha, colors, radius, space } from '../src/theme';

/** Event time (handlers and timers, never during render). */
const clock = () => Date.now();
const shortOf = (id: string) => POSES.find((p) => p.id === id)!.short;


/** The pose track: done, now, next (the same reading as the workout's step chain). */
function PoseTrack({ c }: { c: Capture }) {
  return (
    <Row gap={4} style={styles.track}>
      {c.queue.map((p, i) => {
        const done = c.shots.some((x) => x.pose === p);
        const skipped = c.skipped.includes(p);
        const now = i === c.index && c.phase.kind !== 'final';
        return (
          <Row key={p} gap={4} style={{ flex: now ? 1.6 : 1 }}>
            {i > 0 && <View style={{ flex: 1, height: 2, backgroundColor: done ? colors.lime : colors.surface3 }} />}
            <View style={[styles.dot, done && { backgroundColor: colors.lime }, now && { backgroundColor: colors.cyan }, skipped && { opacity: 0.4 }]}>
              {done ? <Icon name="checkmark" size={11} color={colors.black} /> : <T v="footnote" color={now ? colors.black : colors.dim}>{i + 1}</T>}
            </View>
            {now && <T v="footnote" color={colors.cyan} numberOfLines={1}>{shortOf(p)}</T>}
          </Row>
        );
      })}
    </Row>
  );
}

/** Final review: each photo with what the camera's checks found; keep, keep as unstandardized, or retake. */
function Review({ c, dispatch, onSave, saving }: { c: Capture; dispatch: (e: Event) => void; onSave: () => void; saving: boolean }) {
  const { width } = useWindowDimensions();
  const w = (width - space.lg * 2 - space.sm * 2) / 3;
  return (
    <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: 60 }}>
      <T v="title">Review photos</T>
      <T v="footnote" color={colors.dim}>Originals are kept as taken. A photo kept as unstandardized can still be looked at, but is never compared as like for like.</T>
      <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
        {c.queue.map((pose) => {
          const shot = c.shots.find((x) => x.pose === pose);
          if (!shot) return (
            <View key={pose} style={[styles.reviewTile, { width: w, height: w * 1.45, justifyContent: 'center' }]}>
              <T v="footnote" color={colors.faint} style={{ textAlign: 'center' }}>{shortOf(pose)}{'\n'}skipped</T>
              <Press onPress={() => dispatch({ type: 'retake', pose })} label={`Take ${shortOf(pose)}`}><T v="label" color={colors.cyan} style={{ textAlign: 'center', paddingTop: space.sm }}>Take it</T></Press>
            </View>
          );
          const reason = needsReview(shot.quality);
          const state = shot.accepted === false ? 'unstandardized' : keptStandardized(shot) ? 'kept' : 'check';
          return (
            <View key={pose} style={[styles.reviewTile, { width: w }, state === 'check' && { borderColor: colors.amber }, state === 'kept' && { borderColor: alpha(colors.lime, 0.5) }]}>
              <Image source={shot.uri} style={{ width: '100%', height: w * 1.3, borderRadius: radius.sm }} contentFit="cover" accessibilityLabel={shortOf(pose)} />
              <T v="footnote" numberOfLines={1}>{shortOf(pose)}</T>
              <T v="footnote" color={state === 'check' ? colors.amber : state === 'kept' ? colors.lime : colors.faint} numberOfLines={2}>
                {state === 'check' ? `${reason}: keep it?` : state === 'kept' ? (shot.accepted && reason ? `Kept (${reason.toLowerCase()})` : 'Kept') : 'Unstandardized'}
              </T>
              <Row gap={4} style={{ flexWrap: 'wrap' }}>
                <Press onPress={() => dispatch({ type: 'retake', pose })} label={`Retake ${shortOf(pose)}`} style={styles.mini}><T v="footnote" color={colors.cyan}>Retake</T></Press>
                {state !== 'kept' && <Press onPress={() => dispatch({ type: 'accept', pose, accepted: true })} label={`Keep ${shortOf(pose)}`} style={styles.mini}><T v="footnote" color={colors.lime}>Keep</T></Press>}
                {state !== 'unstandardized' && <Press onPress={() => dispatch({ type: 'accept', pose, accepted: false })} label={`Keep ${shortOf(pose)} as unstandardized`} style={styles.mini}><T v="footnote" color={colors.dim}>Unstd.</T></Press>}
              </Row>
            </View>
          );
        })}
      </Row>
      <T v="footnote" color={colors.faint}>Saved privately in Beyond only: not to your photo library, not to any export unless you pick them there.</T>
      {c.shots.some((x) => !keptStandardized(x) && x.accepted !== false) && <T v="footnote" color={colors.amber}>Photos marked in amber are saved as unstandardized unless you keep them.</T>}
      <Button kind="lime" icon="checkmark" title={saving ? 'Saving…' : `Save ${c.shots.length} photo${c.shots.length === 1 ? '' : 's'}`} disabled={saving || !c.shots.length} onPress={onSave} />
    </ScrollView>
  );
}

/**
 * Guided, hands-free progress photos. The camera reports what it sees; src/domain/capture.ts decides; this
 * screen speaks, beeps, shows the guide and takes the photo. The shutter works whatever the checks say.
 */
export default function BodyCapture() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const s = useStore();
  const prefs = s.bodyPrefs;
  const cam = useRef<BodyCameraHandle>(null);
  const [c, setC] = useState<Capture>(() => startCapture(prefs.queue.length ? prefs.queue : defaultQueue(prefs.side), { auto: prefs.auto, countdownSeconds: prefs.countdownSeconds, waitForVoice: prefs.voice }));
  const ref = useRef(c); // the latest state for callbacks; dispatch keeps it current
  const [status, setStatus] = useState<CameraStatus | null>(null);
  const [ghost, setGhost] = useState(true);
  // Front camera: the screen faces the person, so they see the guide; remembered for next time.
  const [front, setFront] = useState(!!prefs.front);
  const flip = () => { setFront(!front); s.setBodyPrefs({ front: !front }); };
  const [saving, setSaving] = useState(false);
  const busy = useRef(false); // one save, however fast the taps
  // What the camera itself reported (lens, zoom), stored with the session instead of assumed.
  const meta = useRef<{ camera: 'rear' | 'front' | null; zoom: number | null }>({ camera: null, zoom: null });
  const [now, setNow] = useState(clock);
  const [active, setActive] = useState(AppState.currentState === 'active');
  useScreenOn('body-capture');
  // Leaving the screen: nothing more is said or beeped.
  useEffect(() => () => stopCue(), []);

  const run = (cues: Cue[]) => {
    for (const cue of cues) {
      if (cue.kind === 'say') {
        // The voice says the line in full; then a countdown it announced starts counting (capture.ts).
        const saidAt = clock();
        // `latest`: a line overtaken by a newer one before its turn is dropped, never said late.
        if (prefs.voice) say(cue.text, { latest: true }).then(() => dispatch({ type: 'spoken', at: clock(), saidAt }));
        AccessibilityInfo.announceForAccessibility(cue.text);
      }
      else if (cue.kind === 'beep') play(cue.final ? 'end' : 'tick');
      else if (cue.kind === 'haptic' && prefs.haptics && Platform.OS !== 'web') {
        if (cue.style === 'light') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        else Haptics.notificationAsync(cue.style === 'success' ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Warning).catch(() => {});
      } else if (cue.kind === 'shutter') shoot();
    }
  };
  const dispatch = (e: Event) => {
    const r = step(ref.current, e);
    ref.current = r.state;
    setC(r.state);
    run(r.cues);
  };
  const shoot = async () => {
    try {
      const taken = await cam.current?.capture();
      if (!taken) throw new Error('The camera is not ready');
      meta.current = { camera: taken.camera, zoom: taken.zoom };
      dispatch({ type: 'captured', uri: taken.uri, at: clock(), mirrored: taken.mirrored });
    } catch (err) {
      dispatch({ type: 'captureFailed', message: String((err as Error)?.message ?? err) });
    }
  };

  // Permission first; no camera (simulator, browser): say so and offer import, never a pretend camera.
  useEffect(() => {
    (async () => {
      if (!BodyCameraView || !bodyCamera.available()) return dispatch({ type: 'permission', status: 'unavailable' });
      let p = bodyCamera.permission();
      if (p === 'undetermined') p = (await bodyCamera.request()) ? 'granted' : 'denied';
      dispatch({ type: 'permission', status: p === 'granted' ? 'granted' : p === 'restricted' ? 'restricted' : p === 'unavailable' ? 'unavailable' : 'denied' });
    })();
  }, []);
  // The clock for countdowns.
  useEffect(() => {
    if (c.phase.kind !== 'countdown') return;
    const t = setInterval(() => { const at = clock(); setNow(at); dispatch({ type: 'tick', at }); }, 250);
    return () => clearInterval(t);
  }, [c.phase.kind]);
  // Leaving the app pauses everything; nothing is taken in the background.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      setActive(st === 'active');
      if (st !== 'active') dispatch({ type: 'interrupted', reason: 'background' });
    });
    return () => sub.remove();
  }, []);

  const save = async () => {
    if (!ref.current.shots.length || busy.current) return;
    busy.current = true;
    setSaving(true);
    dispatch({ type: 'commit' });
    const committed: string[] = []; // ids
    try {
      const entryId = s.bodyCheckFor(today());
      const at = new Date().toISOString();
      const assets: PhotoAsset[] = [];
      const views: PhotoView[] = [];
      for (const shot of ref.current.shots) {
        const id = uid();
        stagePhoto(shot.uri, id); // copied: the camera's temporary file stays until the save has succeeded
        const path = commitPhoto(id); // the file is in place before anything refers to it
        committed.push(id);
        const [sha256, size] = await Promise.all([bodyCamera.sha256(photoUri(path)).catch(() => null), bodyCamera.imageSize(photoUri(path)).catch(() => null)]);
        assets.push({ id, path, sha256, width: size?.width ?? null, height: size?.height ?? null, createdAt: at });
        const standardized = keptStandardized(shot);
        views.push({ id: `${id}-v`, pose: shot.pose, assetId: id, capturedAt: shot.capturedAt, standardized, mirrored: shot.mirrored, quality: shot.quality, ...(standardized && needsReview(shot.quality) ? { overridden: true } : {}) });
      }
      // The entered setup (height, distance, light...) with what the camera reported; nothing assumed.
      const entered = prefs.setup;
      const setup: CaptureSetup = {
        camera: meta.current.camera ?? 'unknown', zoom: meta.current.zoom, orientation: 'portrait',
        heightCm: entered?.heightCm ?? null, distanceCm: entered?.distanceCm ?? null, lighting: entered?.lighting ?? null, clothing: entered?.clothing ?? null, beforeTraining: entered?.beforeTraining ?? null,
      };
      const session: PhotoSession = { id: uid(), entryId, protocol: PROTOCOL.id, source: 'camera', capturedAt: ref.current.shots[0].capturedAt, setup, views };
      s.savePhotoSession(session, assets);
      dispatch({ type: 'committed' });
      for (const x of ref.current.shots) deleteTemp(x.uri);
      router.back();
    } catch (err) {
      // Nothing half-saved and nothing lost: committed copies go back to staging (cleared at the next start),
      // the photos taken are still there for a retry.
      for (const id of committed) uncommitPhoto(id);
      busy.current = false;
      setSaving(false);
      ref.current = { ...ref.current, phase: { kind: 'final' }, error: `Not saved: ${String((err as Error)?.message ?? err)}` };
      setC(ref.current);
    }
  };

  const pose = currentPose(c);
  // The ghost: this pose from the baseline (else the latest session), faint over the preview.
  const base = baselineOf(prefs.baselineSessionId, s.photoSessions, s.body).session;
  const previous = allViews(s.body, s.photoSessions, s.photoAssets).filter((v) => v.view.pose === pose && v.view.standardized);
  const ghostView = previous.find((v) => v.session.id === base?.id) ?? previous[0];
  const a = assess(c.last, c.settings);
  const live = c.phase.kind === 'preview' || c.phase.kind === 'countdown' || c.phase.kind === 'capturing';
  // The guide: a 3:4 frame (the photo's shape), as large as fits between the pose track and the controls,
  // so the feet margin is never under the buttons (iPhone SE included).
  const topSpace = insets.top + 64;
  const bottomSpace = insets.bottom + 236;
  const frameH = Math.min(width / 0.75, height - topSpace - bottomSpace);
  const frameW = frameH * 0.75;
  const left = (width - frameW) / 2;
  const top = topSpace;
  const margin = frameH * c.settings.margin;
  const roll = c.last?.rollDegrees ?? 0;
  const level = Math.abs(roll) <= c.settings.maxRollDegrees;
  const shownSeconds = secondsLeft(c, now);

  if (c.phase.kind === 'permission') {
    const denied = c.phase.status !== 'unavailable';
    return (
      <View style={[chrome.full, { padding: space.xxl, justifyContent: 'center', gap: space.lg }]}>
        <Icon name="camera.fill" size={34} color={colors.cyan} />
        <T v="title3">{denied ? 'Camera access is off' : 'No camera here'}</T>
        <T v="footnote" color={colors.dim}>{denied ? 'Allow the camera for Beyond in Settings to take guided photos, or import photos you already have.' : 'This device has no camera Beyond can use (a simulator or the browser preview). Import photos instead.'}</T>
        {denied && <Button kind="primary" icon="gearshape.fill" title="Open Settings" onPress={() => Linking.openSettings()} />}
        <Button kind="secondary" icon="photo.fill" title="Import photos" onPress={() => router.replace('/photo-session')} />
        <Button kind="secondary" title="Close" onPress={() => router.back()} />
      </View>
    );
  }
  if (c.phase.kind === 'final' || c.phase.kind === 'committing' || c.phase.kind === 'done') {
    return (
      <PrivacyGate>
        <View style={[chrome.full, { paddingTop: insets.top }]}>
          {c.error && <T v="footnote" color={colors.amber} style={{ padding: space.lg }}>{c.error}</T>}
          <Review c={c} dispatch={dispatch} onSave={save} saving={saving} />
          <Press onPress={() => { if (!busy.current) for (const x of c.shots) deleteTemp(x.uri); router.back(); }} style={[styles.close, { top: insets.top + space.sm }]} label="Discard and close"><Icon name="xmark" size={16} /></Press>
        </View>
      </PrivacyGate>
    );
  }

  return (
    <PrivacyGate>
    <View style={chrome.full}>
      {BodyCameraView && (
        <BodyCameraView ref={cam} style={StyleSheet.absoluteFill} active={active && live} analyze={active} front={front}
          onFrame={(e) => dispatch({ type: 'frame', at: clock(), signals: signalsOf(e.nativeEvent) })}
          onStatus={(e) => {
            setStatus(e.nativeEvent);
            if (e.nativeEvent.camera) meta.current = { camera: e.nativeEvent.camera, zoom: e.nativeEvent.zoom ?? null };
            if (e.nativeEvent.status === 'interrupted') dispatch({ type: 'interrupted', reason: e.nativeEvent.message ?? 'interrupted' });
            if (e.nativeEvent.status === 'unavailable') dispatch({ type: 'permission', status: 'unavailable' });
          }} />
      )}
      {ghost && ghostView && (
        <Image source={photoUri(ghostView.asset.path)} style={{ position: 'absolute', left, top, width: frameW, height: frameH, opacity: 0.35, transform: front ? [{ scaleX: -1 }] : [] }} contentFit="contain" />
      )}
      <Svg width={width} height={height} style={StyleSheet.absoluteFill} pointerEvents="none">
        {/* guide corners, lime when the checks pass */}
        {[[left, top, 1, 1], [left + frameW, top, -1, 1], [left, top + frameH, 1, -1], [left + frameW, top + frameH, -1, -1]].map(([x, y, dx, dy], i) => (
          <Path key={i} d={`M${x} ${y + dy * 26} V${y} H${x + dx * 26}`} stroke={a.ready ? colors.lime : '#ffffff'} strokeWidth={3} fill="none" strokeLinecap="round" />
        ))}
        <Line x1={left - 14} x2={left} y1={top + margin} y2={top + margin} stroke={colors.cyan} strokeWidth={2} />
        <Line x1={left - 14} x2={left} y1={top + frameH - margin} y2={top + frameH - margin} stroke={colors.cyan} strokeWidth={2} />
        <Line x1={width / 2} x2={width / 2} y1={top} y2={top + frameH} stroke="#ffffff" strokeOpacity={0.12} strokeDasharray="4 6" />
        {/* the landmarks the camera found */}
        {Object.values(c.last?.points ?? {}).map((p, i) => p && <Circle key={i} cx={left + p.x * frameW} cy={top + p.y * frameH} r={3} fill={colors.cyan} fillOpacity={0.4 + 0.6 * p.c} />)}
      </Svg>
      {/* level: a line that tilts with the phone and turns lime when straight */}
      <View style={[styles.level, { top: insets.top + 64 }]} accessible accessibilityLabel={level ? 'Phone level' : `Phone tilted ${Math.round(roll)} degrees`}>
        <View style={{ width: 120, height: 2, backgroundColor: level ? colors.lime : colors.amber, transform: [{ rotate: `${-roll}deg` }] }} />
        <T v="footnote" color={level ? colors.lime : colors.amber}>{level ? 'Level' : `${Math.round(Math.abs(roll))}°`}</T>
      </View>
      <View style={[chrome.top, { top: insets.top + space.sm }]}>
        <Press onPress={() => { dispatch({ type: 'stop' }); }} style={chrome.round} label="Stop and review"><Icon name="xmark" size={16} /></Press>
        <PoseTrack c={c} />
        {/* One lens per session (it is stored with the session), so it is chosen before the first photo. */}
        <Press onPress={flip} disabled={c.shots.length > 0 || c.phase.kind === 'countdown' || c.phase.kind === 'capturing'} style={[chrome.round, c.shots.length > 0 && { opacity: 0.4 }]} label={front ? 'Use the back camera' : 'Use the front camera, facing you'}>
          <Icon name="arrow.triangle.2.circlepath.camera" size={18} color={front ? colors.cyan : colors.text} />
        </Press>
      </View>
      {c.phase.kind === 'countdown' && (
        <View style={styles.countdown} pointerEvents="none" accessibilityLiveRegion="assertive">
          <T v="hero">{shownSeconds}</T>
          <T v="headline">Hold still</T>
        </View>
      )}
      <View style={[styles.bottom, { paddingBottom: insets.bottom + space.lg }]}>
        <View style={styles.guide} accessibilityLiveRegion="polite">
          <T v="headline">{c.phase.kind === 'countdown' ? POSES.find((p) => p.id === pose)!.name : a.ready ? (c.settings.auto ? 'Hold still…' : 'Ready: press the shutter') : ISSUE_TEXT[a.issues[0]]}</T>
          <T v="footnote" color={colors.dim}>{status?.status === 'interrupted' ? `Camera paused (${status.message}).` : c.error ? c.error : `${shortOf(pose)} · ${c.settings.auto ? 'hands-free' : 'manual'} · ${c.settings.countdownSeconds} s`}</T>
        </View>
        <Row gap={6} style={{ justifyContent: 'center', flexWrap: 'wrap', paddingHorizontal: space.sm }}>
          {([['One person', !a.issues.includes('people') && !a.issues.includes('noBody')], ['Framing', !a.issues.some((i) => i === 'stepBack' || i === 'stepIn' || i === 'noBody')], ['Level', !a.issues.includes('level')], ['Light', !a.issues.includes('dark') && !a.issues.includes('bright')]] as const).map(([label, ok]) => (
            <View key={label} style={[styles.pill, { borderColor: ok ? alpha(colors.lime, 0.5) : alpha(colors.amber, 0.6) }]}><T v="footnote" color={ok ? colors.lime : colors.amber}>{ok ? '●' : '○'} {label}</T></View>
          ))}
        </Row>
        <Row style={{ justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: space.lg }}>
          <Press onPress={() => setGhost(!ghost)} style={styles.side} label={ghost ? 'Hide last photo' : 'Show last photo'}>
            <Icon name="square.on.square" size={20} color={ghost && ghostView ? colors.cyan : colors.dim} /><T v="footnote" color={colors.dim}>{ghostView ? 'Ghost' : 'No ghost'}</T>
          </Press>
          {c.phase.kind === 'countdown'
            ? <Press onPress={() => dispatch({ type: 'cancel' })} style={[styles.shutter, { borderColor: colors.amber }]} label="Stop the countdown"><Icon name="stop.fill" size={26} color={colors.amber} /></Press>
            : <Press onPress={() => dispatch({ type: 'shutter', at: clock() })} style={styles.shutter} label="Take the photo" disabled={c.phase.kind === 'capturing'}><View style={styles.shutterIn} /></Press>}
          {c.phase.kind === 'countdown'
            ? <Press onPress={() => dispatch({ type: 'shutter', at: clock() })} style={styles.side} label="Take the photo now"><Icon name="bolt.fill" size={20} color={colors.lime} /><T v="footnote" color={colors.lime}>Now</T></Press>
            : <Press onPress={() => dispatch({ type: 'skip' })} style={styles.side} label={`Skip ${shortOf(pose)}`}><Icon name="forward.fill" size={20} color={colors.dim} /><T v="footnote" color={colors.dim}>Skip</T></Press>}
        </Row>
      </View>
    </View>
    </PrivacyGate>
  );
}

const styles = StyleSheet.create({
  track: { flex: 1, alignItems: 'center', backgroundColor: 'rgba(20,23,29,0.7)', borderRadius: radius.xl, paddingHorizontal: space.md, height: 48 },
  dot: { width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, borderColor: colors.surface3, alignItems: 'center', justifyContent: 'center' },
  close: { position: 'absolute', right: space.lg, width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' },
  level: { position: 'absolute', alignSelf: 'center', alignItems: 'center', gap: 4 },
  countdown: { position: 'absolute', alignSelf: 'center', top: '38%', width: 150, height: 150, borderRadius: 75, backgroundColor: 'rgba(0,0,0,0.5)', borderWidth: 5, borderColor: colors.lime, alignItems: 'center', justifyContent: 'center' },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, gap: space.md, paddingTop: space.lg, backgroundColor: 'rgba(0,0,0,0.55)' },
  guide: { alignSelf: 'center', alignItems: 'center', backgroundColor: 'rgba(20,23,29,0.75)', borderRadius: radius.lg, paddingHorizontal: space.lg, paddingVertical: space.sm, gap: 2 },
  pill: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 5, backgroundColor: 'rgba(20,23,29,0.6)' },
  shutter: { width: 78, height: 78, borderRadius: 39, borderWidth: 4, borderColor: colors.cyan, alignItems: 'center', justifyContent: 'center' },
  shutterIn: { width: 62, height: 62, borderRadius: 31, backgroundColor: colors.cyan },
  side: { width: 64, minHeight: 56, alignItems: 'center', justifyContent: 'center', gap: 4 },
  reviewTile: { backgroundColor: colors.surface, borderRadius: radius.md, padding: 6, gap: 4, borderWidth: 1.5, borderColor: 'transparent' },
  mini: { minHeight: 44, paddingHorizontal: 8, justifyContent: 'center', borderRadius: radius.sm, backgroundColor: colors.surface2 },
});
