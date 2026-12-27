// Last time, right over the wheels: each set of it as a small tile, what was lifted over how hard it was, the one
// to beat now lit; and how what the wheels show compares with it. It only shows; nothing is copied into the set.
// Tapping it turns the card to all of last time's sets.
import { StyleSheet, View } from 'react-native';

import { alpha, colors, type, radius } from '../../theme';
import { Effort } from '../WorkoutCard';
import { Box } from '../Panel';
import { Press, Row, T } from '../ui';

/** A set of last time: "80 × 10" and its reps in reserve. */
export interface LastSet { id: string; text: string; rir: number | null; now: boolean }
export interface LastPart { text: string; /** Now against then, with its unit: "+2.5 kg", "−1 rep"; "=" where it is the same, nothing where the two cannot be compared. */ diff: string }

/** Tiles that fit side by side, and the room their row has on the narrowest iPhone. */
const FIT = 4, ROOM = 313;
/** One size for every tile, so the longest of them ("2×17.5 × 10") still fits beside the others. */
const sizeFor = (sets: LastSet[]) => Math.min(14, ((ROOM - 6 * (sets.length - 1)) / sets.length - 8) / (0.54 * Math.max(...sets.map((x) => x.text.length))));
/** What it shows, for VoiceOver. */
const say = ({ title, note, parts, rirText }: { title: string; note?: string; parts: LastPart[]; rirText: string }) =>
  `${title}: ${note ?? `${parts.map((c) => `${c.text}${c.diff && c.diff !== '=' ? ` (now ${c.diff})` : ''}`).join(' by ')}, reps in reserve ${rirText}`}`;

export function LastTime({ title, sets, parts, rir, rirText, beats, note, small, onPress }: {
  /** "Last time · Set 2 · 16 Dec" */
  title: string; /** "16 Dec", where the title is too long. */ when: string; sets: LastSet[]; parts: LastPart[]; rir: number | null; rirText: string; beats: boolean;
  /** Instead of the numbers when that set was not done then. */
  note?: string; small?: boolean; onPress: () => void;
}) {
  const moved = parts.filter((c) => c.diff && c.diff !== '=');
  const at = sets.findIndex((x) => x.now), from = Math.max(0, Math.min(at - 1, sets.length - FIT)), seen = sets.slice(from, from + FIT);
  const then = <T numberOfLines={1} style={[styles.then, { flexShrink: 1 }]}>{parts.map((c) => c.text).join(' × ')}</T>;
  const now = note ? null : (
    <Row gap={8}>
      {moved.length ? moved.map((c) => <T key={c.diff} style={[styles.diff, { color: c.diff.startsWith('+') ? colors.lime : colors.amber }]}>{c.diff}</T>) : parts.every((c) => c.diff) && <T style={[styles.diff, { color: colors.faint }]}>same</T>}
      {beats && <T style={[styles.diff, { color: colors.lime }]}>▲</T>}
    </Row>
  );
  return (
    <Press onPress={onPress} haptic={false} label={say({ title, note, parts, rirText })}>
      {note || small ? (
        <Row gap={8} style={[styles.strip, { height: 34, alignItems: 'center' }]}>
          <T numberOfLines={1} style={[styles.title, { flex: 1 }]}>{note ? `${title} · ${note}` : title}</T>
          {!note && then}
          {now}
        </Row>
      ) : (
        <View style={[styles.strip, { paddingTop: 8, paddingBottom: 12, gap: 6 }]}>
          <Row gap={8}><T numberOfLines={1} style={[styles.title, { flex: 1 }]}>{title} · RIR {rirText}</T>{now}</Row>
          <Row gap={6}>
            {seen.map((x) => (
              <Box key={x.id} style={[styles.set, x.now && styles.lit]}>
                <T fit style={[styles.did, { fontSize: sizeFor(seen) }, x.now && { color: colors.text, fontWeight: '700' }]}>{x.text}</T>
                <Effort rir={x.rir} color={x.now ? colors.steel : alpha(colors.steel, 0.45)} />
              </Box>
            ))}
          </Row>
        </View>
      )}
    </Press>
  );
}

/** The same down the left side, a line for each set. */
export function LastList({ title, when, sets, parts, rirText, beats, note, room, onPress }: Omit<Parameters<typeof LastTime>[0], 'small'> & { /** Points high it may be. */ room: number }) {
  const moved = parts.filter((c) => c.diff && c.diff !== '='), at = sets.findIndex((x) => x.now), fit = Math.max(1, Math.min(FIT, Math.floor((room - 32) / 31))), tight = room < 63 && !note;
  const from = Math.max(0, Math.min(fit > 1 ? at - 1 : at, sets.length - fit)), seen = note ? [] : sets.slice(from, from + fit);
  // No room for one line: it is on the back of the card.
  if (room < 43) return null;
  return (
    <Press onPress={onPress} haptic={false} label={say({ title, note, parts, rirText })} style={{ width: '52%', paddingHorizontal: 16, paddingBottom: 12, paddingTop: 4, gap: 4 }}>
      {!tight && <Row gap={6} style={{ justifyContent: 'space-between' }}><T numberOfLines={note ? 2 : 1} style={[styles.title, { flexShrink: 1 }]}>{note ? `Last time · ${note}` : `Last · ${when}`}</T>{!note && moved.map((c) => <T key={c.diff} numberOfLines={1} style={[styles.diff, { flexShrink: 0 }, { color: c.diff.startsWith('+') ? colors.lime : colors.amber }]}>{c.diff}</T>)}{beats && <T style={[styles.diff, { color: colors.lime }]}>▲</T>}</Row>}
      {seen.map((x) => (
        <Row key={x.id} gap={8} style={[{ height: 26, borderRadius: radius.md, paddingHorizontal: 8, justifyContent: 'space-between', backgroundColor: alpha('#FFFFFF', 0.045) }, x.now && styles.lit]}>
          <T fit style={[styles.did, { flexShrink: 1 }, x.now && { color: colors.text, fontWeight: '700' }]}>{x.text}</T>{tight ? <T style={styles.title}>Last</T> : <Effort rir={x.rir} color={x.now ? colors.steel : alpha(colors.steel, 0.45)} />}
        </Row>
      ))}
    </Press>
  );
}

const styles = StyleSheet.create({
  set: { height: 36, flexGrow: 1, flexShrink: 1, flexBasis: 60, maxWidth: 108, borderRadius: radius.lg, paddingHorizontal: 4, gap: 4, alignItems: 'center', justifyContent: 'center', backgroundColor: alpha('#FFFFFF', 0.035) },
  lit: { backgroundColor: alpha('#FFFFFF', 0.1), borderWidth: 1, borderColor: alpha('#FFFFFF', 0.22) },
  did: { ...type.num, fontSize: 14, lineHeight: 17, fontWeight: '600', color: colors.dim, letterSpacing: -0.2 },
  strip: { marginHorizontal: 16, borderTopWidth: StyleSheet.hairlineWidth, borderColor: alpha('#FFFFFF', 0.14) },
  title: { ...type.num, fontSize: 12, lineHeight: 15, color: colors.dim },
  then: { ...type.num, fontSize: 16, lineHeight: 20, fontWeight: '700', color: '#DCE2EE', letterSpacing: -0.2 },
  diff: { ...type.num, fontSize: 13, lineHeight: 18, fontWeight: '700' },
});
