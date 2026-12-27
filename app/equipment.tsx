import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { exercise, search } from '../src/catalog';
import { Icon } from '../src/components/Icon';
import { Box, Field as Typed } from '../src/components/Panel';
import { Button, Chip, Press, Row, T, Toggle } from '../src/components/ui';
import { confirmRemove } from '../src/confirm';
import { shortDate } from '../src/components/DayFlash';
import { machineDays, setKg, type MachineDay } from '../src/domain/calc';
import { machinesFor, readList, weightsOf, weightsText } from '../src/domain/equipment';
import { formatWeight } from '../src/domain/plates';
import type { EquipmentProfile } from '../src/domain/types';
import { uid, useStore } from '../src/store';
import { colors, plural, radius, space, type } from '../src/theme';

const KINDS: { id: EquipmentProfile['kind']; label: string }[] = [
  { id: 'stack', label: 'Weight stack' }, { id: 'plates', label: 'Plates' }, { id: 'dumbbells', label: 'Dumbbells' }, { id: 'fixed', label: 'Fixed bars' }, { id: 'other', label: 'Other' },
];

const num = (t: string) => {
  const v = Number(t.trim().replace(',', '.'));
  return Number.isFinite(v) && v >= 0 ? v : null;
};

/**
 * Machines and equipment as they are in your gym: the weights each one can be set to, its settings
 * (seat, pad, pulley), whether it is available, and the exercise done on it. Opened from an exercise, it lists
 * that exercise's machines only and picks the one it uses; the app then suggests only weights the machine has and
 * compares only sets done on it. Days logged before, on no machine or on another one, are put on it with a tick.
 */
