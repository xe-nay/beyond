import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { ScrollView, View } from 'react-native';

import { Chrome } from '../src/components/Chrome';
import { Figure, useStage } from '../src/components/Figure';
import { Button, Row, Segmented, Stepper, T, Toggle } from '../src/components/ui';
import type { YondMemory } from '../src/domain/yond';
import { useStore } from '../src/store';
import { colors, fonts, space } from '../src/theme';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const hm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/** How much Yond says by himself. Pain is always answered, whatever is chosen here. */
export default function Yond() {
  const router = useRouter(), s = useStore(), y = s.yond, him = useStage('hips');
  const put = (patch: Partial<YondMemory>) => s.set({ yond: { said: [], ...useStore.getState().yond, ...patch } });
  const at = y?.proteinAt ? Number(y.proteinAt.slice(0, 2)) * 60 + Number(y.proteinAt.slice(3)) : null;
  const line = (title: string, on: boolean, go: (v: boolean) => void) => <Row style={{ justifyContent: 'space-between', minHeight: 44 }}><T v="headline">{title}</T><Toggle value={on} onChange={go} label={title} /></Row>;
  return (
    <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.xl, paddingBottom: 48 }}>
      <View style={{ height: 214, overflow: 'hidden', marginHorizontal: -space.lg, justifyContent: 'flex-end', paddingHorizontal: space.lg }}>
        <View style={{ position: 'absolute', right: -84, top: 0 }}><Figure pic={him} width={286} ignite /></View>
        <LinearGradient pointerEvents="none" colors={['transparent', colors.surface]} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 72 }} />
        <Chrome header style={{ fontFamily: fonts.title, fontSize: 30, lineHeight: 33 }} box={{ width: 168 }}>How much should I talk?</Chrome>
      </View>
      <View style={{ gap: space.sm }}>
        <T v="label" color={colors.dim}>I speak up</T>
        <Segmented options={[{ value: '0', label: 'Never' }, { value: '1', label: 'Once a day' }, { value: '2', label: 'Twice' }]} value={String(y?.aDay ?? 1)} onChange={(v) => put({ aDay: Number(v) as 0 | 1 | 2 })} />
      </View>
      <View style={{ gap: space.sm }}>
        <T v="label" color={colors.dim}>I look back at your week on</T>
        <Segmented options={DAYS.map((label, value) => ({ value, label }))} value={y?.reviewDay ?? 6} onChange={(reviewDay) => put({ reviewDay })} />
      </View>
      <View style={{ gap: space.sm }}>
        {line('Asks about protein', at !== null, (v) => put({ proteinAt: v ? '19:00' : undefined }))}
        {at !== null && <Stepper label="From" value={at} onChange={(v) => put({ proteinAt: hm(v) })} step={30} min={12 * 60} max={23 * 60} format={hm} />}
      </View>
      {line('Proverbs in workouts', s.timer.proverbs !== false, (v) => s.setTimer({ proverbs: v }))}
      <Button kind="secondary" title="What’s new" onPress={() => router.push('/news')} />
    </ScrollView>
  );
}
