import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { exercise, search } from '../src/catalog';
import { Icon } from '../src/components/Icon';
import { Button, Chip, Press, Row, T, Toggle } from '../src/components/ui';
import { confirmRemove } from '../src/confirm';
import { machinesFor, readList, weightsOf, weightsText } from '../src/domain/equipment';
import type { EquipmentProfile } from '../src/domain/types';
import { uid, useStore } from '../src/store';
import { colors, radius, space } from '../src/theme';

const KINDS: { id: EquipmentProfile['kind']; label: string }[] = [
  { id: 'stack', label: 'Weight stack' }, { id: 'plates', label: 'Plates' }, { id: 'dumbbells', label: 'Dumbbells' }, { id: 'fixed', label: 'Fixed bars' }, { id: 'other', label: 'Other' },
];

const num = (t: string) => {
  const v = Number(t.trim().replace(',', '.'));
  return Number.isFinite(v) && v >= 0 ? v : null;
};

/**
 * Machines and equipment as they are in your gym: the weights each one can be set to, its settings
 * (seat, pad, pulley), whether it is available, and the exercises done on it. Opened from an exercise, it
 * lists that exercise's machines (the others behind "Other machines") and picks the profile
 * that exercise uses; the app then suggests only weights the machine has and compares only sets done
 * on it.
 */
