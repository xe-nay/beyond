// A photo in the app's cut box.
import { Image, type ImageProps } from 'expo-image';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';

import { radius } from '../theme';
import { Box } from './Panel';

export function Photo({ style, ...rest }: Omit<ImageProps, 'style'> & { style?: StyleProp<ViewStyle> }) {
  return <Box style={[{ borderRadius: radius.sm, overflow: 'hidden' }, style]}><Image contentFit="cover" {...rest} style={StyleSheet.absoluteFill} /></Box>;
}
