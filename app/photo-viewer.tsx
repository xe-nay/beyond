import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { Alert, FlatList, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { bodyCamera } from '../modules/body-camera';
import { Icon } from '../src/components/Icon';
import { chrome } from '../src/components/overlayChrome';
import { PrivacyGate } from '../src/components/PrivacyGate';
import { ZoomPhoto } from '../src/components/ZoomPhoto';
import { Box } from '../src/components/Panel';
import { Press, T } from '../src/components/ui';
import { allViews, poseName } from '../src/domain/bodyStudio';
import { dayLabel } from '../src/meals';
import { photoExists, photoUri } from '../src/storage';
import { useStore } from '../src/store';
import { colors, radius, space } from '../src/theme';

/**
 * Every progress photo full screen, newest first: swipe left and right, one at a time, opened at the photo
 * that was tapped (`view`). Pinch or double-tap a photo to zoom in; paging waits while it is zoomed. The
 * button at the top right saves the photo shown to Photos (the face hidden when chosen).
 * Behind the same Face ID lock as the rest of Body Studio.
 */
export default function PhotoViewer() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const { view } = useLocalSearchParams<{ view?: string }>();
  const s = useStore();
  const photos = useMemo(() => allViews(s.body, s.photoSessions, s.photoAssets).filter((v) => photoExists(v.asset.path)), [s.body, s.photoSessions, s.photoAssets]);
  const first = Math.max(0, photos.findIndex((v) => v.view.id === view));
  const [index, setIndex] = useState(first);
  const [zoomed, setZoomed] = useState(false);
  const list = useRef<FlatList>(null);
  const shown = photos[index];
  // Save the photo shown to the Photos library: a clean copy (no location, no metadata), the head
  // pixelated when "Hide my face" is on. Photos asks for add-only access the first time.
  const hide = s.bodyPrefs.hideFace !== false;
  const [saving, setSaving] = useState(false);
  const save = async () => {
    if (!shown || saving) return;
    setSaving(true);
    try {
      const heads = await bodyCamera.saveToPhotos(photoUri(shown.asset.path), hide);
      Alert.alert('Saved to Photos', hide && heads === 0 ? 'No head was found to hide in this one: check it before you share it.' : hide ? 'With your face hidden.' : '');
    } catch (e) {
      Alert.alert('Not saved', e instanceof Error && /access/i.test(e.message) ? 'Beyond may add photos only with your permission: Settings › Beyond › Photos.' : 'The photo could not be saved.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <PrivacyGate>
      <View style={chrome.full}>
        {photos.length ? (
          <FlatList
            ref={list}
            data={photos}
            keyExtractor={(v) => v.view.id}
            horizontal
            pagingEnabled
            scrollEnabled={!zoomed}
            showsHorizontalScrollIndicator={false}
            initialScrollIndex={first}
            getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
            onMomentumScrollEnd={(e) => { setIndex(Math.round(e.nativeEvent.contentOffset.x / width)); setZoomed(false); }}
            renderItem={({ item, index: i }) => (
              <View style={{ width, height, justifyContent: 'center' }}>
                <ZoomPhoto uri={photoUri(item.asset.path)} width={width} height={height - insets.top - insets.bottom - 140} active={i === index} onZoom={(z) => i === index && setZoomed(z)} label={`${poseName(item.view.pose)}, ${dayLabel(item.date)}`} />
              </View>
            )}
          />
        ) : (
          <View style={[chrome.full, { alignItems: 'center', justifyContent: 'center', padding: space.xl }]}>
            <T v="headline">No photos yet</T>
          </View>
        )}
        <View style={[chrome.top, { top: insets.top + space.sm, justifyContent: 'space-between' }]}>
          <Press onPress={() => router.back()} style={chrome.round} label="Close"><Icon name="xmark" size={16} /></Press>
          {shown && (
            <Box style={styles.caption}>
              <T v="headline" numberOfLines={1}>{poseName(shown.view.pose)}</T>
              <T v="footnote" color={colors.dim}>{dayLabel(shown.date)} · {index + 1} of {photos.length}</T>
            </Box>
          )}
          {shown && bodyCamera.available() ? (
            <Press onPress={save} disabled={saving} style={chrome.round} label={hide ? 'Save to Photos with your face hidden' : 'Save to Photos'}>
              <Icon name={saving ? 'hourglass' : 'square.and.arrow.down'} size={16} />
            </Press>
          ) : <View style={{ width: 44 }} />}
        </View>
        {photos.length > 1 && (
          <View style={[styles.bottom, { bottom: insets.bottom + space.lg }]}>
            <Press onPress={() => { const i = Math.max(0, index - 1); list.current?.scrollToIndex({ index: i }); setIndex(i); setZoomed(false); }} disabled={index === 0} style={chrome.round} label="Newer photo">
              <Icon name="chevron.left" size={16} color={index === 0 ? colors.faint : colors.text} />
            </Press>
            <T v="footnote" color={colors.dim}>{zoomed ? 'Double-tap to zoom out' : 'Swipe · pinch to zoom'}</T>
            <Press onPress={() => { const i = Math.min(photos.length - 1, index + 1); list.current?.scrollToIndex({ index: i }); setIndex(i); setZoomed(false); }} disabled={index === photos.length - 1} style={chrome.round} label="Older photo">
              <Icon name="chevron.right" size={16} color={index === photos.length - 1 ? colors.faint : colors.text} />
            </Press>
          </View>
        )}
      </View>
    </PrivacyGate>
  );
}

const styles = StyleSheet.create({
  caption: { flex: 1, alignItems: 'center', backgroundColor: 'rgba(13,15,19,0.75)', borderRadius: radius.lg, paddingHorizontal: space.md, paddingVertical: 6 },
  bottom: { position: 'absolute', left: space.lg, right: space.lg, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
});
