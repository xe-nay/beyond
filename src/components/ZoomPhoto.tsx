// A photo you can pinch to zoom (up to 5x), move around while zoomed, and double-tap to zoom in on that
// spot or back out. iOS's own scroll view does the zooming, so it moves and settles like Photos.
// `onZoom` says when it leaves or returns to its full view, so a pager around it can hold still meanwhile;
// when `active` turns false (another photo is shown) it goes back to the full view.
import { Image } from 'expo-image';
import { useEffect, useRef } from 'react';
import { Platform, Pressable, ScrollView } from 'react-native';

const MAX = 5;
const STEP = 2.5;
// Two taps closer than this are a double-tap.
const DOUBLE_MS = 280;

export function ZoomPhoto({ uri, width, height, active = true, onZoom, label }: {
  uri: string; width: number; height: number; active?: boolean; onZoom?: (zoomed: boolean) => void; label?: string;
}) {
  const ref = useRef<ScrollView>(null);
  const zoomed = useRef(false);
  const lastTap = useRef(0);
  const report = (z: boolean) => { if (z !== zoomed.current) { zoomed.current = z; onZoom?.(z); } };
  const full = () => ref.current?.scrollResponderZoomTo({ x: 0, y: 0, width, height, animated: true });
  useEffect(() => { if (!active && zoomed.current) { full(); report(false); } }, [active]);

  // Zooming in on a spot shows a rectangle around it, a 1/STEP of the photo each way.
  const zoomAt = (x: number, y: number) => {
    if (Platform.OS !== 'ios') return;
    if (zoomed.current) return full();
    const w = width / STEP, h = height / STEP;
    ref.current?.scrollResponderZoomTo({ x: Math.min(width - w, Math.max(0, x - w / 2)), y: Math.min(height - h, Math.max(0, y - h / 2)), width: w, height: h, animated: true });
  };

  return (
    <ScrollView
      ref={ref}
      style={{ width, height }}
      contentContainerStyle={{ width, height }}
      maximumZoomScale={MAX}
      minimumZoomScale={1}
      bouncesZoom
      alwaysBounceVertical={false}
      alwaysBounceHorizontal={false}
      centerContent
      showsHorizontalScrollIndicator={false}
      showsVerticalScrollIndicator={false}
      scrollEventThrottle={16}
      onScroll={(e) => report((e.nativeEvent.zoomScale ?? 1) > 1.01)}>
      <Pressable accessible={false} onPress={(e) => {
        const t = Date.now();
        if (t - lastTap.current < DOUBLE_MS) { lastTap.current = 0; zoomAt(e.nativeEvent.locationX, e.nativeEvent.locationY); } else lastTap.current = t;
      }}>
        <Image source={uri} style={{ width, height }} contentFit="contain" accessibilityLabel={label} />
      </Pressable>
    </ScrollView>
  );
}
