// What a screen shows when it hits an error, instead of the whole app closing: what happened, Try again,
// and Close. The workout and everything logged stay as they were (they are saved as they change). The
// message is kept (crashLog) and shown here so a screenshot is enough to report it.import { useRouter, type ErrorBoundaryProps } from 'expo-router';
import { useEffect } from 'react';
import { ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { recordError } from '../crashLog';
import { colors, radius, space } from '../theme';
import { Box } from './Panel';
import { Button, T } from './ui';

export function ErrorScreen({ error, retry }: ErrorBoundaryProps) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  useEffect(() => { recordError(error, 'screen'); }, [error]);
  const where = String(error?.stack ?? '').split('\n').slice(0, 6).join('\n');
  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.black }} contentContainerStyle={{ padding: space.xl, paddingTop: insets.top + space.xl, gap: space.lg }}>
      <T v="title">This screen hit an error</T>
      <T v="callout" color={colors.dim}>Your workout and everything you logged are kept. Try again, or close this screen. A screenshot of this page shows what went wrong.</T>
      {/* Wraps, so the whole message is in a screenshot. */}
      <Box style={{ borderRadius: radius.md, backgroundColor: colors.surface2, padding: space.md, gap: space.sm }}>
        <T v="headline" color={colors.amber}>{String(error?.message ?? error)}</T>
        {!!where && <T v="caption" color={colors.faint} style={{ textTransform: 'none', letterSpacing: 0 }}>{where}</T>}
      </Box>
      <Button kind="primary" title="Try again" icon="arrow.counterclockwise" onPress={retry} />
      <Button kind="secondary" title="Close" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
    </ScrollView>
  );
}
