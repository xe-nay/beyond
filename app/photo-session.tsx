import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Alert, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';

import { bodyCamera } from '../modules/body-camera';
import { Icon } from '../src/components/Icon';
import { PrivacyGate } from '../src/components/PrivacyGate';
import { Button, Card, Chip, Press, Row, Screen, Segmented, Stepper, T, Toggle } from '../src/components/ui';
import { defaultQueue, POSES } from '../src/domain/bodyStudio';
import type { CaptureSetup, PhotoAsset, PhotoSession, PoseId } from '../src/domain/types';
import { commitPhoto, photoUri, stagePhoto, uncommitPhoto } from '../src/storage';
import { today, uid, useStore } from '../src/store';
import { colors, radius, space } from '../src/theme';

// What the person enters; the camera, lens and orientation are filled in from the camera itself when photos are taken.
const EMPTY: CaptureSetup = { camera: 'unknown', zoom: null, orientation: 'unknown', heightCm: null, distanceCm: null, lighting: null, clothing: null, beforeTraining: true };

/** The last session drawn to scale: the phone on its stand, the floor mark, the light. Unknown values say so. */
function SetupDrawing({ setup, width }: { setup: CaptureSetup; width: number }) {
  const H = 170, floor = 140;
  const phoneX = 50, personX = width - 70;
  const phoneY = floor - 58;
  const cm = (v: number | null) => (v === null ? '?' : v >= 100 ? `${(v / 100).toFixed(2).replace(/0$/, '')} m` : `${v} cm`);
  return (
    <Svg width={width} height={H} accessibilityLabel={`Phone at ${cm(setup.heightCm)} high, ${cm(setup.distanceCm)} from the floor mark, rear camera at 1×, portrait.`}>
      <Line x1={8} y1={floor} x2={width - 8} y2={floor} stroke={colors.surface3} strokeWidth={2} />
      <G stroke={colors.steel} strokeWidth={2} strokeLinecap="round">
        <Line x1={phoneX} y1={phoneY + 18} x2={phoneX - 12} y2={floor} /><Line x1={phoneX} y1={phoneY + 18} x2={phoneX + 12} y2={floor} /><Line x1={phoneX} y1={phoneY + 18} x2={phoneX} y2={floor} />
      </G>
      <Rect x={phoneX - 6} y={phoneY - 4} width={12} height={22} rx={3} fill={colors.cyan} />
      <Path d={`M${phoneX + 6} ${phoneY + 6} L${personX - 10} 24 M${phoneX + 6} ${phoneY + 6} L${personX - 10} ${floor}`} stroke={colors.cyan} strokeOpacity={0.35} strokeDasharray="3 4" />
      <G stroke={colors.lime} strokeWidth={1.2}><Line x1={22} y1={phoneY + 6} x2={22} y2={floor} /><Line x1={17} y1={phoneY + 6} x2={27} y2={phoneY + 6} /><Line x1={17} y1={floor} x2={27} y2={floor} /></G>
      <SvgText x={14} y={(phoneY + floor) / 2 + 4} fill={setup.heightCm === null ? colors.faint : colors.lime} fontSize={11} fontWeight="700" textAnchor="middle" rotation={-90} origin={`14, ${(phoneY + floor) / 2}`}>{cm(setup.heightCm)}</SvgText>
      {/* a neutral standing figure */}
      <Circle cx={personX} cy={34} r={9} fill={colors.surface3} />
      <Path d={`M${personX - 12} 50 Q${personX} 44 ${personX + 12} 50 L${personX + 9} 96 L${personX + 6} ${floor} L${personX + 1} ${floor} L${personX} 100 L${personX - 1} ${floor} L${personX - 6} ${floor} L${personX - 9} 96 Z`} fill={colors.surface3} />
      <G stroke={colors.amber} strokeWidth={2} strokeLinecap="round"><Line x1={personX - 6} y1={floor + 6} x2={personX + 6} y2={floor + 12} /><Line x1={personX + 6} y1={floor + 6} x2={personX - 6} y2={floor + 12} /></G>
      <G stroke={colors.lime} strokeWidth={1.2}><Line x1={phoneX} y1={floor + 20} x2={personX} y2={floor + 20} /><Line x1={phoneX} y1={floor + 15} x2={phoneX} y2={floor + 25} /><Line x1={personX} y1={floor + 15} x2={personX} y2={floor + 25} /></G>
      <Rect x={(phoneX + personX) / 2 - 26} y={floor + 12} width={52} height={16} rx={8} fill={colors.surface} />
      <SvgText x={(phoneX + personX) / 2} y={floor + 24} fill={setup.distanceCm === null ? colors.faint : colors.lime} fontSize={11} fontWeight="700" textAnchor="middle">{cm(setup.distanceCm)}</SvgText>
      <SvgText x={phoneX + 14} y={phoneY - 10} fill={colors.dim} fontSize={10}>Rear · 1× · portrait</SvgText>
      {setup.lighting ? <SvgText x={(phoneX + personX) / 2} y={16} fill={colors.dim} fontSize={10} textAnchor="middle">{setup.lighting}</SvgText> : null}
    </Svg>
  );
}