export default function Equipment() {
  const router = useRouter();
  const { exercise: exerciseId } = useLocalSearchParams<{ exercise?: string }>();
  const s = useStore();
  const ex = exerciseId ? exercise(exerciseId) : undefined;
  const use = exerciseId ? s.profileUse[exerciseId] : undefined;
  const [editing, setEditing] = useState<EquipmentProfile | null>(null);
  const [earlier, setEarlier] = useState(use?.includesEarlier ?? true);
  const [more, setMore] = useState(false);

  if (editing) return <Editor value={editing} onDone={(p) => {
    if (p) {
      s.saveProfile(p);
      // Made from an exercise: that exercise uses it.
      if (exerciseId && !use) s.useProfile(exerciseId, { profileId: p.id, includesEarlier: earlier });
    }
    setEditing(null);
  }} onDelete={editing.createdAt && s.equipmentProfiles.some((x) => x.id === editing.id) ? () => { s.deleteProfile(editing.id); setEditing(null); } : undefined} />;

  const blank = (): EquipmentProfile => ({ id: uid(), name: ex ? `${ex.name} machine` : '', ...(ex ? { exercises: [ex.id] } : {}), kind: ex?.equipment === 'dumbbell' ? 'dumbbells' : ex?.equipment === 'barbell' ? 'plates' : 'stack', weights: { from: 5, to: 100, step: 5 }, createdAt: new Date().toISOString() });

  // From an exercise: its machines first, the others apart (domain/equipment.machinesFor). Otherwise all, by name.
  const list = ex ? machinesFor(ex.id, s.equipmentProfiles, use) : { mine: [...s.equipmentProfiles].sort((a, b) => a.name.localeCompare(b.name)), others: [] };
  const item = (p: EquipmentProfile) => {
    const on = use?.profileId === p.id;
    const used = (p.exercises ?? []).map((id) => exercise(id)?.name).filter(Boolean);
    return (
      <Row key={p.id} gap={space.sm} style={[styles.item, on && styles.itemOn]}>
        <Press haptic={!!ex} onPress={() => ex && s.useProfile(exerciseId!, on ? null : { profileId: p.id, includesEarlier: earlier })} style={{ flex: 1 }} label={ex ? (on ? `Stop using ${p.name}` : `Use ${p.name}`) : p.name}>
          <View style={{ gap: 2 }}>
            <Row gap={6}>
              {ex && <Icon name={on ? 'checkmark.circle.fill' : 'circle'} size={16} color={on ? colors.cyan : colors.faint} />}
              <T v="headline" numberOfLines={1} style={{ flexShrink: 1 }}>{p.name}</T>
              {p.unavailable && <T v="caption" color={colors.amber}>Unavailable</T>}
            </Row>
            <T v="footnote" color={colors.dim}>{[p.gym, weightsText(p), ...Object.entries(p.settings ?? {}).map(([k, v]) => `${k} ${v}`)].filter(Boolean).join(' · ')}</T>
            {!ex && used.length > 0 && <T v="footnote" color={colors.faint} numberOfLines={2}>For {used.join(', ')}</T>}
          </View>
        </Press>
        <Press onPress={() => setEditing(p)} hitSlop={10} label={`Edit ${p.name}`} style={styles.edit}><Icon name="pencil" size={14} color={colors.dim} /></Press>
      </Row>
    );
  };

  return (
    <ScrollView contentContainerStyle={{ padding: space.xl, gap: space.lg, paddingBottom: 80 }} keyboardShouldPersistTaps="handled">
      <View style={{ gap: 2 }}>
        <T v="title">{ex ? 'Machine for this exercise' : 'Machines and equipment'}</T>
        <T v="footnote" color={colors.dim}>
          {ex ? `${ex.name}: pick the machine you use. Weights then step as it allows, and only sets on it are compared.` : 'The weights each machine can be set to, its settings and whether it is free. Pick one from an exercise in a workout.'}
        </T>
      </View>

      {ex && (
        <View style={styles.panel}>
          <Row style={{ paddingVertical: space.sm }}>
            <View style={{ flex: 1, gap: 2 }}>
              <T v="headline">My earlier sets were on it</T>
              <T v="footnote" color={colors.dim}>Sets of {ex.name} logged before a machine was set count with it. Off: they stay apart, and this machine starts its own history.</T>
            </View>
            <Toggle value={earlier} onChange={(v) => { setEarlier(v); if (use) s.useProfile(exerciseId!, { ...use, includesEarlier: v }); }} />
          </Row>
        </View>
      )}

      <View style={{ gap: space.sm }}>
        {s.equipmentProfiles.length === 0 && <T v="footnote" color={colors.faint}>No machines yet.</T>}
        {ex && list.others.length > 0 && <T v="caption" color={colors.faint}>For {ex.name}</T>}
        {list.mine.map(item)}
        {list.others.length > 0 && (
          <Press onPress={() => setMore(!more)} hitSlop={8} label={more ? 'Hide the other machines' : 'Show the other machines'}>
            <Row gap={6} style={{ paddingVertical: space.sm }}>
              <Icon name={more ? 'chevron.down' : 'chevron.right'} size={12} color={colors.cyan} />
              <T v="label" color={colors.cyan}>Other machines ({list.others.length})</T>
            </Row>
          </Press>
        )}
        {more && list.others.map(item)}
      </View>
      <Button kind="secondary" icon="plus" title="New machine" onPress={() => setEditing(blank())} />
      {ex && use && <Button kind="secondary" title="No machine for this exercise" onPress={() => { s.useProfile(exerciseId!, null); router.back(); }} />}
    </ScrollView>
  );
}

