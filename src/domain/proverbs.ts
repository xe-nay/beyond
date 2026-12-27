// Yond's proverbs: once in a while, when an exercise is done and the rest begins, he says one line about life,
// love or a decision. Written for Beyond. Nothing is kept: what he says follows from how many workouts there are
// and which exercise of this one was just finished, so the same workout reopened says the same thing.
type About = 'life' | 'love' | 'decision';
export interface Proverb { about: About; text: string }

const say = (about: About, ...lines: string[]): Proverb[] => lines.map((text) => ({ about, text }));
export const PROVERBS: Proverb[] = [
  ...say('life',
    'What you do with no witness is who you are.',
    'Carry it well and nobody knows the weight.',
    'Storms never asked if the mountain was ready.',
    'Envy watches. You lift.',
    'Boring days build dangerous people.',
    'Comfort is the heaviest thing you will ever carry.',
    'The past is a weight you are allowed to re-rack.',
    'Lose the crowd. Keep the path.',
    'Stand still long enough and the noise gets tired.',
    'Let them wonder how. Never explain when.',
    'You are as old as your last brave thing.',
    'Nobody claps in the dark. Work there anyway.',
    'What broke you is now part of the frame.',
    'Be hard to impress and easy to respect.',
    'Peace is expensive. Pay it.',
    'Calm is not quiet. Calm is loaded.'),
  ...say('love',
    'Who loves you never needs you smaller.',
    'Choose the one you can be silent with.',
    'Do not chase. Build. The right one keeps pace.',
    'Say it while they can still hear it.',
    'If peace left when they came in, look at the door.',
    'Jealousy is fear wearing your face.',
    'Give your time before your words.',
    'A heart is not weak because it was open.',
    'Forgive. Then lock the gate.',
    'The right one will not ask you to shrink your fire.',
    'Protect what you love quietly.',
    'If you have to beg for it, it is not love.',
    'Love someone like you train: on the bad days too.',
    'Love is the rep you do when nobody counts.',
    'Be the place someone gets to put the armour down.',
    'Miss them. Do not go back for the pain.'),
  ...say('decision',
    'Decide once. Then stop asking.',
    'If it needs convincing, it is a no.',
    'Half a decision costs double.',
    'You do not need a sign. You need a date.',
    'Never decide tired. Never decide to be liked.',
    'Both roads scare you? Take the one you would tell stories about.',
    'Doubt can walk beside you. Never in front.',
    'Choose the hard thing early. It goes quiet after.',
    'When it is clear, move. When it is not, wait. Never beg.',
    'Say no once. Say it well.',
    'Regret weighs more than any plate.',
    'The door you fear is usually yours.',
    'Ask the you who has to live with it.',
    'Nobody misses a door they closed on purpose.',
    'A slow yes is a no with manners.',
    'Burn the list. Keep one thing.'),
];

/** At most this many in one workout. */
const MOST = 3;
/** A fixed shuffle: 48 lines, a step of 23 meets each of them once before any comes back, and changes subject on the way. */
const STEP = 23;
/** Whether he speaks after the `k`th finished exercise (from 1) of workout number `n`: after the first one always, then about every second time. */
const speaks = (n: number, k: number) => k === 1 || (n + k) % 2 === 0;

/** What Yond says now that `done` exercises of this workout are finished, or nothing. `workouts`: how many were finished before this one. */
export function proverbAfter(workouts: number, done: number): Proverb | null {
  if (done < 1 || !speaks(workouts, done)) return null;
  let before = 0;
  for (let k = 1; k < done; k++) if (speaks(workouts, k)) before++;
  return before < MOST ? PROVERBS[((workouts * MOST + before) * STEP) % PROVERBS.length] : null;
}
