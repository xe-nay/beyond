// What is new, told by Yond once and kept in Profile. A release with something to tell changes `id` and the items: three at most.
import type { Pose } from './domain/yond';

export const NEWS: { id: string; items: { pose: Pose; title: string; text: string }[] } = {
  id: '2026-12-yond',
  items: [
    { pose: 'point', title: 'I talk now', text: 'Another weight, more rest, a lighter day: I say it, you answer. Tap my head on the card to ask.' },
    { pose: 'stop', title: 'It hurts', text: 'One button, at the top of every workout. It stops everything else.' },
    { pose: 'crossed', title: 'One machine, one exercise', text: 'Your earlier sets go to the machine they were done on.' },
  ],
};
