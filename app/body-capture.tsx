import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Alert, AppState, Linking, Platform, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Line, Path } from 'react-native-svg';

import { BodyCameraView, bodyCamera, signalsOf, type BodyCameraHandle, type CameraStatus } from '../modules/body-camera';
import { Icon, type IconName } from '../src/components/Icon';
import { chrome } from '../src/components/overlayChrome';
import { PrivacyGate } from '../src/components/PrivacyGate';
import { Box, cut } from '../src/components/Panel';
import { Button, Press, Row, T } from '../src/components/ui';
import { allViews, baselineOf, defaultQueue, POSES, PROTOCOL } from '../src/domain/bodyStudio';
import { assess, currentPose, ISSUE_TEXT, keptStandardized, needsReview, startCapture, step, type Capture, type Cue, type Event, secondsLeft } from '../src/domain/capture';
import type { CaptureSetup } from '../src/domain/types';
import { useScreenOn } from '../src/keepAwake';
import { savePhotos } from '../src/savePhotos';
import { play, say, stopCue } from '../src/sound';
import { deleteTemp, photoUri } from '../src/storage';
import { useStore } from '../src/store';
import { alpha, colors, radius, space } from '../src/theme';
import { Photo } from '../src/components/Photo';

/** Event time (handlers and timers, never during render). */
const clock = () => Date.now();
const shortOf = (id: string) => POSES.find((p) => p.id === id)!.short;