export default function Equipment() {
  const router = useRouter();
  const { exercise: exerciseId } = useLocalSearchParams<{ exercise?: string }>();
  const s = useStore();
  const ex = exerciseId ? exercise(exerciseId) : undefined;
  const use = exerciseId ? s.profileUse[exerciseId] : undefined;
  const mine = s.equipmentProfiles.find((p) => p.id === use?.profileId);
  const [editing, setEditing] = useState<EquipmentProfile | null>(null);
  // Where the sets moved on this page were before, so a second tap puts them back there.
  const [was, setWas] = useState<Record<string, string | undefined>>({});
  const days = useMemo(() => (exerciseId ? machineDays(s.sessions, exerciseId) : []), [s.sessions, exerciseId]);

  if (editing) return <Editor value={editing} isNew={!s.equipmentProfiles.some((x) => x.id === editing.id)} onDone={(p, bring) => {
    setEditing(null);
    if (!p) return;
    const isNew = !s.equipmentProfiles.some((x) => x.id === p.id);
    s.saveProfile(p);
    for (const ids of Object.values(bring)) if (ids.length) s.setMachine(ids, p.id);
    // The machine just made is the one its exercise uses from now on; so is one that is given its sets.
    for (const id of new Set([...(isNew ? p.exercises ?? [] : []), ...Object.keys(bring).filter((x) => bring[x].length)])) {
      if (id === exerciseId || bring[id]?.length || !s.profileUse[id]) s.useProfile(id, { profileId: p.id });
    }
    // Made during a workout: straight back to it, ready to use.
    if (isNew && exerciseId) router.back();
  }} onDelete={editing.createdAt && s.equipmentProfiles.some((x) => x.id === editing.id) ? () => { s.deleteProfile(editing.id); setEditing(null); } : undefined} />;

  const blank = (): EquipmentProfile => ({ id: uid(), name: ex ? `${ex.name} machine` : '', ...(ex ? { exercises: [ex.id] } : {}), kind: ex?.equipment === 'dumbbell' ? 'dumbbells' : ex?.equipment === 'barbell' ? 'plates' : 'stack', weights: { from: 5, to: 100, step: 5 }, createdAt: new Date().toISOString() });

  const list = ex ? machinesFor(ex.id, s.equipmentProfiles, use) : [...s.equipmentProfiles].sort((a, b) => a.name.localeCompare(b.name));
  const move = (some: MachineDay[], to?: string) => {
    setWas({ ...was, ...Object.fromEntries(some.map((d) => [d.ids[0], d.profileId])) });
    s.setMachine(some.flatMap((d) => d.ids), to);
  };
  const off = days.filter((d) => d.profileId !== use?.profileId);

  return (
    <ScrollView contentContainerStyle={{ padding: space.xl, gap: space.lg, paddingBottom: 80 }} keyboardShouldPersistTaps="handled">
      <View style={{ gap: 2 }}>
        <T v="title">{ex ? ex.name : 'Machines and equipment'}</T>
        <T v="footnote" color={colors.dim}>{ex ? 'Pick the machine you use. Only sets done on it are compared.' : 'The weights each machine has, its settings, and whether it is free.'}</T>
      </View>

      <View style={{ gap: space.sm }}>
        {list.length === 0 && <T v="footnote" color={colors.faint}>{ex ? 'No machine for this exercise yet.' : 'No machines yet.'}</T>}
        {list.map((p) => {
          const on = use?.profileId === p.id;
          const used = (p.exercises ?? []).map((id) => exercise(id)?.name).filter(Boolean);
          return (
            <Row key={p.id} gap={space.sm} style={[styles.item, on && styles.itemOn]}>
              <Press haptic={!!ex} onPress={() => (ex ? s.useProfile(exerciseId!, on ? null : { profileId: p.id }) : setEditing(p))} style={{ flex: 1 }} label={ex ? (on ? `Stop using ${p.name}` : `Use ${p.name}`) : p.name}>
                <View style={{ gap: 2 }}>
                  <Row gap={space.sm}>
                    {ex && <Icon name={on ? 'checkmark.circle.fill' : 'circle'} size={18} color={on ? colors.cyan : colors.faint} />}
                    <T v="headline" numberOfLines={1} style={{ flexShrink: 1 }}>{p.name}</T>
                    {p.unavailable && <T v="caption" color={colors.amber}>Unavailable</T>}
                  </Row>
                  <T v="footnote" color={colors.dim}>{[p.gym, weightsText(p), ...Object.entries(p.settings ?? {}).map(([k, v]) => `${k} ${v}`)].filter(Boolean).join(' · ')}</T>
                  {!ex && <T v="footnote" color={used.length ? colors.faint : colors.amber} numberOfLines={2}>{used.length ? used.join(', ') : 'No exercise yet: it shows nowhere until it has one'}</T>}
                </View>
              </Press>
              <Press onPress={() => setEditing(p)} hitSlop={10} label={`Edit ${p.name}`} style={styles.edit}><Icon name="pencil" size={16} color={colors.dim} /></Press>
            </Row>
          );
        })}
        <Button kind="secondary" icon="plus" title="New machine" onPress={() => setEditing(blank())} />
      </View>

      {ex && days.length > 0 && (
        <View style={{ gap: space.sm }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <View style={{ flex: 1 }}>
              <T v="headline">{mine ? 'Done on this machine?' : 'Done so far'}</T>
              <T v="footnote" color={colors.dim}>{mine ? `Tick the days done on ${mine.name}.` : 'Pick a machine, then tick the days done on it.'}</T>
            </View>
            {mine && off.length > 1 && <Button small kind="secondary" title={`All ${off.length}`} onPress={() => move(off, mine.id)} />}
          </Row>
          <Days days={days} on={(d) => !!mine && d.profileId === mine.id} onPress={mine ? (d) => (d.profileId === mine.id ? move([d], was[d.ids[0]] === mine.id ? undefined : was[d.ids[0]]) : move([d], mine.id)) : undefined} />
        </View>
      )}
      {ex && use && <Button kind="ghost" title="No machine for this exercise" onPress={() => { s.useProfile(exerciseId!, null); router.back(); }} />}
    </ScrollView>
  );
}

/** An exercise's days: what was done, on which machine. Ticked, they are on the one in question. */
function Days({ days, on, onPress }: { days: MachineDay[]; on: (d: MachineDay) => boolean; onPress?: (d: MachineDay) => void }) {
  const profiles = useStore((s) => s.equipmentProfiles), unit = useStore((s) => s.profile.unit);
  const [all, setAll] = useState(false);
  return (
    <View style={{ gap: space.xs }}>
      {(all ? days : days.slice(0, 8)).map((d) => {
        const yes = on(d), kg = setKg(d.best);
        const where = !d.profileId ? 'No machine' : profiles.find((x) => x.id === d.profileId)?.name ?? 'A deleted machine';
        const best = kg > 0 ? `${formatWeight(kg, unit)} ${unit} × ${d.best.reps}` : `${d.best.reps} reps`;
        return (
          <Press key={d.key} disabled={!onPress} onPress={() => onPress?.(d)} label={`${shortDate(d.date)}, ${best}, ${plural(d.count || d.ids.length, 'set')}, ${where}. ${yes ? 'On this machine: tap to take it off' : 'Tap to put it on this machine'}`} style={[styles.day, yes && styles.itemOn]}>
            {onPress && <Icon name={yes ? 'checkmark.circle.fill' : 'circle'} size={18} color={yes ? colors.cyan : colors.faint} />}
            <T v="label" color={colors.dim} style={{ width: 84 }}>{shortDate(d.date)}</T>
            <View style={{ flex: 1 }}>
              <T v="headline" numberOfLines={1} style={type.num}>{best}</T>
              <T v="footnote" color={colors.faint} numberOfLines={1}>{plural(d.count || d.ids.length, 'set')} · {where}</T>
            </View>
          </Press>
        );
      })}
      {!all && days.length > 8 && <Button small kind="ghost" title={`${days.length - 8} more`} onPress={() => setAll(true)} />}
    </View>
  );
}

function Editor({ value, isNew, onDone, onDelete }: { value: EquipmentProfile; isNew: boolean; onDone: (p: EquipmentProfile | null, bring: Record<string, string[]>) => void; onDelete?: () => void }) {
  const [p, setP] = useState(value);
  const sessions = useStore((s) => s.sessions), uses = useStore((s) => s.profileUse);
  // The days its exercises already have, elsewhere. The ones on no machine are ticked for a machine its exercise starts
  // using: they were most likely done on it. Not where another machine is in use: a tick would move the exercise unasked.
  const earlier = useMemo(() => (p.exercises ?? []).map((id) => ({ id, days: machineDays(sessions, id).filter((d) => d.profileId !== value.id) })).filter((x) => x.days.length), [p.exercises, sessions, value.id]);
  const [marks, setMarks] = useState<Record<string, boolean>>({});
  const marked = (id: string, d: MachineDay) => marks[d.key] ?? (!d.profileId && !uses[id] && (isNew || !value.exercises?.includes(id)));
  const range = 'from' in p.weights ? p.weights : null;
  const [mode, setMode] = useState<'range' | 'list'>(range ? 'range' : 'list');
  const [from, setFrom] = useState(String(range?.from ?? 5));
  const [to, setTo] = useState(String(range?.to ?? 100));
  const [step, setStep] = useState(String(range?.step ?? 5));
  const [adds, setAdds] = useState((range?.addOns ?? []).join(' '));
  const [list, setList] = useState('list' in p.weights ? p.weights.list.join(' ') : '');
  const [find, setFind] = useState('');
  const found = !p.exercises?.length && find.trim().length >= 2 ? search(find).slice(0, 5) : [];
  const [settings, setSettings] = useState(Object.entries(p.settings ?? {}).map(([k, v]) => `${k} ${v}`).join('\n'));

  const weights: EquipmentProfile['weights'] | null = mode === 'range'
    ? (() => { const a = num(from); const b = num(to); const c = num(step); return a !== null && b !== null && c && b >= a ? { from: a, to: b, step: c, ...(readList(adds).length ? { addOns: readList(adds) } : {}) } : null; })()
    : readList(list).length ? { list: readList(list) } : null;
  const all = weights ? weightsOf({ weights }) : [];
  const ok = !!p.name.trim() && !!weights && all.length > 0;
  const save = () => {
    if (!ok) return;
    // "Seat 4" per line: the setting's name, then its value.
    const map = Object.fromEntries(settings.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => { const m = l.match(/^(.*?)[\s:=]+(\S+)$/); return m ? [m[1].trim(), m[2]] : [l, '']; }).filter(([k]) => k));
    const bring = Object.fromEntries(earlier.map(({ id, days }) => [id, days.filter((d) => marked(id, d)).flatMap((d) => d.ids)]));
    onDone({ ...p, exercises: p.exercises?.length ? p.exercises : undefined, name: p.name.trim(), gym: p.gym?.trim() || undefined, weights: weights!, settings: Object.keys(map).length ? map : undefined, notes: p.notes?.trim() || undefined }, bring);
  };

  return (
    <ScrollView contentContainerStyle={{ padding: space.xl, gap: space.lg, paddingBottom: 80 }} keyboardShouldPersistTaps="handled">
      <Row style={{ justifyContent: 'space-between' }}>
        <Press onPress={() => onDone(null, {})} hitSlop={10} label="Cancel"><T v="label" color={colors.dim}>Cancel</T></Press>
        <T v="headline">Machine</T>
        <Press onPress={save} disabled={!ok} hitSlop={10} label="Save"><T v="label" color={ok ? colors.cyan : colors.faint} style={{ fontWeight: '700' }}>Save</T></Press>
      </Row>
      <Field label="Name" value={p.name} onChange={(name) => setP({ ...p, name })} placeholder="Cable stack, left" />
      <Field label="Gym" value={p.gym ?? ''} onChange={(gym) => setP({ ...p, gym })} placeholder="Optional" />
      <View style={{ gap: space.sm }}>
        <T v="caption" color={colors.faint}>Kind</T>
        <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>{KINDS.map((k) => <Chip key={k.id} label={k.label} active={p.kind === k.id} onPress={() => setP({ ...p, kind: k.id })} />)}</Row>
      </View>
      <View style={{ gap: space.sm }}>
        <T v="caption" color={colors.faint}>Weights (kg)</T>
        <Row gap={space.sm}>
          <Chip label="Even steps" active={mode === 'range'} onPress={() => setMode('range')} />
          <Chip label="One by one" active={mode === 'list'} onPress={() => setMode('list')} />
        </Row>
        {mode === 'range' ? (
          <>
            <Row gap={space.sm}>
              <Field small label="From" value={from} onChange={setFrom} decimal />
              <Field small label="To" value={to} onChange={setTo} decimal />
              <Field small label="Step" value={step} onChange={setStep} decimal />
            </Row>
            <Field label="Add-ons" value={adds} onChange={setAdds} placeholder="1.25 2.5 (magnets, a small plate on the pin)" decimal />
          </>
        ) : (
          <Field label="Every weight" value={list} onChange={setList} placeholder="2 4 6 8 10 12.5 15 17.5 20" decimal multiline />
        )}
        <T v="footnote" color={all.length ? colors.dim : colors.amber}>{all.length ? `${all.length} weights: ${all.slice(0, 8).join(', ')}${all.length > 8 ? ` … ${all[all.length - 1]}` : ''}` : 'No weights yet'}</T>
      </View>
      <View style={{ gap: space.sm }}>
        <T v="caption" color={colors.faint}>Exercise done on it</T>
        {(p.exercises ?? []).length > 0 && (
          <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
            {p.exercises!.map((id) => (
              <Press key={id} onPress={() => setP({ ...p, exercises: p.exercises!.filter((x) => x !== id) })} label={`Remove ${exercise(id)?.name ?? id}`} style={styles.tag}>
                <Row gap={6}><T v="footnote">{exercise(id)?.name ?? id}</T><Icon name="xmark" size={10} color={colors.dim} /></Row>
              </Press>
            ))}
          </Row>
        )}
        {!p.exercises?.length && <Typed value={find} onChangeText={setFind} placeholder="Find the exercise" placeholderTextColor={colors.faint} accessibilityLabel="Find the exercise" style={styles.input} />}
        {found.map((e) => (
          <Press key={e.id} onPress={() => { setP({ ...p, exercises: [e.id] }); setFind(''); }} label={`Add ${e.name}`}>
            <Row gap={6} style={{ paddingVertical: space.sm }}><Icon name="plus" size={12} color={colors.cyan} /><T v="footnote" style={{ flex: 1 }}>{e.name}</T></Row>
          </Press>
        ))}
      </View>
      {earlier.map(({ id, days }) => (
        <View key={id} style={{ gap: space.sm }}>
          <T v="caption" color={colors.faint}>{earlier.length > 1 ? `Days of ${exercise(id)?.name ?? id} done on it` : 'Days done on it'}</T>
          <Days days={days} on={(d) => marked(id, d)} onPress={(d) => setMarks({ ...marks, [d.key]: !marked(id, d) })} />
        </View>
      ))}
      <Field label="Settings, one per line" value={settings} onChange={setSettings} placeholder={'Seat 4\nPad 2\nPulley 12'} multiline />
      <Field label="Notes" value={p.notes ?? ''} onChange={(notes) => setP({ ...p, notes })} placeholder="Optional" multiline />
      <Box style={styles.panel}>
        <Row style={{ paddingVertical: space.sm }}>
          <View style={{ flex: 1, gap: 2 }}>
            <T v="headline">Unavailable</T>
            <T v="footnote" color={colors.dim}>Out of order or taken: the workout says so and offers the plan’s alternatives.</T>
          </View>
          <Toggle value={!!p.unavailable} onChange={(v) => setP({ ...p, unavailable: v || undefined })} />
        </Row>
      </Box>
      {onDelete && <Button kind="secondary" title="Delete machine" onPress={() => confirmRemove('Delete this machine?', 'Its sets stay in your history, on no machine.', 'Delete', onDelete)} />}
    </ScrollView>
  );
}

function Field({ label, value, onChange, placeholder, decimal, multiline, small }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; decimal?: boolean; multiline?: boolean; small?: boolean }) {
  return (
    <View style={[{ gap: 6 }, small && { flex: 1 }]}>
      <T v="caption" color={colors.faint}>{label}</T>
      <Typed value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={colors.faint}
        keyboardType={decimal && !multiline ? 'decimal-pad' : 'default'} multiline={multiline} accessibilityLabel={label}
        style={[styles.input, multiline && { minHeight: 70, textAlignVertical: 'top' }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { backgroundColor: colors.surface2, borderRadius: radius.lg, paddingHorizontal: space.lg, paddingVertical: space.xs },
  item: { padding: space.md, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.hairline, minHeight: 56 },
  itemOn: { borderColor: colors.cyan },
  tag: { paddingHorizontal: 10, height: 30, justifyContent: 'center', borderRadius: radius.md, backgroundColor: colors.surface2 },
  day: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.md, minHeight: 56, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: 'transparent' },
  edit: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  input: { minHeight: 44, paddingHorizontal: space.md, paddingVertical: 10, borderRadius: radius.md, backgroundColor: colors.surface, color: colors.text, fontSize: 16 },
});
