import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { exercise, search } from '../src/catalog';
import { Icon } from '../src/components/Icon';
import { Box, Field as Typed } from '../src/components/Panel';
import { Button, Chip, Press, Row, T, Toggle } from '../src/components/ui';
import { confirmRemove } from '../src/confirm';
import { shortDate } from '../src/components/DayFlash';
import { setKg, setsByMachine, type MachineSets } from '../src/domain/calc';
import { machinesFor, readList, weightsOf, weightsText } from '../src/domain/equipment';
import { formatWeight } from '../src/domain/plates';
import type { EquipmentProfile } from '../src/domain/types';
import { uid, useStore } from '../src/store';
import { colors, plural, radius, space } from '../src/theme';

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
 * on it. Sets logged before, on no machine or on another one, are given to it with a tick, as it is made or later.
 */
export default function Equipment() {
  const router = useRouter();
  const { exercise: exerciseId } = useLocalSearchParams<{ exercise?: string }>();
  const s = useStore();
  const ex = exerciseId ? exercise(exerciseId) : undefined;
  const use = exerciseId ? s.profileUse[exerciseId] : undefined;
  const [editing, setEditing] = useState<EquipmentProfile | null>(null);
  // Sets given to this machine on this page: still listed, ticked, so a tap gives them back.
  const [given, setGiven] = useState<(MachineSets & { to?: string })[]>([]);
  const [more, setMore] = useState(false);

  const history = useMemo(() => (exerciseId ? setsByMachine(s.sessions, exerciseId) : []), [s.sessions, exerciseId]);

  // Sets logged on no machine follow the machine in use, unless they were left out of it.
  const follow = !use || use.includesEarlier;

  if (editing) return <Editor value={editing} isNew={!s.equipmentProfiles.some((x) => x.id === editing.id)} onDone={(p, bring) => {
    setEditing(null);
    if (!p) return;
    const isNew = !s.equipmentProfiles.some((x) => x.id === p.id);
    s.saveProfile(p);
    for (const id of new Set([...(exerciseId ? [exerciseId] : []), ...(p.exercises ?? [])])) {
      const take = bring[id] ?? [];
      const now = s.profileUse[id];
      // A machine made from an exercise is the one it uses from now on; so is one that is given its sets.
      if (!take.length && !(isNew && id === exerciseId)) continue;
      s.setMachine(take.filter((g) => g.profileId).flatMap((g) => g.ids), p.id);
      s.useProfile(id, { profileId: p.id, includesEarlier: take.some((g) => !g.profileId) || (now?.profileId === p.id && now.includesEarlier) });
    }
    // Made during a workout: straight back to it, ready to use.
    if (isNew && exerciseId) router.back();
  }} onDelete={editing.createdAt && s.equipmentProfiles.some((x) => x.id === editing.id) ? () => { s.deleteProfile(editing.id); setEditing(null); } : undefined} />;

  const blank = (): EquipmentProfile => ({ id: uid(), name: ex ? `${ex.name} machine` : '', ...(ex ? { exercises: [ex.id] } : {}), kind: ex?.equipment === 'dumbbell' ? 'dumbbells' : ex?.equipment === 'barbell' ? 'plates' : 'stack', weights: { from: 5, to: 100, step: 5 }, createdAt: new Date().toISOString() });

  // From an exercise: its machines first, the others apart (domain/equipment.machinesFor). Otherwise all, by name.
  const list = ex ? machinesFor(ex.id, s.equipmentProfiles, use) : { mine: [...s.equipmentProfiles].sort((a, b) => a.name.localeCompare(b.name)), others: [] };
  const item = (p: EquipmentProfile) => {
    const on = use?.profileId === p.id;
    const used = (p.exercises ?? []).map((id) => exercise(id)?.name).filter(Boolean);
    return (
      <Row key={p.id} gap={space.sm} style={[styles.item, on && styles.itemOn]}>
        <Press haptic={!!ex} onPress={() => ex && s.useProfile(exerciseId!, on ? null : { profileId: p.id, includesEarlier: follow })} style={{ flex: 1 }} label={ex ? (on ? `Stop using ${p.name}` : `Use ${p.name}`) : p.name}>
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

  // The exercise's sets that are not on the machine in use, and the ones just given to it.
  const here = new Set(history.find((g) => g.profileId === use?.profileId)?.ids);
  const back = given.filter((g) => g.to === use?.profileId && g.ids.every((id) => here.has(id)));
  const rows = [...(history.filter((g) => g.profileId !== use?.profileId)), ...back.filter((g) => !history.some((h) => h.profileId === g.profileId))];
  const ticked = (g: MachineSets) => (g.profileId ? back.some((x) => x.profileId === g.profileId) && !history.some((h) => h.profileId === g.profileId) : !!use?.includesEarlier);
  const tick = (g: MachineSets) => {
    if (!g.profileId) { s.useProfile(exerciseId!, { ...use!, includesEarlier: !use!.includesEarlier }); return; }
    const undo = ticked(g);
    s.setMachine(g.ids, undo ? g.profileId : use?.profileId);
    setGiven((x) => [...x.filter((y) => y.profileId !== g.profileId), ...(undo ? [] : [{ ...g, to: use?.profileId }])]);
  };

  return (
    <ScrollView contentContainerStyle={{ padding: space.xl, gap: space.lg, paddingBottom: 80 }} keyboardShouldPersistTaps="handled">
      <View style={{ gap: 2 }}>
        <T v="title">{ex ? 'Machine for this exercise' : 'Machines and equipment'}</T>
        <T v="footnote" color={colors.dim}>
          {ex ? `${ex.name}: pick the machine you use. Weights then step as it allows, and only sets on it are compared.` : 'The weights each machine can be set to, its settings and whether it is free. Pick one from an exercise in a workout.'}
        </T>
      </View>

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
      {ex && rows.length > 0 && (
        <View style={{ gap: space.sm }}>
          <T v="caption" color={colors.faint}>{use ? 'Its earlier sets' : 'Sets on other machines'}</T>
          {rows.map((g) => <Earlier key={`${g.profileId}`} g={g} on={ticked(g)} onPress={() => tick(g)} />)}
          <T v="footnote" color={colors.faint}>Ticked: they count as done {use ? 'on this machine' : 'with no machine'}.</T>
        </View>
      )}
      <Button kind="secondary" icon="plus" title="New machine" onPress={() => setEditing(blank())} />
      {ex && use && <Button kind="secondary" title="No machine for this exercise" onPress={() => { s.useProfile(exerciseId!, null); router.back(); }} />}
    </ScrollView>
  );
}

/** Sets done on one machine, or on none: ticked, they are on this one. */
function Earlier({ g, on, onPress }: { g: MachineSets; on: boolean; onPress: () => void }) {
  const profiles = useStore((s) => s.equipmentProfiles), unit = useStore((s) => s.profile.unit);
  const from = !g.profileId ? 'No machine set' : profiles.find((x) => x.id === g.profileId)?.name ?? 'A deleted machine';
  const best = setKg(g.best) > 0 ? `best ${formatWeight(setKg(g.best), unit)} ${unit}${g.best.reps ? ` × ${g.best.reps}` : ''}` : null;
  const text = [plural(g.count || g.ids.length, 'set'), best, `last ${shortDate(g.last)}`].filter(Boolean).join(' · ');
  return (
    <Press onPress={onPress} label={`${from}, ${text}. ${on ? 'On this machine: tap to take them off' : 'Tap to put them on this machine'}`} style={[styles.item, on && styles.itemOn]}>
      <Row gap={space.sm}>
        <Icon name={on ? 'checkmark.circle.fill' : 'circle'} size={20} color={on ? colors.cyan : colors.faint} />
        <View style={{ flex: 1, gap: 2 }}><T v="headline" numberOfLines={1}>{from}</T><T v="footnote" color={colors.dim}>{text}</T></View>
      </Row>
    </Press>
  );
}

function Editor({ value, isNew, onDone, onDelete }: { value: EquipmentProfile; isNew: boolean; onDone: (p: EquipmentProfile | null, bring: Record<string, MachineSets[]>) => void; onDelete?: () => void }) {
  const [p, setP] = useState(value);
  const sessions = useStore((s) => s.sessions), uses = useStore((s) => s.profileUse);
  // The sets each of its exercises already has, elsewhere. On a new machine the ones logged on none are ticked: they were most likely done on it.
  // Not for an exercise added here that uses another machine: a tick would move it to this one unasked.
  const earlier = useMemo(() => (p.exercises ?? []).map((id) => ({ id, groups: setsByMachine(sessions, id).filter((g) => g.profileId !== value.id && !(!g.profileId && uses[id]?.profileId === value.id && uses[id].includesEarlier)) })).filter((x) => x.groups.length), [p.exercises, sessions, uses, value.id]);
  const [marks, setMarks] = useState<Record<string, boolean>>({});
  const marked = (id: string, g: MachineSets) => marks[`${id}|${g.profileId ?? ''}`] ?? (!g.profileId && (uses[id] ? isNew && !!value.exercises?.includes(id) && uses[id].includesEarlier : isNew || !value.exercises?.includes(id)));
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
    const bring = Object.fromEntries(earlier.map(({ id, groups }) => [id, groups.filter((g) => marked(id, g))]));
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
      {earlier.map(({ id, groups }) => (
        <View key={id} style={{ gap: space.sm }}>
          <T v="caption" color={colors.faint}>{earlier.length > 1 ? `Sets of ${exercise(id)?.name ?? id} so far` : 'Your sets so far'}</T>
          {groups.map((g) => <Earlier key={g.profileId ?? ''} g={g} on={marked(id, g)} onPress={() => setMarks({ ...marks, [`${id}|${g.profileId ?? ''}`]: !marked(id, g) })} />)}
          <T v="footnote" color={colors.faint}>Ticked: this machine starts with them, records and suggestions included.</T>
        </View>
      ))}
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
        <Typed value={find} onChangeText={setFind} placeholder="Add an exercise" placeholderTextColor={colors.faint} accessibilityLabel="Add an exercise" style={styles.input} />
        {found.map((e) => (
          <Press key={e.id} onPress={() => { setP({ ...p, exercises: [...(p.exercises ?? []), e.id] }); setFind(''); }} label={`Add ${e.name}`}>
            <Row gap={6} style={{ paddingVertical: 6 }}><Icon name="plus" size={12} color={colors.cyan} /><T v="footnote" style={{ flex: 1 }}>{e.name}</T></Row>
          </Press>
        ))}
        <T v="footnote" color={colors.faint}>In a workout, these exercises offer this machine first; the others stay under “Other machines”.</T>
      </View>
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
      {onDelete && <Button kind="secondary" title="Delete machine" onPress={() => confirmRemove('Delete this machine?', 'Sets done on it keep it in their history; exercises stop using it.', 'Delete', onDelete)} />}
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
  edit: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  input: { minHeight: 44, paddingHorizontal: space.md, paddingVertical: 10, borderRadius: radius.md, backgroundColor: colors.surface, color: colors.text, fontSize: 16 },
});
