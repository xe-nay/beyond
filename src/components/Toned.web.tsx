// The browser's way to Yond's colours: the same matrices as an SVG filter, in plain sRGB like the phone's.
import { useId } from 'react';

import { TONES, type ToneName } from './tones';

export function Toned({ uri, tone }: { uri: string; tone: ToneName }) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const wide = (m: number[]) => [...m.slice(0, 3), 0, m[3], ...m.slice(4, 7), 0, m[7], ...m.slice(8, 11), 0, m[11], 0, 0, 0, 1, 0].join(' ');
  return (
    <svg width="100%" height="100%" style={{ position: 'absolute', inset: 0 }} aria-hidden>
      <filter id={id} x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">{TONES[tone].map((m, i) => <feColorMatrix key={i} type="matrix" values={wide(m)} />)}</filter>
      <image href={uri} width="100%" height="100%" preserveAspectRatio={tone === 'drawing' ? 'xMidYMid meet' : 'xMidYMid slice'} filter={`url(#${id})`} />
    </svg>
  );
}
