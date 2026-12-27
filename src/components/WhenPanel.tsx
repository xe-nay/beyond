// When a food or a meal was eaten, or is planned: the day and the time, folded until tapped. A time later
// than now is a planned meal (counted once its time comes, with a reminder). Used by the food sheet and the
// meal sheet, so both choose the time the same way.
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { addDays } from '../domain/dates';
import { dayLabel } from '../meals';
import { isPlanned, today } from '../store';
import { colors, radius, space } from '../theme';
import { Icon } from './Icon';
import { Box } from './Panel';
import { Chip, Press, Row, Stepper, T } from './ui';

const pad = (v: number) => String(v).padStart(2, '0');

export function WhenPanel({ date, time, onChange, startOpen = false }: { date: string; time: string; onChange: (date: string, time: string) => void; startOpen?: boolean }) {
  const [open, setOpen] = useState(startOpen);
  const [h, m] = time.split(':').map(Number);
  const planned = isPlanned({ date, time });
  const at = (hh: number, mm: number) => onChange(date, `${pad(hh)}:${pad(mm)}`);
  return (
    <Box style={styles.panel}>
      <Press onPress={() => setOpen(!open)} haptic={false} label={`When: ${dayLabel(date)} at ${time}`}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Row gap={space.sm}>
            <Icon name="clock" size={16} color={planned ? colors.amber : colors.cyan} />
            <T v="headline">{dayLabel(date)} · {time}</T>
          </Row>
          <T v="footnote" color={planned ? colors.amber : colors.faint}>{planned ? 'Planned meal' : 'Eaten'}</T>
        </Row>
      </Press>
      {open && (
        <View style={{ gap: space.md }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Press onPress={() => onChange(addDays(date, -1), time)} style={styles.step} label="Day before"><Icon name="chevron.left" size={16} /></Press>
            <T v="headline">{new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' })}</T>
            <Press onPress={() => onChange(addDays(date, 1), time)} style={styles.step} label="Day after"><Icon name="chevron.right" size={16} /></Press>
          </Row>
          <Row>
            <Stepper label="Hour" value={h} onChange={(v) => at(v, m)} min={0} max={23} format={pad} />
            <Stepper label="Minute" value={m} onChange={(v) => at(h, v)} step={5} min={0} max={55} format={pad} />
          </Row>
          <Row><Chip label="Now" onPress={() => { const d = new Date(); onChange(today(d), `${pad(d.getHours())}:${pad(d.getMinutes())}`); }} /></Row>
          {planned && <T v="footnote" color={colors.dim}>Counted once its time comes; you get a reminder then.</T>}
        </View>
      )}
    </Box>
  );
}

const styles = StyleSheet.create({
  panel: { backgroundColor: colors.surface2, borderRadius: radius.lg, padding: space.lg, gap: space.md },
  step: { width: 48, height: 48, borderRadius: radius.md, backgroundColor: colors.surface3, alignItems: 'center', justifyContent: 'center' },
});
