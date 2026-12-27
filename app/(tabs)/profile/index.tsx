import { useRouter } from 'expo-router';
import { Alert, Platform, TextInput } from 'react-native';
import { Hero } from '../../../src/components/Hero';
import { Icon, type IconName } from '../../../src/components/Icon';
import { Box } from '../../../src/components/Panel';
import { Card, Chip, Divider, Press, Row, Screen, Section, Segmented, T } from '../../../src/components/ui';
import type { Equipment, Experience, Goal } from '../../../src/domain/types';
import { YondHead } from '../../../src/components/YondHead';
import { useStore } from '../../../src/store';
import { colors, radius, space } from '../../../src/theme';
import { pack } from '../../../src/voices';

const GOALS: [Goal, string][] = [['hypertrophy', 'Muscle'], ['strength', 'Strength'], ['fat-loss', 'Fat loss'], ['recomposition', 'Recomp'], ['hybrid', 'Hybrid'], ['general', 'Fitness']];
const GEAR: [Equipment, string][] = [['barbell', 'Barbell'], ['dumbbell', 'Dumbbells'], ['kettlebell', 'Kettlebells'], ['cable', 'Cables'], ['machine', 'Machines'], ['band', 'Bands'], ['bodyweight', 'Bodyweight']];

export default function Profile() {
  const router = useRouter();
  const s = useStore();
  const p = s.profile;

  const resetApp = () => {
    const go = () => {
      useStore.getState().reset();
      router.replace('/onboarding');
    };
    if (Platform.OS === 'web') return go();
    Alert.alert('Reset Beyond?', 'All workouts, food, body data and settings on this iPhone are erased, and the app starts again from the welcome screen. Make a backup first (Backup and restore) if you want to keep them.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Reset', style: 'destructive', onPress: go },
    ]);
  };
  return (
    <Screen bleed>
      <Hero title="You" pose="calm" />
      <Card style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Box style={{ width: 52, height: 52, borderRadius: radius.md, backgroundColor: colors.cyanSoft, alignItems: 'center', justifyContent: 'center' }}>
          <T v="title" color={colors.cyan}>{(p.name || 'B').slice(0, 1).toUpperCase()}</T>
        </Box>
        <TextInput defaultValue={p.name} placeholder="Name" placeholderTextColor={colors.faint} onEndEditing={(e) => s.setProfile({ name: e.nativeEvent.text })} style={{ flex: 1, color: colors.text, fontSize: 20, fontWeight: '600' }} />
      </Card>

      <Section title="Units">
        <Segmented options={[{ value: 'kg', label: 'Kilograms' }, { value: 'lb', label: 'Pounds' }]} value={p.unit} onChange={(unit) => s.setProfile({ unit: unit as any })} />
      </Section>

      <Section title="Goal">
        <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
          {GOALS.map(([g, l]) => <Chip key={g} label={l} active={p.goal === g} onPress={() => s.setProfile({ goal: g })} />)}
        </Row>
      </Section>
      <Section title="Experience">
        <Segmented options={[{ value: 'beginner', label: 'New' }, { value: 'intermediate', label: 'Regular' }, { value: 'advanced', label: 'Experienced' }]} value={p.experience} onChange={(v) => s.setProfile({ experience: v as Experience })} />
      </Section>
      <Section title="Equipment">
        <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
          {GEAR.map(([g, l]) => {
            const on = p.equipment.includes(g);
            return <Chip key={g} label={l} active={on} onPress={() => s.setProfile({ equipment: on ? p.equipment.filter((x) => x !== g) : [...p.equipment, g] })} />;
          })}
        </Row>
      </Section>

      <Card style={{ padding: 0, gap: 0 }}>
        <Item face label="Yond" detail={['Speaks when asked', 'Once a day', 'Twice a day'][s.yond?.aDay ?? 1]} onPress={() => router.push('/yond')} />
        <Divider />
        <Item icon="timer" label="Rest timer & sounds" detail={s.timer.cue !== 'beeps' ? pack(s.timer.cue).name : s.timer.countdown ? `${s.timer.countdown}s countdown` : 'End tone only'} onPress={() => router.push('/timer-settings')} />
        <Divider />
        <Item icon="flame.fill" label="Nutrition targets" detail={`${s.targets.kcal} kcal`} onPress={() => router.push('/targets')} />
        <Divider />
        <Item icon="scalemass.fill" label="Body check" onPress={() => router.push('/body-entry')} />
        <Divider />
        <Item icon="doc.badge.plus" label="Import training file" onPress={() => router.push('/import')} />
      </Card>

      <Section title="Data">
        <Card style={{ padding: 0, gap: 0 }}>
          <Item icon="doc.richtext" label="Export as PDF" detail="Workouts, food, body" onPress={() => router.push('/export')} />
          <Divider />
          {/* The one backup (backup.tsx): checked files, current data kept before a restore. The older JSON backup was retired (C33). */}
          <Item icon="externaldrive.fill" label="Backup and restore" detail="A folder in Files" onPress={() => router.push('/backup')} />
          <Divider />
          <Item icon="camera.fill" label="Body Studio" detail="Photos, measurements, privacy" onPress={() => router.push('/body-studio')} />
          <Divider />
          <Item icon="arrow.counterclockwise" label="Reset app" danger onPress={resetApp} />
        </Card>
        <T v="caption" color={colors.faint} style={{ textTransform: 'none', letterSpacing: 0, paddingHorizontal: 4 }}>
          Everything is stored on this iPhone. Only barcode lookups go online.
        </T>
      </Section>

      <Section title="Credits">
        <Card style={{ gap: 6 }}>
          <T v="label" color={colors.dim}>Exercise data by RepDB (repdb.co)</T>
          <T v="label" color={colors.dim}>free-exercise-db, public domain</T>
          <T v="label" color={colors.dim}>Food data: Open Food Facts, ODbL</T>
        </Card>
      </Section>
    </Screen>
  );
}

function Item({ icon = 'circle', face, label, detail, onPress, danger }: { icon?: IconName; /** Yond's own head. */ face?: boolean; label: string; detail?: string; onPress: () => void; danger?: boolean }) {
  return (
    <Press onPress={onPress} haptic={false}>
      <Row style={{ padding: space.lg }}>
        <Box style={{ width: 30, height: 30, borderRadius: radius.sm, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' }}>
          {face ? <YondHead size={22} /> : <Icon name={icon} size={15} color={danger ? colors.red : colors.cyan} />}
        </Box>
        {/* The label keeps its width; the detail takes what is left and is cut short, never the label. */}
        <T v="headline" color={danger ? colors.red : undefined} style={{ flexShrink: 0, maxWidth: '62%' }}>{label}</T>
        <T v="label" color={colors.dim} numberOfLines={1} style={{ flex: 1, textAlign: 'right' }}>{detail ?? ''}</T>
        <Icon name="chevron.right" size={13} color={colors.faint} />
      </Row>
    </Press>
  );
}
