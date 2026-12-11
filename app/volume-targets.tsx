import { ScrollView, View } from 'react-native';

import { Row, Stepper, T } from '../src/components/ui';
import { useStore } from '../src/store';
import { colors, space } from '../src/theme';

const GROUPS = [
  { key: 'chest', label: 'Chest' }, { key: 'back', label: 'Back' }, { key: 'shoulders', label: 'Shoulders' },
  { key: 'arms', label: 'Arms' }, { key: 'core', label: 'Core' }, { key: 'glutes', label: 'Glutes' }, { key: 'legs', label: 'Legs' },
];

/**
 * Your own weekly set targets per muscle group, for the Progress radar. None are set by default: there
 * is no one right number for every muscle, person or phase of training, so the app draws no target
 * line until you choose one. 0 removes a group's target.
 */
export default function VolumeTargets() {
  const s = useStore();
  const own = s.profile.volumeTargets ?? {};
  const set = (key: string, v: number) => {
    const next = { ...own };
    if (v > 0) next[key] = v; else delete next[key];
    s.setProfile({ volumeTargets: next });
  };
  return (
    <ScrollView contentContainerStyle={{ padding: space.xl, gap: space.lg, paddingBottom: 80 }}>
      <View style={{ gap: 2 }}>
        <T v="title">Weekly set targets</T>
        <T v="footnote" color={colors.dim}>Working sets a week you plan for each group, counted as on the radar (direct 1, helping 0.5). Yours to choose: 0 means no target, and none is assumed.</T>
      </View>
      {GROUPS.map((g) => (
        <Row key={g.key} style={{ justifyContent: 'space-between' }}>
          <T v="headline">{g.label}</T>
          <Stepper label="Sets a week" value={own[g.key] ?? 0} min={0} max={40} onChange={(v) => set(g.key, v)} format={(v) => (v ? String(v) : 'None')} />
        </Row>
      ))}
    </ScrollView>
  );
}
