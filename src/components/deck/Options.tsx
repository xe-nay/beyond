// What the deck can do beyond the wheels, as a plain list: every option of the set, the exercise and the
// workout, each with what it does or what it is set to.
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { colors, radius, space } from '../../theme';
import { Icon, type IconName } from '../Icon';
import { Box } from '../Panel';
import { Press, Row, T } from '../ui';

export function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ gap: 6 }}>
      <T v="caption" color={colors.faint}>{title}</T>
      <Box style={styles.group}>{children}</Box>
    </View>
  );
}

export function Option({ icon, title, value, onPress, tint = colors.cyan, right, label }: { icon: IconName; title: string; value?: string; onPress?: () => void; tint?: string; right?: ReactNode; label?: string }) {
  const row = (
    <Row gap={space.md} style={styles.row}>
      <Icon name={icon} size={16} color={tint} />
      <T v="label" numberOfLines={1} style={{ flex: value || right ? undefined : 1, flexShrink: 0, fontWeight: '600' }} color={tint === colors.red ? colors.red : colors.text}>{title}</T>
      {!!value && <T v="footnote" color={colors.dim} numberOfLines={1} style={{ flex: 1, textAlign: 'right' }}>{value}</T>}
      {right ? <View style={{ flex: 1 }}>{right}</View> : onPress && <Icon name="chevron.right" size={11} color={colors.faint} />}
    </Row>
  );
  return onPress ? <Press onPress={onPress} label={label ?? (value ? `${title}, ${value}` : title)}>{row}</Press> : row;
}

const styles = StyleSheet.create({
  group: { borderRadius: radius.lg, backgroundColor: colors.surface, overflow: 'hidden' },
  row: { minHeight: 48, paddingHorizontal: space.lg, paddingVertical: 6, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.hairline },
});
