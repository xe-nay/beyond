import { Tabs } from 'expo-router/tabs';
import { View } from 'react-native';

import { LiquidTabBar } from '../../src/components/LiquidTabBar';
import { PopOver } from '../../src/components/YondPop';
import { colors } from '../../src/theme';

// Tabs are peers: no transition between them, only the glass bar's travelling dot.
export default function TabsLayout() {
  return (
    <View style={{ flex: 1, backgroundColor: colors.black }}>
    <Tabs
      tabBar={(props) => <LiquidTabBar {...props} />}
      screenOptions={{ headerShown: false, animation: 'none', sceneStyle: { backgroundColor: colors.black } }}>
      <Tabs.Screen name="today" />
      <Tabs.Screen name="train" />
      <Tabs.Screen name="food" />
      <Tabs.Screen name="progress" />
      <Tabs.Screen name="profile" />
    </Tabs>
    <PopOver />
    </View>
  );
}