/** The pose track: done, now, next (the same reading as the workout's step chain). */
function PoseTrack({ c }: { c: Capture }) {
  return (
    <Row gap={6} style={styles.track}>
      {c.queue.map((p, i) => {
        const done = c.shots.some((x) => x.pose === p);
        const skipped = c.skipped.includes(p);
        const now = i === c.index && c.phase.kind !== 'final';
        return (
          <View key={p} style={{ flex: 1, gap: 5, alignItems: 'center', opacity: skipped ? 0.4 : 1 }} accessible accessibilityLabel={`${shortOf(p)}: ${done ? 'taken' : skipped ? 'skipped' : now ? 'now' : 'next'}`}>
            <View style={{ alignSelf: 'stretch', height: 4, borderRadius: 1, backgroundColor: done ? colors.lime : now ? alpha(colors.cyan, 0.55) : 'rgba(255,255,255,0.18)' }} />
            <T numberOfLines={1} style={{ fontSize: 10, fontWeight: '700', letterSpacing: 0.6, textTransform: 'uppercase', color: done ? colors.lime : now ? colors.text : colors.faint }}>{shortOf(p).replace(/ relaxed$/, '')}</T>
          </View>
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
      <T v="footnote" color={colors.dim}>Kept as taken, the head pixelated when Hide my face is on (Body Studio settings). A photo kept as unstandardized can still be looked at, but is never compared as like for like.</T>
      <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
        {c.queue.map((pose) => {
          const shot = c.shots.find((x) => x.pose === pose);
          if (!shot) return (
            <Box key={pose} style={[styles.reviewTile, { width: w, height: w * 1.45, justifyContent: 'center' }]}>
              <T v="footnote" color={colors.faint} style={{ textAlign: 'center' }}>{shortOf(pose)}{'\n'}skipped</T>
              <Press onPress={() => dispatch({ type: 'retake', pose })} label={`Take ${shortOf(pose)}`}><T v="label" color={colors.cyan} style={{ textAlign: 'center', paddingTop: space.sm }}>Take it</T></Press>
            </Box>
          );
          const reason = needsReview(shot.quality);
          const state = shot.accepted === false ? 'unstandardized' : keptStandardized(shot) ? 'kept' : 'check';
          return (
            <Box key={pose} style={[styles.reviewTile, { width: w }, state === 'check' && { borderColor: colors.amber }, state === 'kept' && { borderColor: alpha(colors.lime, 0.5) }]}>
              <Photo source={shot.uri} style={{ width: '100%', height: w * 1.3 }} accessibilityLabel={shortOf(pose)} />
              <T v="footnote" numberOfLines={1}>{shortOf(pose)}</T>
              <T v="footnote" color={state === 'check' ? colors.amber : state === 'kept' ? colors.lime : colors.faint} numberOfLines={2}>
                {state === 'check' ? `${reason}: keep it?` : state === 'kept' ? (shot.accepted && reason ? `Kept (${reason.toLowerCase()})` : 'Kept') : 'Unstandardized'}
              </T>
              <Row gap={4} style={{ flexWrap: 'wrap' }}>
                <Press onPress={() => dispatch({ type: 'retake', pose })} label={`Retake ${shortOf(pose)}`} style={styles.mini}><T v="footnote" color={colors.cyan}>Retake</T></Press>
                {state !== 'kept' && <Press onPress={() => dispatch({ type: 'accept', pose, accepted: true })} label={`Keep ${shortOf(pose)}`} style={styles.mini}><T v="footnote" color={colors.lime}>Keep</T></Press>}
                {state !== 'unstandardized' && <Press onPress={() => dispatch({ type: 'accept', pose, accepted: false })} label={`Keep ${shortOf(pose)} as unstandardized`} style={styles.mini}><T v="footnote" color={colors.dim}>Unstd.</T></Press>}
              </Row>
            </Box>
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
  const [c, setC] = useState<Capture>(() => startCapture(prefs.queue.length ? prefs.queue : defaultQueue(prefs.side), { auto: prefs.auto, countdownSeconds: prefs.countdownSeconds, waitForVoice: prefs.voice, timed: !!prefs.timed }));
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
        // Read now, not when this handler was made: the voice can be switched on the camera.
        if (useStore.getState().bodyPrefs.voice) say(cue.text, { latest: true }).then(() => dispatch({ type: 'spoken', at: clock(), saidAt }));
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
    try {
      // The entered setup (height, distance, light...) with what the camera reported; nothing assumed.
      const entered = prefs.setup;
      const setup: CaptureSetup = {
        camera: meta.current.camera ?? 'unknown', zoom: meta.current.zoom, orientation: 'portrait',
        heightCm: entered?.heightCm ?? null, distanceCm: entered?.distanceCm ?? null, lighting: entered?.lighting ?? null, clothing: entered?.clothing ?? null, beforeTraining: entered?.beforeTraining ?? null,
      };
      // Copied: the camera's temporary files stay until the save has succeeded.
      const facesShow = await savePhotos(ref.current.shots.map((shot) => {
        const standardized = keptStandardized(shot);
        return { from: shot.uri, view: { pose: shot.pose, capturedAt: shot.capturedAt, standardized, mirrored: shot.mirrored, quality: shot.quality, ...(standardized && needsReview(shot.quality) ? { overridden: true } : {}) } };
      }), { protocol: PROTOCOL.id, source: 'camera', capturedAt: ref.current.shots[0].capturedAt, setup });
      dispatch({ type: 'committed' });
      for (const x of ref.current.shots) deleteTemp(x.uri);
      if (facesShow) Alert.alert('Face not hidden', facesShow);
      router.back();
    } catch (err) {
      // Nothing half-saved (savePhotos): the photos taken are still there for another try.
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
        {/* the pose to stand in: dashed amber until the checks pass, then solid lime */}
        <Path d={outline(pose, width / 2, top + margin, (frameH - margin * 2) / 200)} stroke={a.ready ? colors.lime : colors.amber} strokeWidth={a.ready ? 2.5 : 2}
          strokeDasharray={a.ready ? undefined : '6 6'} strokeOpacity={0.9} fill="none" />
        {/* the feet line: the margin the photo keeps under the feet */}
        <Line x1={left + 12} x2={left + frameW - 12} y1={top + frameH - margin} y2={top + frameH - margin} stroke="#ffffff" strokeOpacity={0.25} strokeDasharray="3 7" />
        {/* the level: the iPhone camera's horizon, two halves tilting with the phone, one lime line when straight */}
        {level ? (
          <Line x1={left + 6} x2={left + frameW - 6} y1={top + frameH / 2} y2={top + frameH / 2} stroke={colors.lime} strokeWidth={2} />
        ) : (
          <>
            <Line x1={left + 6} x2={width / 2 - 18} y1={top + frameH / 2} y2={top + frameH / 2} stroke={colors.amber} strokeWidth={2} rotation={-roll} origin={`${width / 2}, ${top + frameH / 2}`} />
            <Line x1={width / 2 + 18} x2={left + frameW - 6} y1={top + frameH / 2} y2={top + frameH / 2} stroke={colors.amber} strokeWidth={2} rotation={-roll} origin={`${width / 2}, ${top + frameH / 2}`} />
          </>
        )}
      </Svg>
      <View style={[chrome.top, { top: insets.top + space.sm }]}>
        <Press onPress={() => { dispatch({ type: 'stop' }); }} style={styles.round} label="Stop and review"><Icon name="xmark" size={15} /></Press>
        <PoseTrack c={c} />
        {/* One lens per session (it is stored with the session), so it is chosen before the first photo. */}
        <Press onPress={flip} disabled={c.shots.length > 0 || c.phase.kind === 'countdown' || c.phase.kind === 'capturing'} style={[styles.round, c.shots.length > 0 && { opacity: 0.4 }]} label={front ? 'Use the back camera' : 'Use the front camera, facing you'}>
          <Icon name="arrow.triangle.2.circlepath.camera" size={17} color={front ? colors.cyan : colors.text} />
        </Press>
      </View>
      {/* One thing to do, only while something is off; the countdown speaks for itself. */}
      {c.phase.kind !== 'countdown' && (!a.ready || !c.settings.auto || c.settings.timed) && (
        <Box style={[styles.cue, { top: insets.top + 74 }]} accessibilityLiveRegion="polite">
          {!a.ready && <Icon name={CUE_ICON[a.issues[0]] ?? 'exclamationmark.circle'} size={14} color={colors.amber} />}
          <T v="headline" color={a.ready ? colors.lime : colors.text}>{a.ready ? c.settings.timed ? 'One press, then every pose' : 'Ready: press the shutter' : ISSUE_TEXT[a.issues[0]]}</T>
        </Box>
      )}
      {(status?.status === 'interrupted' || c.error) && (
        <T v="footnote" color={colors.amber} style={[styles.note, { top: insets.top + 118 }]}>{status?.status === 'interrupted' ? `Camera paused (${status.message})` : c.error}</T>
      )}
      {/* The timer, on the camera itself: its seconds, a plain timer for every pose, and the voice. */}
      <View style={[styles.checks, { right: undefined, left: 14, top: top + frameH * 0.32 }]}>
        <Press onPress={() => { const countdownSeconds = SECONDS[(SECONDS.indexOf(c.settings.countdownSeconds) + 1) % SECONDS.length]; s.setBodyPrefs({ countdownSeconds }); dispatch({ type: 'settings', patch: { countdownSeconds } }); }} disabled={c.phase.kind === 'countdown'} hitSlop={5} style={[styles.check, styles.tool]} label={`Countdown ${c.settings.countdownSeconds} seconds. Tap to change.`}>
          <T style={{ fontSize: 14, fontWeight: '800', color: colors.text }}>{c.settings.countdownSeconds}s</T>
        </Press>
        <Press onPress={() => { const timed = !c.settings.timed; s.setBodyPrefs({ timed }); dispatch({ type: 'settings', patch: { timed } }); }} hitSlop={5} style={[styles.check, styles.tool, c.settings.timed && styles.toolOn]} label={`Timer for every pose, ${c.settings.timed ? 'on' : 'off'}`}>
          <Icon name="timer" size={16} color={c.settings.timed ? colors.cyan : colors.text} />
        </Press>
        <Press onPress={() => { const voice = !prefs.voice; if (!voice) stopCue(); s.setBodyPrefs({ voice }); dispatch({ type: 'settings', patch: { waitForVoice: voice } }); }} disabled={c.phase.kind === 'countdown'} hitSlop={5} style={[styles.check, styles.tool, prefs.voice && styles.toolOn]} label={`Voice coach, ${prefs.voice ? 'on' : 'off'}`}>
          <Icon name={prefs.voice ? 'speaker.wave.2.fill' : 'speaker.slash.fill'} size={15} color={prefs.voice ? colors.cyan : colors.text} />
        </Press>
      </View>
      {/* The four checks as icons: one person, framing, level, light. */}
      <View style={[styles.checks, { top: top + frameH * 0.32 }]} accessible accessibilityLabel={`${CHECKS.map(([label, ok]) => `${label} ${ok(a.issues) ? 'fine' : 'not yet'}`).join(', ')}; ${level ? 'phone level' : `phone tilted ${Math.round(Math.abs(roll))} degrees`}`}>
        {CHECKS.map(([label, ok, icon]) => (
          <Box key={label} style={[styles.check, { borderColor: ok(a.issues) ? colors.lime : colors.amber }]}>
            <Icon name={icon} size={15} color={ok(a.issues) ? colors.lime : colors.amber} />
          </Box>
        ))}
      </View>
      {c.phase.kind === 'countdown' && (
        <View style={styles.countdown} pointerEvents="none" accessibilityLiveRegion="assertive">
          <T style={styles.count}>{shownSeconds}</T>
          <T style={styles.hold}>Hold still</T>
        </View>
      )}
      <LinearGradient colors={['transparent', 'rgba(0,0,0,0.78)']} style={[styles.bottom, { paddingBottom: insets.bottom + space.lg }]} pointerEvents="box-none">
        {/* The last photo of this pose: tap to lay it over as a ghost. */}
        <Press onPress={() => setGhost(!ghost)} disabled={!ghostView} style={[styles.thumb, ghost && ghostView && styles.thumbOn]} label={ghostView ? (ghost ? 'Hide the last photo' : 'Show the last photo over the camera') : 'No earlier photo of this pose'}>
          {ghostView ? <Image source={photoUri(ghostView.asset.path)} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : <Icon name="person.fill" size={18} color={colors.faint} />}
        </Press>
        {c.phase.kind === 'countdown' ? (
          <Press onPress={() => dispatch({ type: 'cancel' })} style={styles.shutter} label="Stop the countdown">
            <Svg width={84} height={84} style={StyleSheet.absoluteFill}>
              <Path d={RIM} stroke="rgba(255,255,255,0.25)" strokeWidth={4} fill="none" />
              <Path d={RIM} stroke={colors.accent} strokeWidth={4} fill="none" strokeDasharray={`${ROUND}`} strokeDashoffset={ROUND * (1 - shownSeconds / Math.max(1, c.settings.countdownSeconds))} />
            </Svg>
            <Box style={styles.stop} />
          </Press>
        ) : (
          <Press onPress={() => dispatch({ type: 'shutter', at: clock() })} style={styles.shutter} label="Take the photo" disabled={c.phase.kind === 'capturing'}>
            <Svg width={84} height={84} style={StyleSheet.absoluteFill}><Path d={RIM} stroke={a.ready ? colors.accent : 'rgba(255,255,255,0.85)'} strokeWidth={4} fill="none" /></Svg>
            <Box style={[styles.shutterIn, !a.ready && { opacity: 0.45 }]} />
          </Press>
        )}
        {c.phase.kind === 'countdown'
          ? <Press onPress={() => dispatch({ type: 'shutter', at: clock() })} style={styles.side} label="Take the photo now"><Icon name="bolt.fill" size={20} color={colors.lime} /><T v="footnote" color={colors.lime} style={{ fontWeight: '600' }}>Now</T></Press>
          : <Press onPress={() => dispatch({ type: 'skip', at: clock() })} style={styles.side} label={`Skip ${shortOf(pose)}`}><Icon name="forward.fill" size={18} color={colors.dim} /><T v="footnote" color={colors.dim} style={{ fontWeight: '600' }}>Skip</T></Press>}
      </LinearGradient>
    </View>
    </PrivacyGate>
  );
}

/** The shutter's rim, cut like everything else, and its length. */
const RIM = cut(84, 84, 20, 3), ROUND = 4 * 78 - (4 - 2 * Math.SQRT2) * (20 - 2 * 3 * 0.29);
/** The countdowns offered on the camera; any other length is set before the session. */
const SECONDS = [3, 5, 10, 15, 20];
/** What to do for each issue, as an icon beside the one instruction. */
const CUE_ICON: Partial<Record<string, IconName>> = { noBody: 'figure.stand', people: 'person.2.fill', stepBack: 'arrow.down', stepIn: 'arrow.up', level: 'iphone', dark: 'sun.max.fill', bright: 'sun.max.fill', unsure: 'hourglass' };
/** The four checks: one person, framing, level, light. */
const CHECKS: [string, (issues: string[]) => boolean, IconName][] = [
  ['One person', (i) => !i.includes('people') && !i.includes('noBody'), 'person.fill'],
  ['Framing', (i) => !i.some((x) => x === 'stepBack' || x === 'stepIn' || x === 'noBody'), 'viewfinder'],
  ['Level', (i) => !i.includes('level'), 'level'],
  ['Light', (i) => !i.includes('dark') && !i.includes('bright'), 'sun.max.fill'],
];

/**
 * The outline of the pose to stand in, drawn in a 100 × 200 box (head top at 0, feet at 200), centred on
 * `cx`, its top at `y0`, `k` points a unit: relaxed front or back, a side, or arms raised (double biceps).
 */
function outline(pose: string, cx: number, y0: number, k: number) {
  const side = pose.startsWith('side');
  const biceps = pose.includes('biceps');
  const head = side ? { x: 52, y: 13, r: 11 } : { x: 50, y: 13, r: 12 };
  const body = side
    ? 'M46 26 L45 34 Q40 40 40 52 L41 100 Q42 112 44 116 L45 196 M56 26 L58 34 Q64 42 62 56 L60 98 Q60 110 57 116 L56 196 M50 38 L51 104'
    : `${biceps ? 'M31 36 L15 34 L9 16 M69 36 L85 34 L91 16' : 'M31 34 Q50 28 69 34 L80 41 Q85 45 86 52 L91 108 M31 34 L20 41 Q15 45 14 52 L9 108'} M32 42 L30 100 Q31 110 36 113 L37 196 M68 42 L70 100 Q69 110 64 113 L63 196 M50 113 L50 192`;
  const X = (x: number) => (cx + (x - 50) * k).toFixed(1);
  const Y = (y: number) => (y0 + y * k).toFixed(1);
  const path = body.replace(/([MLQ])\s*([\d.]+) ([\d.]+)(?: ([\d.]+) ([\d.]+))?/g, (_m, c, a1, b1, a2, b2) =>
    `${c}${X(+a1)} ${Y(+b1)}${a2 !== undefined ? ` ${X(+a2)} ${Y(+b2)}` : ''}`);
  const r = head.r * k;
  const hx = +X(head.x), hy = +Y(head.y);
  return `M${(hx - r).toFixed(1)} ${hy.toFixed(1)} a${r.toFixed(1)} ${r.toFixed(1)} 0 1 0 ${(2 * r).toFixed(1)} 0 a${r.toFixed(1)} ${r.toFixed(1)} 0 1 0 ${(-2 * r).toFixed(1)} 0 ${path}`;
}

const styles = StyleSheet.create({
  track: { flex: 1, paddingHorizontal: 4 },
  round: { width: 40, height: 40, borderRadius: radius.lg, backgroundColor: 'rgba(13,15,19,0.55)', alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.14)' },
  close: { position: 'absolute', right: space.lg, width: 44, height: 44, borderRadius: radius.lg, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' },
  cue: { position: 'absolute', alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, height: 40, borderRadius: radius.lg, backgroundColor: 'rgba(13,15,19,0.66)', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.14)' },
  note: { position: 'absolute', alignSelf: 'center', textAlign: 'center', paddingHorizontal: space.lg },
  checks: { position: 'absolute', right: 14, gap: 10 },
  check: { width: 36, height: 36, borderRadius: radius.lg, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(13,15,19,0.5)' },
  tool: { borderColor: 'rgba(255,255,255,0.22)' },
  toolOn: { borderColor: colors.cyan },
  countdown: { position: 'absolute', alignSelf: 'center', top: '36%', alignItems: 'center' },
  count: { fontSize: 120, lineHeight: 130, fontWeight: '200', color: colors.text, letterSpacing: -4, textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 24 },
  hold: { fontSize: 15, fontWeight: '700', letterSpacing: 1.5, textTransform: 'uppercase', color: colors.lime, marginTop: -6 },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: 70, paddingHorizontal: space.xxl, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  thumb: { width: 50, height: 64, borderRadius: radius.md, overflow: 'hidden', borderWidth: 2, borderColor: 'rgba(255,255,255,0.7)', alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface2 },
  thumbOn: { borderColor: colors.cyan },
  shutter: { width: 84, height: 84, alignItems: 'center', justifyContent: 'center' },
  shutterIn: { width: 64, height: 64, borderRadius: 15, backgroundColor: '#ffffff' },
  stop: { width: 30, height: 30, borderRadius: radius.md, backgroundColor: colors.amber },
  side: { width: 50, minHeight: 56, alignItems: 'center', justifyContent: 'center', gap: 4 },
  reviewTile: { backgroundColor: colors.surface, borderRadius: radius.md, padding: 6, gap: 4, borderWidth: 1.5, borderColor: 'transparent' },
  mini: { minHeight: 44, paddingHorizontal: 8, justifyContent: 'center', borderRadius: radius.sm, backgroundColor: colors.surface2 },
});
