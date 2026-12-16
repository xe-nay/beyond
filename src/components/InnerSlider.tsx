// A row of chips or pictures that slides sideways inside a page that changes day when swiped sideways.
// Its touch band reaches well above and below what it shows, so a swipe that starts a little off the
// chips still slides them, and while it slides the page's day swipe stays still.
import type { ReactNode } from 'react';
import { ScrollView } from 'react-native';

import { innerSwipe, releaseInner } from '../swipeGuard';
import { space } from '../theme';

/** Extra touch band above and below, in points (kept out of the layout by equal negative margins). */
const BAND = space.lg;

export function InnerSlider({ children, gap = space.sm, bleed = space.lg }: { children: ReactNode; gap?: number; bleed?: number }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false}
      style={{ marginHorizontal: -bleed, marginVertical: -BAND }}
      contentContainerStyle={{ gap, paddingVertical: BAND }}
      onScrollBeginDrag={() => innerSwipe.set(1)}
      onScrollEndDrag={releaseInner}
      onMomentumScrollEnd={releaseInner}>
      {children}
    </ScrollView>
  );
}
