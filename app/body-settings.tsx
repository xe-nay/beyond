import { ScrollView, View } from 'react-native';

import { PrivacyGate } from '../src/components/PrivacyGate';
import { Card, Chip, Row, Segmented, Stepper, T, Toggle } from '../src/components/ui';
import { nextCheck, skipCheck } from '../src/domain/bodyStudio';
import { dayLabel } from '../src/meals';
import { today, useStore } from '../src/store';
import { colors, space } from '../src/theme';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function Line({ title, detail, value, onChange }: { title: string; detail?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <Row style={{ justifyContent: 'space-between', minHeight: 48 }}>
      <View style={{ flex: 1, gap: 2 }}><T v="label">{title}</T>{detail ? <T v="footnote" color={colors.dim}>{detail}</T> : null}</View>
      <Toggle value={value} onChange={onChange} />
    </Row>
  );
}

/** Body Studio settings: the reminder, the lock, and what is shown at all. Turning a part off loses nothing. */
export default function BodySettings() {
  const s = useStore();
  const p = s.bodyPrefs;
  const r = p.reminder;
  const setR = (patch: Partial<typeof r>) => s.setBodyPrefs({ reminder: { ...r, ...patch } });
  const next = nextCheck(r, s.body, today());
  const [h, m] = r.time.split(':').map(Number);

  // Behind the same lock as the photos: turning the lock off needs Face ID or the passcode first.
  return (
    <PrivacyGate>
    <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: 80 }}>
      <T v="title">Body Studio settings</T>
      <Card style={{ gap: space.sm }}>
        <T v="caption" color={colors.dim}>Reminder</T>
        <Line title="Remind me to do a body check" detail="On your iPhone only. No streaks, nothing counted as missed." value={r.on} onChange={(on) => setR({ on, anchor: r.anchor ?? today() })} />
        {r.on && (<>
          <Segmented options={[{ value: 1, label: 'Every week' }, { value: 2, label: 'Every 2 weeks' }]} value={r.weeks} onChange={(weeks) => setR({ weeks })} />
          <Row gap={6} style={{ flexWrap: 'wrap' }}>{DAYS.map((d, i) => <Chip key={d} label={d.slice(0, 3)} active={r.weekday === i} onPress={() => setR({ weekday: i, anchor: today(), snoozedUntil: null })} />)}</Row>
          <Row style={{ justifyContent: 'space-between', minHeight: 44 }}>
            <T v="label">Time</T>
            <Stepper value={h * 60 + m} onChange={(v) => setR({ time: `${String(Math.floor(v / 60)).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}` })} step={30} min={360} max={1320} format={(v) => `${String(Math.floor(v / 60)).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}`} />
          </Row>
          {next && <Row style={{ justifyContent: 'space-between' }}>
            <T v="footnote" color={colors.dim}>Next: {dayLabel(next)} at {r.time}</T>
            <Row gap={6}>
              {next === today() && <Chip label="Tomorrow instead" onPress={() => { const d = new Date(); d.setDate(d.getDate() + 1); setR({ snoozedUntil: today(d) }); }} />}
              <Chip label="Skip this one" onPress={() => setR({ snoozedUntil: skipCheck(r, today()) })} />
            </Row>
          </Row>}
        </>)}
      </Card>
      <Card style={{ gap: space.sm }}>
        <T v="caption" color={colors.dim}>Privacy</T>
        <Line title="Hide my face in new photos" detail="Right after each photo, front, side or back, the head is pixelated in the photo itself. Saving to Photos and sharing start from this too." value={p.hideFace !== false} onChange={(hideFace) => s.setBodyPrefs({ hideFace })} />
        <Line title="Lock photos with Face ID" detail="Asked again each time Beyond comes back to the screen. Photos never leave this iPhone unless you share them." value={p.lock} onChange={(lock) => s.setBodyPrefs({ lock })} />
      </Card>
      <Card style={{ gap: space.sm }}>
        <T v="caption" color={colors.dim}>Show</T>
        <Line title="Photos" detail="Off: Body Studio shows counts only." value={!p.hide.photos} onChange={(v) => s.setBodyPrefs({ hide: { ...p.hide, photos: !v } })} />
        <Line title="Trends" value={!p.hide.trends} onChange={(v) => s.setBodyPrefs({ hide: { ...p.hide, trends: !v } })} />
        <Line title="Body evidence" value={!p.hide.evidence} onChange={(v) => s.setBodyPrefs({ hide: { ...p.hide, evidence: !v } })} />
      </Card>
      <Card style={{ gap: space.sm }}>
        <T v="caption" color={colors.dim}>Measuring</T>
        <Row style={{ justifyContent: 'space-between', minHeight: 44 }}>
          <View style={{ flex: 1 }}><T v="label">Suggest a third reading</T><T v="footnote" color={colors.dim}>When the first two differ by more than this. A product setting, not a scientific threshold.</T></View>
          <Stepper value={p.thirdReadingCm} onChange={(thirdReadingCm) => s.setBodyPrefs({ thirdReadingCm })} step={0.1} min={0.1} max={2} format={(v) => `${v.toFixed(1)} cm`} />
        </Row>
      </Card>
    </ScrollView>
    </PrivacyGate>
  );
}
