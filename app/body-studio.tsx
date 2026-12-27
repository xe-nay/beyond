import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, StyleSheet, useWindowDimensions, View } from 'react-native';
import Svg, { Line, Path, Rect } from 'react-native-svg';

import { Icon, type IconName } from '../src/components/Icon';
import { PrivacyGate } from '../src/components/PrivacyGate';
import { Mark, Words } from '../src/components/Charts';
import { Box, type Side } from '../src/components/Panel';
import { Card, Chip, Press, Row, Screen, Segmented, T } from '../src/components/ui';
import { allViews, baselineOf, checkpoints, filterCheckpoints, NO_FILTER, POSES, poseName, standardized, tracks, type Checkpoint, type TimelineFilter } from '../src/domain/bodyStudio';
import { DAY } from '../src/domain/dates';
import { formatWeight } from '../src/domain/plates';
import { dayLabel } from '../src/meals';
import { photoExists, photoUri } from '../src/storage';
import { today, useStore } from '../src/store';
import { alpha, colors, plural, radius, space } from '../src/theme';
import { Photo } from '../src/components/Photo';

const WEEKS = 12;
const dayNum = (d: string) => Date.parse(`${d}T12:00:00Z`) / DAY;

/** Weight, waist and photos on one 12-week axis; a gap is drawn as a gap, the baseline as a line. */
function Tracks({ width, from, baseline }: { width: number; from: string; baseline: string | null }) {
  const s = useStore();
  const unit = s.profile.unit;
  const t = tracks(s.body, s.photoSessions, from);
  const L = 62, R = 8, H = 172;
  const x0 = dayNum(from), x1 = dayNum(today());
  const X = (d: string) => L + ((dayNum(d) - x0) / Math.max(1, x1 - x0)) * (width - L - R);
  const lane = (i: number) => 24 + i * 48;
  const weights = t[0].points.map((p) => p.value as number);
  const lo = Math.min(...weights, Infinity), hi = Math.max(...weights, -Infinity);
  const wy = (v: number) => lane(0) + 12 - (hi > lo ? (v - lo) / (hi - lo) : 0.5) * 24;
  const waists = t[1].points.map((p) => p.value as number);
  const wlo = Math.min(...waists, Infinity), whi = Math.max(...waists, -Infinity);
  const ay = (v: number) => lane(1) + 10 - (whi > wlo ? (v - wlo) / (whi - wlo) : 0.5) * 20;
  const ticks = [0, 4, 8, 12].map((w) => { const d = new Date(Date.parse(`${from}T12:00:00Z`) + w * 7 * DAY); return d.toISOString().slice(0, 10); });
  const label = `Last ${WEEKS} weeks: ${plural(t[0].points.length, 'weigh-in')}${weights.length ? `, from ${formatWeight(weights[0], unit)} to ${formatWeight(weights[weights.length - 1], unit)} ${unit}` : ''}; ${plural(t[1].points.length, 'waist reading')}; ${plural(t[2].points.length, 'photo session')}.`;
  return (
    <View accessible accessibilityLabel={label}>
      <Svg width={width} height={H}>
        {ticks.map((d) => <Line key={d} x1={X(d)} x2={X(d)} y1={6} y2={H - 24} stroke={colors.surface3} strokeWidth={1} />)}
        {[0, 1, 2].map((i) => i > 0 && <Line key={i} x1={0} x2={width} y1={lane(i) - 22} y2={lane(i) - 22} stroke={colors.hairline} />)}
        {t.map((tr, i) => <Words key={tr.key} x={0} y={lane(i) + 4} fill={colors.dim} fontSize={11}>{tr.label}</Words>)}
        {baseline && baseline >= from && <Rect x={X(baseline) - 1.5} y={2} width={3} height={H - 26} fill={colors.cyan} />}
        {weights.length > 1 && <Path d={t[0].points.map((p, i) => `${i ? 'L' : 'M'}${X(p.date)} ${wy(p.value as number)}`).join(' ')} stroke={colors.lime} strokeWidth={2} fill="none" />}
        {t[0].points.map((p) => <Mark key={p.date} x={X(p.date)} y={wy(p.value as number)} r={2.6} fill={colors.surface} stroke={colors.lime} strokeWidth={1.5} />)}
        {t[1].points.map((p) => <Mark key={p.date} x={X(p.date)} y={ay(p.value as number)} r={3.6} fill={colors.cyan} />)}
        {t[1].points.length < 3 && <Words x={L} y={lane(1) + 4} fill={colors.faint} fontSize={11}>{t[1].points.length ? 'not enough for a trend' : 'no waist readings'}</Words>}
        {t[2].points.map((p, i) => p.standardized
          ? [0, 1, 2].map((k) => <Rect key={`${i}-${k}`} x={X(p.date) - 8 + k * 6} y={lane(2) - 10} width={4.5} height={20} fill={colors.lime} />)
          : <Rect key={i} x={X(p.date) - 5} y={lane(2) - 10} width={10} height={20} fill="none" stroke={colors.steel} strokeDasharray="2 2" />)}
        {ticks.map((d, i) => <Words key={d} x={X(d)} y={H - 8} fill={colors.faint} fontSize={11} textAnchor={i === 0 ? 'start' : i === ticks.length - 1 ? 'end' : 'middle'}>{dayLabel(d)}</Words>)}
      </Svg>
    </View>
  );
}

