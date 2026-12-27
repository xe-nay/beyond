import { Platform } from 'react-native';

import { colors } from './theme';

// iOS 26 draws glass bars itself; older versions get a blur.
const legacyBars = Platform.OS === 'ios' && Number.parseInt(String(Platform.Version), 10) < 26;

export const sheet = {
  presentation: 'formSheet',
  headerShown: false,
  sheetGrabberVisible: true,
  sheetCornerRadius: 0, // the cut of its corner is drawn by SheetGround
  contentStyle: { backgroundColor: colors.surface },
} as const;

/** A live session: the app stays under it, so it can shrink into its strip on the tab bar (Tuck), which does the moving. */
export const session = { presentation: 'transparentModal', headerShown: false, gestureEnabled: false, animation: 'fade', animationDuration: 140, contentStyle: { backgroundColor: 'transparent' } } as const;

export const screenOptions = {
  headerTransparent: Platform.OS === 'ios',
  headerBlurEffect: legacyBars ? ('systemChromeMaterialDark' as const) : undefined,
  headerShadowVisible: false,
  headerTintColor: colors.cyan,
  headerBackButtonDisplayMode: 'minimal' as const,
  headerTitleStyle: { color: colors.text, fontWeight: '600' as const },
  headerLargeTitleStyle: { color: colors.text },
  contentStyle: { backgroundColor: colors.black },
};

/** Closes a screen; opened with nothing under it, it goes to Today instead of leaving an empty one. */
export const leave = (router: { canGoBack: () => boolean; back: () => void; replace: (to: '/today') => void }) => (router.canGoBack() ? router.back() : router.replace('/today'));