function Editor({ value, onDone, onDelete }: { value: EquipmentProfile; onDone: (p: EquipmentProfile | null) => void; onDelete?: () => void }) {
  const [p, setP] = useState(value);
  const range = 'from' in p.weights ? p.weights : null;
  const [mode, setMode] = useState<'range' | 'list'>(range ? 'range' : 'list');
  const [from, setFrom] = useState(String(range?.from ?? 5));
  const [to, setTo] = useState(String(range?.to ?? 100));
  const [step, setStep] = useState(String(range?.step ?? 5));
  const [adds, setAdds] = useState((range?.addOns ?? []).join(' '));
  const [list, setList] = useState('list' in p.weights ? p.weights.list.join(' ') : '');
  const [find, setFind] = useState('');
  const found = find.trim().length >= 2 ? search(find).filter((e) => !p.exercises?.includes(e.id)).slice(0, 5) : [];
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
    onDone({ ...p, exercises: p.exercises?.length ? p.exercises : undefined, name: p.name.trim(), gym: p.gym?.trim() || undefined, weights: weights!, settings: Object.keys(map).length ? map : undefined, notes: p.notes?.trim() || undefined });
  };

  return (
    <ScrollView contentContainerStyle={{ padding: space.xl, gap: space.lg, paddingBottom: 80 }} keyboardShouldPersistTaps="handled">
      <Row style={{ justifyContent: 'space-between' }}>
        <Press onPress={() => onDone(null)} hitSlop={10} label="Cancel"><T v="label" color={colors.dim}>Cancel</T></Press>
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
        <T v="caption" color={colors.faint}>Exercises done on it</T>
        {(p.exercises ?? []).length > 0 && (
          <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
            {p.exercises!.map((id) => (
              <Press key={id} onPress={() => setP({ ...p, exercises: p.exercises!.filter((x) => x !== id) })} label={`Remove ${exercise(id)?.name ?? id}`} style={styles.tag}>
                <Row gap={6}><T v="footnote">{exercise(id)?.name ?? id}</T><Icon name="xmark" size={10} color={colors.dim} /></Row>
              </Press>
            ))}
          </Row>
        )}
        <TextInput value={find} onChangeText={setFind} placeholder="Add an exercise" placeholderTextColor={colors.faint} accessibilityLabel="Add an exercise" style={styles.input} />
        {found.map((e) => (
          <Press key={e.id} onPress={() => { setP({ ...p, exercises: [...(p.exercises ?? []), e.id] }); setFind(''); }} label={`Add ${e.name}`}>
            <Row gap={6} style={{ paddingVertical: 6 }}><Icon name="plus" size={12} color={colors.cyan} /><T v="footnote" style={{ flex: 1 }}>{e.name}</T></Row>
          </Press>
        ))}
        <T v="footnote" color={colors.faint}>In a workout, these exercises offer this machine first; the others stay under “Other machines”.</T>
      </View>
      <Field label="Settings, one per line" value={settings} onChange={setSettings} placeholder={'Seat 4\nPad 2\nPulley 12'} multiline />
      <Field label="Notes" value={p.notes ?? ''} onChange={(notes) => setP({ ...p, notes })} placeholder="Optional" multiline />
      <View style={styles.panel}>
        <Row style={{ paddingVertical: space.sm }}>
          <View style={{ flex: 1, gap: 2 }}>
            <T v="headline">Unavailable</T>
            <T v="footnote" color={colors.dim}>Out of order or taken: the workout says so and offers the plan’s alternatives.</T>
          </View>
          <Toggle value={!!p.unavailable} onChange={(v) => setP({ ...p, unavailable: v || undefined })} />
        </Row>
      </View>
      {onDelete && <Button kind="secondary" title="Delete machine" onPress={() => confirmRemove('Delete this machine?', 'Sets done on it keep it in their history; exercises stop using it.', 'Delete', onDelete)} />}
    </ScrollView>
  );
}

function Field({ label, value, onChange, placeholder, decimal, multiline, small }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; decimal?: boolean; multiline?: boolean; small?: boolean }) {
  return (
    <View style={[{ gap: 6 }, small && { flex: 1 }]}>
      <T v="caption" color={colors.faint}>{label}</T>
      <TextInput value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={colors.faint}
        keyboardType={decimal && !multiline ? 'decimal-pad' : 'default'} multiline={multiline} accessibilityLabel={label}
        style={[styles.input, multiline && { minHeight: 70, textAlignVertical: 'top' }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { backgroundColor: colors.surface2, borderRadius: radius.lg, paddingHorizontal: space.lg, paddingVertical: space.xs },
  item: { padding: space.md, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.hairline, minHeight: 56 },
  itemOn: { borderColor: colors.cyan },
  tag: { paddingHorizontal: 10, height: 30, justifyContent: 'center', borderRadius: 15, backgroundColor: colors.surface2 },
  edit: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  input: { minHeight: 44, paddingHorizontal: space.md, paddingVertical: 10, borderRadius: radius.md, backgroundColor: colors.surface, color: colors.text, fontSize: 16 },
});
