import { useFonts } from 'expo-font';
import { DarkTheme, Stack, ThemeProvider, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Alert, LogBox, Platform, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { takeFatal } from '../src/crashLog'; // keeps the message of an error that closes the app
import { Opening } from '../src/components/Opening';
import { RestEngine } from '../src/components/RestEngine';
import '../src/gps'; // registers the background location task before iOS delivers updates
import '../src/reminders'; // plans daily intake reminders and handles their buttons
import '../src/live'; // the Lock Screen and Dynamic Island view of a live session
import '../src/cardioCoach'; // spoken phases, rounds and pace during guided cardio
import '../src/keepAlive'; // keeps rest and cardio sounds going with the phone locked
import '../src/intakeLive'; // the daily intake reminder on the Lock Screen, with Taken and Skip
import { SheetGround } from '../src/components/Panel';
import { screenOptions, sheet } from '../src/nav';
import { prepareAudio } from '../src/sound';
import { useStore } from '../src/store';
import { colors } from '../src/theme';

const theme = {
  ...DarkTheme,
  colors: { ...DarkTheme.colors, primary: colors.cyan, background: colors.black, card: colors.black, text: colors.text, border: 'transparent' },
};

// react-native-svg's browser build passes native-only props to the DOM; harmless, preview only.
// Errors still reach the console; the overlay only hides the bottom of the screen in the preview.
if (Platform.OS === 'web') LogBox.ignoreAllLogs();

function Gate() {
  const onboarded = useStore((s) => s.profile.onboarded);
  const segments = useSegments();
  const router = useRouter();
  useEffect(() => {
    if (!onboarded && segments[0] !== 'onboarding') router.replace('/onboarding');
  }, [onboarded, segments]);
  return null;
}

export default function RootLayout() {
  const read = useStore((s) => s.ready);
  const [lettered, unlettered] = useFonts({ 'ChakraPetch-Bold': require('../assets/fonts/ChakraPetch-Bold.ttf'), 'ChakraPetch-SemiBold': require('../assets/fonts/ChakraPetch-SemiBold.ttf') });
  const ready = read && (lettered || !!unlettered);
  useEffect(() => {
    useStore.getState().hydrate();
    prepareAudio();
    // The browser preview has no San Francisco on Windows; Inter is the closest open face.
    if (Platform.OS === 'web' && !document.getElementById('inter-font')) {
      const link = document.createElement('link');
      link.id = 'inter-font';
      link.rel = 'stylesheet';
      link.href = 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap';
      document.head.appendChild(link);
    }
  }, []);
  // The app closed on an error last time: its message, once, so a screenshot can report it.
  useEffect(() => {
    if (!ready) return;
    const e = takeFatal();
    if (e) Alert.alert('Beyond closed because of an error', `${e.message}\n\n${new Date(e.at).toLocaleString()}. A screenshot of this message shows what went wrong; your data is kept.`);
  }, [ready]);
  if (!ready) return <View style={{ flex: 1, backgroundColor: colors.black }} />;

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.black }}>
      <ThemeProvider value={theme}>
        <StatusBar style="light" />
        <Stack screenOptions={screenOptions} screenLayout={({ children, options }) => <SheetGround ground={StyleSheet.flatten(options.contentStyle)?.backgroundColor as string} sheet={options.presentation === 'formSheet'}>{children}</SheetGround>}>
          <Stack.Screen name="index" options={{ headerShown: false }} />
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="onboarding" options={{ headerShown: false, gestureEnabled: false, animation: 'fade' }} />
          <Stack.Screen name="workout" options={{ presentation: 'fullScreenModal', headerShown: false, gestureEnabled: false }} />
          <Stack.Screen name="exercise/[id]" options={{ title: '' }} />
          <Stack.Screen name="library" options={{ title: 'Exercises', headerLargeTitle: true, headerSearchBarOptions: undefined }} />
          <Stack.Screen name="swap" options={{ ...sheet, sheetAllowedDetents: [0.6, 1] }} />
          <Stack.Screen name="scan" options={{ presentation: 'fullScreenModal', headerShown: false, animation: 'fade' }} />
          <Stack.Screen name="food/[id]" options={{ ...sheet, sheetAllowedDetents: [0.92] }} />
          <Stack.Screen name="food-search" options={{ ...sheet, sheetAllowedDetents: [0.92] }} />
          <Stack.Screen name="food-new" options={{ ...sheet, sheetAllowedDetents: [0.92] }} />
          <Stack.Screen name="my-foods" options={{ ...sheet, sheetAllowedDetents: [0.75, 1] }} />
          <Stack.Screen name="meal-new" options={{ ...sheet, sheetAllowedDetents: [0.92] }} />
          <Stack.Screen name="coverage" options={{ ...sheet, sheetAllowedDetents: [0.92, 1] }} />
          <Stack.Screen name="coach-export" options={{ ...sheet, sheetAllowedDetents: [0.92] }} />
          <Stack.Screen name="equipment" options={{ ...sheet, sheetAllowedDetents: [0.92, 1] }} />
          <Stack.Screen name="blocks" options={{ ...sheet, sheetAllowedDetents: [0.92, 1] }} />
          <Stack.Screen name="volume-targets" options={{ ...sheet, sheetAllowedDetents: [0.7, 1] }} />
          <Stack.Screen name="meal/[id]" options={{ ...sheet, sheetAllowedDetents: [0.92] }} />
          <Stack.Screen name="program" options={{ title: 'Program', headerLargeTitle: true }} />
          <Stack.Screen name="templates" options={{ ...sheet, sheetAllowedDetents: [0.75, 1] }} />
          <Stack.Screen name="plan-day" options={{ ...sheet, sheetAllowedDetents: [0.75, 1] }} />
          <Stack.Screen name="prescription" options={{ ...sheet, sheetAllowedDetents: [0.7] }} />
          <Stack.Screen name="cardio" options={{ title: 'Cardio', headerLargeTitle: true }} />
          <Stack.Screen name="cardio-run" options={{ presentation: 'fullScreenModal', headerShown: false, gestureEnabled: false }} />
          <Stack.Screen name="import" options={{ ...sheet, sheetAllowedDetents: [0.85] }} />
          <Stack.Screen name="session/[id]" options={{ title: '' }} />
          <Stack.Screen name="finish" options={{ presentation: 'fullScreenModal', headerShown: false, gestureEnabled: false, animation: 'fade' }} />
          <Stack.Screen name="body-entry" options={{ ...sheet, sheetAllowedDetents: [0.8] }} />
          <Stack.Screen name="body-studio" options={{ title: 'Body Studio' }} />
          <Stack.Screen name="photo-session" options={{ title: 'New photo session' }} />
          <Stack.Screen name="body-capture" options={{ presentation: 'fullScreenModal', headerShown: false, gestureEnabled: false, animation: 'fade' }} />
          <Stack.Screen name="body-compare" options={{ title: 'Compare' }} />
          <Stack.Screen name="photo-viewer" options={{ presentation: 'fullScreenModal', headerShown: false, animation: 'fade' }} />
          <Stack.Screen name="body-settings" options={{ ...sheet, sheetAllowedDetents: [0.92] }} />
          <Stack.Screen name="measure" options={{ title: 'Measure' }} />
          <Stack.Screen name="body-evidence" options={{ title: 'Body evidence' }} />
          <Stack.Screen name="reschedule" options={{ ...sheet, sheetAllowedDetents: [0.92, 1] }} />
          <Stack.Screen name="readiness" options={{ ...sheet, sheetAllowedDetents: [0.75, 1] }} />
          <Stack.Screen name="food-trends" options={{ title: 'Food trends' }} />
          <Stack.Screen name="target-review" options={{ ...sheet, sheetAllowedDetents: [0.92, 1] }} />
          <Stack.Screen name="micros" options={{ ...sheet, sheetAllowedDetents: [0.92, 1] }} />
          <Stack.Screen name="coach-review" options={{ title: 'Coach review' }} />
          <Stack.Screen name="decision" options={{ ...sheet, sheetAllowedDetents: [0.92, 1] }} />
          <Stack.Screen name="backup" options={{ ...sheet, sheetAllowedDetents: [0.92, 1] }} />
          <Stack.Screen name="check-in" options={{ ...sheet, sheetAllowedDetents: [0.92] }} />
          <Stack.Screen name="targets" options={{ ...sheet, sheetAllowedDetents: [0.7] }} />
          <Stack.Screen name="cardio-edit" options={{ ...sheet, sheetAllowedDetents: [0.6] }} />
          <Stack.Screen name="inbox" options={{ ...sheet, sheetAllowedDetents: [0.75, 1] }} />
          <Stack.Screen name="yond" options={{ ...sheet, sheetAllowedDetents: [0.75, 1] }} />
          <Stack.Screen name="news" options={{ ...sheet, sheetAllowedDetents: [0.75, 1] }} />
          <Stack.Screen name="timer-settings" options={{ ...sheet, sheetAllowedDetents: [0.6] }} />
          <Stack.Screen name="intake" options={{ ...sheet, sheetAllowedDetents: [0.92] }} />
          <Stack.Screen name="day/[date]" options={{ title: '' }} />
          <Stack.Screen name="export" options={{ presentation: 'modal', headerShown: false }} />
        </Stack>
        <Gate />
        <RestEngine />
      </ThemeProvider>
      <Opening />
    </GestureHandlerRootView>
  );
}

/** Any screen without its own: an error shows what happened, with Try again, instead of closing the app. */
export { ErrorScreen as ErrorBoundary } from '../src/components/ErrorScreen';
