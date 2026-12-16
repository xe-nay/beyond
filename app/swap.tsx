import { useLocalSearchParams, useRouter } from 'expo-router';
import { FlatList, View } from 'react-native';

import { byId, EQUIPMENT_LABEL, exercises } from '../src/catalog';
import { regionsOf } from '../src/domain/taxonomy';
import { ExerciseImage } from '../src/components/ExerciseImage';
import { Icon } from '../src/components/Icon';
import { Press, Row, T } from '../src/components/ui';
import { REGION_NAMES } from '../src/domain/calc';
import { fingerprint, substitutes } from '../src/domain/program';
import { keyOf } from '../src/domain/steps';
import { useStore } from '../src/store';
import { alpha, colors, space } from '../src/theme';

/** Swap an exercise in the running session for one hitting the same muscles with your equipment. */
export default function Swap() {
  const { session: sessionId, index, program, day } = useLocalSearchParams<{ session?: string; index: string; program?: string; day?: string }>();
  const router = useRouter();
  const s = useStore();
  const i = Number(index);
  const current = sessionId
    ? s.sessions.find((x) => x.id === sessionId)?.plan[i]
    : s.programs.find((x) => x.id === program)?.days.find((d) => d.id === day)?.exercises[i];
  const e = current && byId[current.exerciseId];
  if (!e || !current) return null;
  // The plan's own alternatives first (with the reason it gives), then matches by muscle and equipment.
  const planned = (current.alternatives ?? []).flatMap((a) => (byId[a.exerciseId] ? [{ ...byId[a.exerciseId], why: a.reason }] : []));
  const list = [...planned, ...substitutes(e, exercises, s.profile.equipment, 20).filter((x) => !planned.some((y) => y.id === x.id)).map((x) => ({ ...x, why: '' }))];
  const why: Record<string, string> = { equipmentUnavailable: 'If the equipment is busy or missing', preference: 'Preference', discomfort: 'If it feels wrong today' };

  return (
    <FlatList
      data={list}
      keyExtractor={(x) => x.id}
      contentContainerStyle={{ padding: space.xl, gap: space.sm }}
      ListHeaderComponent={
        <View style={{ gap: 4, marginBottom: space.md }}>
          <T v="title">Swap {e.name}</T>
          <T v="label" color={colors.dim}>Same main muscles, your equipment. Load resets for the new exercise.</T>
        </View>
      }
      renderItem={({ item }) => (
        <Press
          onPress={() => {
            // Weights never carry over between different exercises or machines: planned fixed weights
            // become "from this exercise's own history".
            const setPlan = current.setPlan?.map((t) => (t.load.mode === 'fixedKg' ? { ...t, load: { mode: 'auto' as const } } : t));
            const patch = { exerciseId: item.id, loadKg: null, attachment: undefined, ...(setPlan ? { setPlan } : {}) };
            if (sessionId) {
              const ses = s.sessions.find((x) => x.id === sessionId)!;
              s.patchPlan(sessionId, i, patch);
              // The swap is kept with the session, and a group follows the new exercise.
              s.patchSession(sessionId, {
                adjustments: [...(ses.adjustments ?? []), { at: new Date().toISOString(), rule: 'swap', exerciseId: e.id, text: `${e.name} → ${item.name}`, accepted: true }],
                // Groups list plan keys; only older plans (no key) listed the exercise itself.
                ...(ses.groups && !current.occurrence ? { groups: ses.groups.map((g) => ({ ...g, members: g.members.map((m) => (m === e.id ? item.id : m)) })) } : {}),
                // The numbers being entered belonged to the old exercise: the new one starts from its own.
                drafts: Object.fromEntries(Object.entries(ses.drafts ?? {}).filter(([k]) => k !== keyOf(current))),
              });
            }
            else s.updatePrescription(program!, day!, i, patch);
            router.back();
          }}>
          <Row style={{ paddingVertical: 6 }}>
            <ExerciseImage exercise={item} thumb style={{ width: 52, height: 52 }} />
            <View style={{ flex: 1, gap: 2 }}>
              <T v="headline" numberOfLines={1}>{item.name}</T>
              <T v="label" color={colors.dim} numberOfLines={1}>{EQUIPMENT_LABEL[item.equipment]} · {regionsOf([item.id], byId).primary.map((r) => REGION_NAMES[r]).join(', ')}</T>
              {item.why ? <T v="caption" color={colors.cyan} style={{ textTransform: 'none' }}>In your plan · {why[item.why] ?? item.why}</T> : null}
              {/* How it compares, item by item: same, different, or not known. Never a made-up overall score. */}
              <Row gap={3} style={{ flexWrap: 'wrap', marginTop: 2 }}>
                {fingerprint(e, item, s.profile.equipment).map((f) => (
                  <View key={f.key} style={{ borderRadius: 6, paddingHorizontal: 5, paddingVertical: 2, backgroundColor: alpha(f.match === 'same' ? colors.lime : f.match === 'different' ? colors.amber : colors.steel, 0.16) }} accessible accessibilityLabel={`${f.label}: ${f.match}`}>
                    <T v="caption" color={f.match === 'same' ? colors.lime : f.match === 'different' ? colors.amber : colors.dim} style={{ textTransform: 'none', fontSize: 11 }}>{f.match === 'same' ? '✓' : f.match === 'different' ? '≠' : '?'} {f.label}</T>
                  </View>
                ))}
              </Row>
            </View>
            <Icon name="arrow.left.arrow.right" size={14} color={colors.cyan} />
          </Row>
        </Press>
      )}
    />
  );
}
