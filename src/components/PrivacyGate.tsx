import * as LocalAuthentication from 'expo-local-authentication';
import { useEffect, useState, type ReactNode } from 'react';
import { AppState, Platform, View } from 'react-native';

import { useStore } from '../store';
import { colors, space } from '../theme';
import { Icon } from './Icon';
import { Button, T } from './ui';

// One unlock lasts until the app leaves the foreground; every screen that shows body photos shares it.
let unlocked = false;
AppState.addEventListener('change', (s) => { if (s !== 'active') unlocked = false; });

/**
 * Shows its content (progress photos) only after Face ID or the iPhone passcode, when the lock is on in
 * Body Studio settings. Locks again whenever the app leaves the foreground, and covers the screen while
 * inactive so the app switcher never shows a photo. A biometric prompt is a gate in the app, not encryption.
 */
export function PrivacyGate({ children }: { children: ReactNode }) {
  const lock = useStore((s) => s.bodyPrefs.lock) && Platform.OS !== 'web';
  const [open, setOpen] = useState(!lock || unlocked);
  const [covered, setCovered] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const unlock = async () => {
    try {
      const r = await LocalAuthentication.authenticateAsync({ promptMessage: 'Unlock your progress photos', fallbackLabel: 'Use passcode', disableDeviceFallback: false });
      if (r.success) {
        unlocked = true;
        setProblem(null);
        setOpen(true);
      } else if (r.error === 'passcode_not_set' || r.error === 'not_enrolled') {
        setProblem('This iPhone has no passcode or Face ID set up, so the photos cannot be locked. Set one up in Settings, or turn the lock off in Body Studio settings.');
      } else if (r.error !== 'user_cancel' && r.error !== 'system_cancel' && r.error !== 'app_cancel') {
        setProblem('Not unlocked. Try again.');
      }
    } catch {
      setProblem('Face ID is not available right now. Try again.');
    }
  };

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      setCovered(s !== 'active');
      if (s !== 'active' && lock) setOpen(false);
    });
    return () => sub.remove();
  }, [lock]);
  // Asked once the screen is up (a moment later, so a screen opened and closed at once asks nothing).
  useEffect(() => {
    if (!lock || open || AppState.currentState !== 'active') return;
    const t = setTimeout(unlock, 150);
    return () => clearTimeout(t);
  }, [lock, open]);

  if (covered && lock) return <View style={{ flex: 1, backgroundColor: colors.black }} />;
  if (open || !lock) return <>{children}</>;
  return (
    <View style={{ flex: 1, backgroundColor: colors.black, alignItems: 'center', justifyContent: 'center', padding: space.xxl, gap: space.lg }}>
      <Icon name="lock.fill" size={34} color={colors.cyan} />
      <T v="title3" style={{ textAlign: 'center' }}>Progress photos are locked</T>
      <T v="footnote" color={colors.dim} style={{ textAlign: 'center' }}>{problem ?? 'Unlock with Face ID or your passcode to see them.'}</T>
      <Button kind="primary" icon="faceid" title="Unlock" onPress={unlock} />
    </View>
  );
}
