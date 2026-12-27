import { StyleSheet } from 'react-native';

import { colors, space } from '../theme';

/** The controls drawn over a full-screen picture (the guided camera, the photo viewer): one look for both. */
export const chrome = StyleSheet.create({
  full: { flex: 1, backgroundColor: colors.black },
  top: { position: 'absolute', left: space.lg, right: space.lg, flexDirection: 'row', alignItems: 'center', gap: space.sm },
  round: { width: 44, height: 44, borderRadius: 5, backgroundColor: 'rgba(13,15,19,0.7)', alignItems: 'center', justifyContent: 'center' },
});
