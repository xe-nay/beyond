// A picture in Yond's colours: the copy the phone made (modules/toned-image). Until it is there the frame stays black; where it
// cannot be made (no network, no module) the picture shows as it came. In the browser: Toned.web.tsx.
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';

import { tonedCopy, toneImage } from '../../modules/toned-image';
import { toneKey, TONES, type ToneName } from './tones';

export function Toned({ uri, tone }: { uri: string; tone: ToneName }) {
  const key = toneKey(uri, tone);
  const [made, setMade] = useState<{ key: string; file: string } | null>(null);
  const kept = made?.key === key ? made.file : tonedCopy(key) ?? (toneImage ? null : uri);
  useEffect(() => {
    if (kept || !toneImage) return;
    let on = true;
    const show = (file: string) => { if (on) setMade({ key, file }); };
    toneImage(uri, key, TONES[tone]).then(show, () => show(uri));
    return () => { on = false; };
  }, [kept, key, uri, tone]);
  return <Image source={kept ? { uri: kept } : null} contentFit={tone === 'drawing' ? 'contain' : 'cover'} transition={120} style={StyleSheet.absoluteFill} accessible={false} />;
}