/** Imported photos wait here until each has a pose (or stays unlabelled), then save as one unstandardized session. */
function ImportPhotos({ onDone }: { onDone: () => void }) {
  const s = useStore();
  const [items, setItems] = useState<{ id: string; uri: string; pose: PoseId }[]>([]);
  const busy = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const pick = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1, allowsMultipleSelection: true, selectionLimit: 6, exif: false });
    if (r.canceled) return;
    setItems((x) => [...x, ...r.assets.map((a) => { const id = uid(); return { id, uri: stagePhoto(a.uri, id), pose: 'unknown' as PoseId }; })]);
  };
  const cycle = (p: PoseId): PoseId => { const order = POSES.map((x) => x.id); return order[(order.indexOf(p) + 1) % order.length]; };
  const save = async () => {
    if (busy.current) return; // one save, however fast the taps
    busy.current = true;
    const committed: string[] = [];
    try {
      const entryId = s.bodyCheckFor(today());
      const at = new Date().toISOString();
      const assets: PhotoAsset[] = [];
      let unhidden = 0; // photos where no head was found (or hiding failed): said after the save
      for (const it of items) {
        const path = commitPhoto(it.id);
        committed.push(it.id);
        // The head pixelated in the photo itself before its checksum, when chosen (Body Studio settings).
        if (s.bodyPrefs.hideFace !== false) { const n = await bodyCamera.hideFace(photoUri(path)).catch(() => -1); if (n === 0 || n === -1) unhidden += 1; }
        const [sha256, size] = await Promise.all([bodyCamera.sha256(photoUri(path)).catch(() => null), bodyCamera.imageSize(photoUri(path)).catch(() => null)]);
        assets.push({ id: it.id, path, sha256, width: size?.width ?? null, height: size?.height ?? null, createdAt: at });
      }
      const session: PhotoSession = {
        id: uid(), entryId, protocol: 'unknown', source: 'import', capturedAt: null, setup: null,
        views: items.map((it) => ({ id: `${it.id}-v`, pose: it.pose, assetId: it.id, capturedAt: null, standardized: false, mirrored: false, quality: null })),
      };
      s.savePhotoSession(session, assets);
      if (unhidden) Alert.alert('Face not hidden', `No head was found in ${unhidden === 1 ? 'one photo' : `${unhidden} photos`}, so the face may show. Check before you share.`);
      onDone();
    } catch (e) {
      for (const id of committed) uncommitPhoto(id); // back to staging: a retry finds them
      busy.current = false;
      setError(`Not saved: ${String((e as Error)?.message ?? e)}`);
    }
  };
  return (
    <Card style={{ gap: space.md }}>
      <T v="headline">Import from your library</T>
      <T v="footnote" color={colors.dim}>Imported photos are kept as they are and marked unstandardized: they can be looked at side by side, never counted as comparable. Tap the label under a photo to set its pose.</T>
      <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
        {items.map((it) => (
          <Press key={it.id} onPress={() => setItems(items.map((x) => (x.id === it.id ? { ...x, pose: cycle(x.pose) } : x)))} style={{ width: 92, gap: 4 }} label={`Pose: ${POSES.find((p) => p.id === it.pose)!.name}. Tap to change.`}>
            <Image source={it.uri} style={{ width: 92, height: 122, borderRadius: radius.sm }} contentFit="cover" />
            <T v="footnote" color={it.pose === 'unknown' ? colors.faint : colors.cyan} numberOfLines={1}>{POSES.find((p) => p.id === it.pose)!.short}</T>
          </Press>
        ))}
      </Row>
      {error && <T v="footnote" color={colors.amber}>{error}</T>}
      <Row gap={space.sm}>
        <Button small kind="secondary" icon="photo.fill" title={items.length ? 'Add more' : 'Choose photos'} onPress={pick} style={{ flex: 1 }} />
        {items.length > 0 && <Button small kind="lime" icon="checkmark" title={`Save ${items.length}`} onPress={save} style={{ flex: 1 }} />}
      </Row>
    </Card>
  );
}

