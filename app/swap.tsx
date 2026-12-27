import { useRouter } from 'expo-router';
import { FlatList, View } from 'react-native';
import { withExercise } from '../src/domain/timed';

import { byId, EQUIPMENT_LABEL, exercises } from '../src/catalog';
import { regionsOf } from '../src/domain/taxonomy';
import { Blades } from '../src/components/Blades';
import { ExerciseImage } from '../src/components/ExerciseImage';
import { Icon } from '../src/components/Icon';
import { Press, Row, T } from '../src/components/ui';
import { REGION_NAMES } from '../src/domain/calc';
import { fingerprint, substitutes } from '../src/domain/program';
import { keyOf } from '../src/domain/steps';
import { usePlanned } from '../src/planned';
import { useStore } from '../src/store';
import { colors, space } from '../src/theme';

/** Swap an exercise in the running session for one hitting the same muscles with your equipment. */
export default function Swap() {
  const router = useRouter();
  const s = useStore();
  const { sessionId, planned: current, patch: change } = usePlanned();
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
            const patch = withExercise(current, item);
            if (sessionId) {
              const ses = s.sessions.find((x) => x.id === sessionId)!;
              change(patch);
              // The swap is kept with the session, and a group follows the new exercise.
              s.patchSession(sessionId, {
                adjustments: [...(ses.adjustments ?? []), { at: new Date().toISOString(), rule: 'swap', exerciseId: e.id, text: `${e.name} → ${item.name}`, accepted: true }],
                // Groups list plan keys; only older plans (no key) listed the exercise itself.
                ...(ses.groups && !current.occurrence ? { groups: ses.groups.map((g) => ({ ...g, members: g.members.map((m) => (m === e.id ? item.id : m)) })) } : {}),
                // The numbers being entered belonged to the old exercise: the new one starts from its own.
                drafts: Object.fromEntries(Object.entries(ses.drafts ?? {}).filter(([k]) => k !== keyOf(current))),
              });
            }
            else change(patch);
            router.back();
          }}>
          <Row style={{ paddingVertical: 6 }}>
            <ExerciseImage exercise={item} thumb style={{ width: 52, height: 52 }} />
            <View style={{ flex: 1, gap: 2 }}>
              <T v="headline" numberOfLines={1}>{item.name}</T>
              <T v="label" color={colors.dim} numberOfLines={1}>{EQUIPMENT_LABEL[item.equipment]} · {regionsOf([item.id], byId).primary.map((r) => REGION_NAMES[r]).join(', ')}</T>
              {item.why ? <T v="caption" color={colors.cyan} style={{ textTransform: 'none' }}>In your plan · {why[item.why] ?? item.why}</T> : null}
              <Compared items={fingerprint(e, item, s.profile.equipment)} />
            </View>
            <Icon name="arrow.left.arrow.right" size={14} color={colors.cyan} />
          </Row>
        </Press>
      )}
    />
  );
}

/** How it compares, item by item, never a made-up overall score: a blade for each thing that is the same, and in words only what is not, or is not known. */
function Compared({ items }: { items: ReturnType<typeof fingerprint> }) {
  const same = items.filter((f) => f.match === 'same'), other = items.filter((f) => f.match !== 'same');
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap', marginTop: 4 }} accessible accessibilityLabel={`${same.length} of ${items.length} the same. ${other.map((f) => `${f.label}: ${f.match === 'different' ? 'different' : 'not known'}`).join('. ')}`}>
      <Blades n={items.length} share={same.length / items.length} height={8} style={{ width: 84 }} />
      {other.map((f) => <T key={f.key} v="footnote" color={f.match === 'different' ? colors.amber : colors.dim}>{f.match === 'different' ? '≠' : '?'} {f.label}</T>)}
    </View>
  );
}
