import { Image } from 'expo-image';
import { ScrollView, View } from 'react-native';

import { Panel } from '../src/components/Panel';
import { Row, T } from '../src/components/ui';
import { poseOf } from '../src/components/YondTalk';
import { NEWS } from '../src/news';
import { useStore } from '../src/store';
import { colors, space } from '../src/theme';

/** What is new, in three things at most. */
export default function News() {
  const sex = useStore((s) => s.profile.sex);
  return (
    <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: 48 }}>
      <T v="title">What’s new</T>
      {NEWS.items.map((x) => (
        <Row key={x.title} gap={space.md} style={{ minHeight: 144 }}>
          <Panel />
          <View style={{ flex: 1, gap: 4, paddingLeft: space.lg, paddingVertical: space.lg }}><T v="title3">{x.title}</T><T v="footnote" color={colors.dim}>{x.text}</T></View>
          <Image source={poseOf(sex, x.pose)} contentFit="contain" style={{ width: 144, height: 144, alignSelf: 'flex-end' }} accessible={false} />
        </Row>
      ))}
    </ScrollView>
  );
}