/** A new photo session: the setup to repeat, the poses and their order, how hands-free it runs. */
export default function PhotoSessionSetup() {
  const router = useRouter();
  const s = useStore();
  const p = s.bodyPrefs;
  const { width } = useWindowDimensions();
  const [setup, setSetup] = useState<CaptureSetup>(p.setup ?? EMPTY);
  const [importing, setImporting] = useState(false);
  const queue = p.queue;
  const all = POSES.filter((x) => x.id !== 'unknown' && (x.id === 'side-relaxed-left' ? p.side === 'left' : x.id === 'side-relaxed-right' ? p.side === 'right' : true));
  const toggle = (id: PoseId) => s.setBodyPrefs({ queue: queue.includes(id) ? queue.filter((x) => x !== id) : [...queue, id] });
  const move = (i: number, d: -1 | 1) => { const q = [...queue]; const j = i + d; if (j < 0 || j >= q.length) return; [q[i], q[j]] = [q[j], q[i]]; s.setBodyPrefs({ queue: q }); };
  const setSide = (side: 'right' | 'left') => s.setBodyPrefs({ side, queue: queue.map((x) => (x.startsWith('side-relaxed') ? (side === 'right' ? 'side-relaxed-right' : 'side-relaxed-left') : x)) });
  const open = () => { s.setBodyPrefs({ setup }); router.push('/body-capture'); };
  const known = (v: number | null, set: (v: number | null) => void, label: string, def: number) => (
    <Row style={{ justifyContent: 'space-between', minHeight: 44 }}>
      <T v="label" style={{ flex: 1 }}>{label}</T>
      {v === null ? <Chip label="Not measured" onPress={() => set(def)} /> : (
        <Row gap={space.sm}><Stepper value={v} onChange={set} step={5} min={20} max={600} format={(x) => `${x} cm`} /><Chip label="Clear" onPress={() => set(null)} /></Row>
      )}
    </Row>
  );

  return (
    <PrivacyGate>
      <Screen style={{ gap: space.md, paddingBottom: 140 }}>
        <Card style={{ gap: space.sm }}>
          <Row style={{ justifyContent: 'space-between' }}><T v="caption" color={colors.dim}>{p.setup ? 'Last session' : 'Your setup'}</T><T v="caption" color={colors.faint}>as you entered it</T></Row>
          <SetupDrawing setup={setup} width={width - space.lg * 4} />
          <T v="footnote" color={colors.dim}>Same spot, same light, similar clothes, before training and at a similar time of day. The phone does not measure these: enter them, or leave them as not measured.</T>
          {known(setup.heightCm, (heightCm) => setSetup({ ...setup, heightCm }), 'Phone height', 110)}
          {known(setup.distanceCm, (distanceCm) => setSetup({ ...setup, distanceCm }), 'Phone to floor mark', 240)}
          <TextInput value={setup.lighting ?? ''} onChangeText={(t) => setSetup({ ...setup, lighting: t || null })} placeholder="Light · e.g. same spot, window light" placeholderTextColor={colors.faint} style={styles.input} />
          <TextInput value={setup.clothing ?? ''} onChangeText={(t) => setSetup({ ...setup, clothing: t || null })} placeholder="Clothing · e.g. black shorts" placeholderTextColor={colors.faint} style={styles.input} />
          <Row style={{ justifyContent: 'space-between', minHeight: 44 }}><T v="label">Before training</T><Toggle value={setup.beforeTraining === true} onChange={(v) => setSetup({ ...setup, beforeTraining: v })} /></Row>
        </Card>

        <Card style={{ gap: space.sm }}>
          <Row style={{ justifyContent: 'space-between' }}><T v="caption" color={colors.dim}>Poses · in this order</T><T v="caption" color={colors.faint}>{queue.length} of {all.length}</T></Row>
          <Segmented options={[{ value: 'right', label: 'Right side' }, { value: 'left', label: 'Left side' }]} value={p.side} onChange={setSide} />
          {[...queue.map((id) => all.find((x) => x.id === id)!).filter(Boolean), ...all.filter((x) => !queue.includes(x.id))].map((pose) => {
            const i = queue.indexOf(pose.id);
            return (
              <Row key={pose.id} style={{ minHeight: 48 }}>
                <Press onPress={() => toggle(pose.id)} hitSlop={8} style={[styles.num, i >= 0 && { backgroundColor: colors.cyan }]} label={`${i >= 0 ? 'Remove' : 'Add'} ${pose.name}`}>
                  {i >= 0 ? <T v="headline" color={colors.black}>{i + 1}</T> : <Icon name="plus" size={14} color={colors.dim} />}
                </Press>
                <T v="label" style={{ flex: 1 }} color={i >= 0 ? colors.text : colors.faint}>{pose.name}</T>
                {i >= 0 && <Row gap={4}>
                  <Press onPress={() => move(i, -1)} disabled={i === 0} hitSlop={8} label={`Move ${pose.name} up`} style={styles.arrow}><Icon name="chevron.up" size={14} color={i === 0 ? colors.faint : colors.cyan} /></Press>
                  <Press onPress={() => move(i, 1)} disabled={i === queue.length - 1} hitSlop={8} label={`Move ${pose.name} down`} style={styles.arrow}><Icon name="chevron.down" size={14} color={i === queue.length - 1 ? colors.faint : colors.cyan} /></Press>
                </Row>}
              </Row>
            );
          })}
          {queue.join() !== defaultQueue(p.side).join() && <Chip label="Back to the standard five" icon="arrow.counterclockwise" onPress={() => s.setBodyPrefs({ queue: defaultQueue(p.side) })} />}
        </Card>

        <Card style={{ gap: space.sm }}>
          <T v="caption" color={colors.dim}>Hands-free</T>
          <Row style={{ justifyContent: 'space-between', minHeight: 44 }}>
            <View style={{ flex: 1 }}><T v="label">Start the countdown by itself</T><T v="footnote" color={colors.dim}>Once you stand still inside the guide for a moment. Stops if it loses you.</T></View>
            <Toggle value={p.auto} onChange={(auto) => s.setBodyPrefs({ auto })} />
          </Row>
          <Row style={{ justifyContent: 'space-between', minHeight: 44 }}><T v="label">Countdown</T><Stepper value={p.countdownSeconds} onChange={(countdownSeconds) => s.setBodyPrefs({ countdownSeconds })} step={1} min={3} max={20} format={(x) => `${x} s`} /></Row>
          <Row style={{ justifyContent: 'space-between', minHeight: 44 }}><T v="label">Spoken guidance</T><Toggle value={p.voice} onChange={(voice) => s.setBodyPrefs({ voice })} /></Row>
        </Card>

        {bodyCamera.available()
          ? <Button kind="primary" icon="camera.fill" title="Open camera" onPress={open} />
          : <T v="footnote" color={colors.dim} style={{ textAlign: 'center' }}>No camera here (simulator or browser preview): import photos instead.</T>}
        {importing ? <ImportPhotos onDone={() => router.back()} /> : <Button kind="secondary" icon="photo.fill" title="Import from library" onPress={() => setImporting(true)} />}
      </Screen>
    </PrivacyGate>
  );
}

const styles = StyleSheet.create({
  input: { backgroundColor: colors.surface2, borderRadius: radius.sm, color: colors.text, paddingHorizontal: space.md, paddingVertical: 12, fontSize: 15 },
  num: { width: 32, height: 32, borderRadius: 16, borderWidth: 1.5, borderColor: colors.surface3, alignItems: 'center', justifyContent: 'center' },
  arrow: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' },
});