function Action({ icon, title, detail, onPress, tint, side }: { side: Side; icon: IconName; title: string; detail: string; onPress: () => void; tint?: boolean }) {
  return (
    <Press onPress={onPress} side={side} style={[styles.action, tint && { backgroundColor: alpha(colors.cyan, 0.14) }]} label={title}>
      <Icon name={icon} size={22} color={colors.cyan} />
      <View style={{ gap: 2 }}><T v="headline">{title}</T><T v="footnote" color={colors.dim}>{detail}</T></View>
    </Press>
  );
}

function CheckRow({ c, baselineId, onBaseline, showPhotos }: { c: Checkpoint; baselineId: string | null; onBaseline: (id: string) => void; showPhotos: boolean }) {
  const router = useRouter();
  const s = useStore();
  const removePhoto = (sessionId: string, viewId: string, name: string) => Alert.alert('Delete this photo?', `${name}, ${dayLabel(c.entry.date)}. The check's weight and readings stay. This cannot be undone.`, [
    { text: 'Keep', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: () => s.deletePhotoView(sessionId, viewId) },
  ]);
  const views = allViews([c.entry], c.sessions, s.photoAssets).reverse();
  const std = c.sessions.find(standardized);
  return (
    <Card onPress={() => router.push({ pathname: '/body-entry', params: { id: c.entry.id } })} style={{ gap: space.sm }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T v="caption" color={c.sessions.some((x) => x.id === baselineId) ? colors.lime : colors.text}>{dayLabel(c.entry.date)}{c.sessions.some((x) => x.id === baselineId) ? ' · baseline' : ''}</T>
        <Row gap={6}>
          {c.views > 0 && <Icon name="camera.fill" size={13} color={colors.cyan} />}
          {c.readings > 0 && <Icon name="ruler.fill" size={13} color={colors.cyan} />}
          {c.entry.weightKg !== null && <Icon name="scalemass.fill" size={13} color={colors.cyan} />}
        </Row>
      </Row>
      {showPhotos && views.length > 0 && (
        <Row gap={6}>{views.slice(0, 5).map((v) => photoExists(v.asset.path)
          // Long press: delete this one photo (the check, its weight and readings stay).
          ? <Press key={v.view.id} onPress={() => router.push({ pathname: '/photo-viewer', params: { view: v.view.id } })} onLongPress={() => removePhoto(v.session.id, v.view.id, poseName(v.view.pose))} label={`${poseName(v.view.pose)}. Tap to see it full screen; long press to delete it.`}>
              <Photo source={photoUri(v.asset.path)} style={styles.thumb} />
            </Press>
          // A record whose file is gone (deleted outside the app, a restore without photos): said, not hidden.
          : <Box key={v.view.id} style={[styles.thumb, { alignItems: 'center', justifyContent: 'center' }]} accessibilityLabel="Photo file missing"><Icon name="exclamationmark.triangle.fill" size={14} color={colors.amber} /></Box>)}</Row>
      )}
      {c.entry.weightKg !== null && <Row style={{ justifyContent: 'space-between' }}><T v="footnote" color={colors.dim}>Weight</T><T v="label">{formatWeight(c.entry.weightKg, s.profile.unit)} {s.profile.unit}</T></Row>}
      {c.readings > 0 && <Row style={{ justifyContent: 'space-between' }}><T v="footnote" color={colors.dim}>Readings</T><T v="label">{c.readings}</T></Row>}
      <Row gap={6} style={{ flexWrap: 'wrap' }}>
        {std && <Chip label="Comparable" active />}
        {c.legacyOnly && <Chip label="Older photo · unstandardized" />}
        {!std && !c.legacyOnly && c.views > 0 && <Chip label="Unstandardized" />}
        {std && std.id !== baselineId && <Chip label="Make baseline" icon="flag.fill" onPress={() => onBaseline(std.id)} />}
      </Row>
    </Card>
  );
}

/** Body Studio (Progress › Body): one timeline of weigh-ins, photos and measurements, and the way into each. */
export default function BodyStudio() {
  const router = useRouter();
  const s = useStore();
  const { width } = useWindowDimensions();
  const [tab, setTab] = useState<'overview' | 'timeline'>('overview');
  const [filter, setFilter] = useState<TimelineFilter>(NO_FILTER);
  const [from] = useState(() => new Date(Date.now() - WEEKS * 7 * DAY).toISOString().slice(0, 10));
  const base = baselineOf(s.bodyPrefs.baselineSessionId, s.photoSessions, s.body);
  const baseDate = base.session ? s.body.find((b) => b.id === base.session!.entryId)?.date ?? null : null;
  const list = useMemo(() => checkpoints(s.body, s.photoSessions), [s.body, s.photoSessions]);
  const latest = list.find((c) => c.sessions.some((x) => x.source !== 'legacy'));
  const latestViews = latest ? allViews([latest.entry], latest.sessions, s.photoAssets).reverse() : [];
  // The photo's own shape, head to feet; one or two photos are no wider than three.
  const across = Math.max(3, Math.min(5, latestViews.length));
  const thumbW = (width - space.lg * 4 - 6 * (across - 1)) / across;
  const showPhotos = !s.bodyPrefs.hide.photos;
  const shown = filterCheckpoints(list, filter);
  const nextPose = (p: TimelineFilter['pose']) => {
    const order = POSES.filter((x) => x.id !== 'unknown').map((x) => x.id);
    const i = p ? order.indexOf(p) : -1;
    return i + 1 < order.length ? order[i + 1] : null;
  };

  return (
    <PrivacyGate>
      <Screen style={{ gap: space.md }}>
        <Segmented options={[{ value: 'overview', label: 'Overview' }, { value: 'timeline', label: 'Timeline' }]} value={tab} onChange={setTab} />
        {s.bodyPrefs.baselineDeleted && (
          <Card style={{ borderColor: colors.amber, borderWidth: 1, gap: space.sm }}>
            <T v="footnote">Your chosen baseline was deleted. {base.session ? `For now the first standardized session (${dayLabel(baseDate ?? '')}) is the baseline; choose another in the timeline.` : 'There is no baseline until you take a standardized session.'}</T>
            <Row gap={6}><Chip label="OK" onPress={() => s.setBodyPrefs({ baselineDeleted: false })} /><Chip label="Choose in timeline" onPress={() => { s.setBodyPrefs({ baselineDeleted: false }); setTab('timeline'); }} /></Row>
          </Card>
        )}
        {s.unlinked.length > 0 && (
          <Card style={{ borderColor: colors.amber, borderWidth: 1, gap: space.sm }}>
            <T v="footnote">{plural(s.unlinked.length, 'photo')} found without a check (a save that was interrupted, or a restore). Keep them as unlabelled photos in the check for today, or delete them.</T>
            <Row gap={6}>
              <Chip label="Keep" onPress={() => s.adoptUnlinked(today())} />
              <Chip label="Delete" onPress={() => Alert.alert('Delete these photos?', 'They cannot be brought back.', [{ text: 'Keep', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => s.discardUnlinked() }])} />
            </Row>
          </Card>
        )}
        {tab === 'overview' ? (
          <>
            {!s.bodyPrefs.hide.trends && (
              <Card style={{ gap: space.sm }}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <T v="caption" color={colors.dim}>Evidence tracks · {WEEKS} weeks</T>
                  {baseDate && <T v="caption" color={colors.cyan}>Baseline {dayLabel(baseDate)}</T>}
                </Row>
                <Tracks width={width - space.lg * 2 - space.lg * 2} from={from} baseline={baseDate} />
              </Card>
            )}
            <Card style={{ gap: space.sm }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <T v="caption" color={colors.dim}>{latest ? `Latest session · ${dayLabel(latest.entry.date)}` : 'No photo session yet'}</T>
                {latest && showPhotos && latestViews[0] && (
                  <Press onPress={() => router.push({ pathname: '/photo-viewer', params: { view: latestViews[0].view.id } })} hitSlop={10} label="See all photos, one by one">
                    <T v="caption" color={colors.cyan}>{plural(latestViews.length, 'view')} · see all ›</T>
                  </Press>
                )}
              </Row>
              {latest && showPhotos ? (
                <Row gap={6}>{latestViews.slice(0, 5).map((v) => (
                  <Press key={v.view.id} style={{ width: thumbW }} onPress={() => router.push({ pathname: '/photo-viewer', params: { view: v.view.id } })} label={`${poseName(v.view.pose)}. Tap to see it full screen.`}>
                    <Photo source={photoUri(v.asset.path)} style={[styles.thumb, { width: thumbW, height: thumbW / 0.75 }]} />
                    <T v="footnote" color={colors.faint} numberOfLines={1}>{POSES.find((p) => p.id === v.view.pose)!.short}</T>
                  </Press>
                ))}</Row>
              ) : !latest ? (
                <T v="footnote" color={colors.dim}>Five photos in under five minutes: front, side and back relaxed, and both double-biceps poses. The phone guides you hands-free; photos stay on this iPhone.</T>
              ) : <T v="footnote" color={colors.dim}>Photos hidden (Body Studio settings).</T>}
            </Card>
            <Row gap={space.sm} style={{ alignItems: 'stretch' }}>
              <Action icon="camera.fill" side="left" title="Photos" detail="Guided session" tint onPress={() => router.push('/photo-session')} />
              <Action icon="ruler.fill" side="middle" title="Measure" detail="Optional" onPress={() => router.push('/measure')} />
              <Action icon="arrow.left.arrow.right" side="right" title="Compare" detail="Any two dates" onPress={() => router.push('/body-compare')} />
            </Row>
            {!s.bodyPrefs.hide.evidence && (
              <Press onPress={() => router.push('/body-evidence')} style={styles.row} label="Body evidence">
                <Icon name="chart.xyaxis.line" size={16} color={colors.cyan} />
                <T v="label" style={{ flex: 1 }}>Body evidence by region</T>
                <Icon name="chevron.right" size={13} color={colors.faint} />
              </Press>
            )}
            <Press onPress={() => router.push('/body-settings')} style={styles.row} label="Body Studio settings">
              <Icon name="gearshape.fill" size={16} color={colors.dim} />
              <T v="label" style={{ flex: 1 }}>Settings, reminder and privacy</T>
              <Icon name="chevron.right" size={13} color={colors.faint} />
            </Press>
          </>
        ) : (
          <>
            <Segmented options={[{ value: 'all', label: 'All' }, { value: 'photos', label: 'Photos' }, { value: 'measures', label: 'Measures' }]} value={filter.kind} onChange={(kind) => setFilter({ ...filter, kind })} />
            <Row gap={6} style={{ flexWrap: 'wrap' }}>
              <Chip label="Comparable only" active={filter.comparableOnly} onPress={() => setFilter({ ...filter, comparableOnly: !filter.comparableOnly })} />
              <Chip label={filter.pose ? POSES.find((p) => p.id === filter.pose)!.short : 'Any pose'} active={!!filter.pose} onPress={() => setFilter({ ...filter, pose: nextPose(filter.pose) })} />
              <Chip label={filter.from ? `Since ${dayLabel(filter.from)}` : 'Any date'} active={!!filter.from} onPress={() => setFilter({ ...filter, from: filter.from ? null : from })} />
              {(filter.kind !== 'all' || filter.comparableOnly || filter.pose || filter.from) && <Chip label="Reset" icon="arrow.counterclockwise" onPress={() => setFilter(NO_FILTER)} />}
            </Row>
            {shown.length === 0 && <T v="footnote" color={colors.dim} style={{ textAlign: 'center', paddingVertical: space.xl }}>{list.length ? 'Nothing matches these filters.' : 'No body checks yet.'}</T>}
            {shown.map((c) => <CheckRow key={c.entry.id} c={c} baselineId={base.session?.id ?? null} showPhotos={showPhotos} onBaseline={(id) => s.setBodyPrefs({ baselineSessionId: id, baselineDeleted: false })} />)}
          </>
        )}
      </Screen>
    </PrivacyGate>
  );
}

const styles = StyleSheet.create({
  action: { flex: 1, minHeight: 104, backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.md, gap: space.md, justifyContent: 'space-between' },
  thumb: { width: 56, height: 74, borderRadius: radius.sm, backgroundColor: colors.surface2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.lg, minHeight: 48 },
});
