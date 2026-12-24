// Typing instead of turning: hold a wheel and this opens on it. The fields of the set side by side, the likely
// values on top, the keys, and the reps in reserve in words. What is typed is on the set at once, so closing
// it loses nothing.
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { SlideInDown, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { alpha, colors, space, type } from '../../theme';
import { Icon } from '../Icon';
import { Button, Press, readTyped, Row, T } from '../ui';

export interface PadField { key: string; name: string; /** As shown when not being typed. */ text: string; quick: { value: number; text: string }[]; decimals?: boolean; on: number | null }

const RIR: [number | null, string][] = [[0, 'nothing left'], [1, '1 more'], [2, '2 more'], [3, '3 more'], [4, '4 more'], [5, '5 or more']];

export function NumberPad({ title, sub, fields, start, rir, unknown, tint, action, onSet, onStep, onRir, onDone, onClose }: {
  title: string; sub: string; fields: PadField[]; start: string; rir: number | null; unknown: boolean; tint: string;
  /** The button at the bottom: "Complete set 2", "Save changes". */
  action: string;
  onSet: (key: string, v: number) => void; onStep: (key: string, dir: 1 | -1) => void; /** Left out where effort is not rated. */ onRir?: (v: number | null, unknown?: boolean) => void; onDone: () => void; onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const [at, setAt] = useState(start);
  const [typed, setTyped] = useState('');
  const field = fields.find((f) => f.key === at);
  const go = (k: string) => { setAt(k); setTyped(''); };
  const order = [...fields.map((f) => f.key), ...(onRir ? ['rir'] : [])];
  const next: string | undefined = order[order.indexOf(at) + 1];
  const type1 = (t: string) => {
    setTyped(t);
    const n = readTyped(t);
    if (n !== null) onSet(at, n);
  };
  const press = (c: string) => {
    if (c === '⌫') return type1((typed || (field?.text ?? '').replace(/[^\d.]/g, '')).slice(0, -1));
    if (c === '−' || c === '+') { setTyped(''); return onStep(at, c === '+' ? 1 : -1); }
    if (c === '.') return typed.includes('.') ? undefined : type1(`${typed || '0'}.`);
    if (typed.replace('.', '').length < 5) type1((typed === '0' ? '' : typed) + c);
  };
  const keys = ['1', '2', '3', '⌫', '4', '5', '6', '−', '7', '8', '9', '+', field?.decimals ? '.' : '', '0', next ? 'next' : ''];
  const cell = (k: string, name: string, text: string) => (
    <Press key={k} haptic={false} onPress={() => go(k)} style={{ flex: 1 }} label={`${name} ${text}`}>
      <View style={[styles.cell, k === at && { borderColor: tint, backgroundColor: alpha(tint, 0.12) }]}>
        <T numberOfLines={1} style={{ fontSize: 11, color: colors.faint, fontWeight: '600' }}>{name}</T>
        <T numberOfLines={1} style={{ ...type.num, fontSize: text.length > 5 ? 18 : 24, fontWeight: '700' }}>{k === at && typed !== '' ? typed : text}</T>
      </View>
    </Press>
  );
  return (
    <View style={[StyleSheet.absoluteFill, { zIndex: 60, justifyContent: 'flex-end' }]} accessibilityViewIsModal>
      <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close the number pad" />
      <Animated.View entering={reduced ? undefined : SlideInDown.duration(260)} style={[styles.pad, { paddingBottom: Math.max(insets.bottom, space.md) }]}>
        <Row>
          <View style={{ flex: 1 }}>
            <T v="headline" numberOfLines={1}>{title}</T>
            <T v="footnote" color={colors.dim} numberOfLines={1}>{sub}</T>
          </View>
          <Press onPress={onClose} label="Close" hitSlop={8} style={styles.x}><Icon name="chevron.down" size={14} color={colors.dim} /></Press>
        </Row>
        <Row gap={6}>
          {fields.map((f) => cell(f.key, f.name, f.text))}
          {onRir && cell('rir', 'RIR', unknown ? '?' : rir === null ? '–' : rir >= 5 ? '5+' : String(rir))}
        </Row>
        {at === 'rir' && onRir ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {RIR.map(([v, words]) => <Rir key={words} on={rir === v} text={v === 5 ? '5+' : String(v)} words={words} tint={tint} label={`${v === 5 ? '5 or more' : v} reps in reserve`} onPress={() => onRir(rir === v ? null : v)} />)}
            <Rir on={unknown && rir === null} text="?" words="not sure" tint={tint} label="Not assessed" onPress={() => onRir(null, !unknown)} />
            <Rir on={rir === null && !unknown} text="–" words="not rated" tint={tint} label="Not rated" onPress={() => onRir(null)} />
          </View>
        ) : field && (
          <>
            <Row gap={6}>
              {field.quick.map((q) => (
                <Press key={q.value} onPress={() => { onSet(at, q.value); if (next) go(next); }} style={{ flex: 1 }} label={`${field.name} ${q.text}`}>
                  <View style={[styles.quick, q.value === field.on && typed === '' && { backgroundColor: alpha(tint, 0.2), borderColor: tint }]}><T numberOfLines={1} style={{ ...type.num, fontSize: 15, fontWeight: '600' }}>{q.text}</T></View>
                </Press>
              ))}
            </Row>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {keys.map((c, i) => (c === '' ? <View key={i} style={{ width: '23.6%' }} /> : (
                <Press key={i} onPress={() => (c === 'next' ? next && go(next) : press(c))} style={{ width: c === 'next' ? '48.8%' : '23.6%' }} label={{ '⌫': 'Delete', '−': 'One step less', '+': 'One step more', next: 'Next number', '.': 'Point' }[c] ?? c}>
                  <View style={[styles.key, !/^[\d.]$/.test(c) && { backgroundColor: colors.surface2 }]}>
                    {c === 'next' ? <Row gap={6}><T v="headline" color={tint}>{next === 'rir' ? 'RIR' : fields.find((f) => f.key === next)?.name}</T><Icon name="chevron.right" size={12} color={tint} /></Row> : <T style={{ ...type.num, fontSize: 24, fontWeight: '500' }}>{c}</T>}
                  </View>
                </Press>
              )))}
            </View>
          </>
        )}
        <Button title={action} icon="checkmark" onPress={onDone} />
      </Animated.View>
    </View>
  );
}

function Rir({ on, text, words, tint, label, onPress }: { on: boolean; text: string; words: string; tint: string; label: string; onPress: () => void }) {
  return (
    <Press onPress={onPress} label={label} style={{ width: '23.6%' }}>
      <View style={[styles.key, { height: 62 }, on && { backgroundColor: tint }]}>
        <T style={{ ...type.num, fontSize: 22, fontWeight: '700', color: on ? colors.black : colors.text }}>{text}</T>
        <T numberOfLines={1} style={{ fontSize: 11, color: on ? colors.black : colors.dim }}>{words}</T>
      </View>
    </Press>
  );
}

const styles = StyleSheet.create({
  pad: { gap: space.sm + 2, padding: space.lg, borderTopLeftRadius: 30, borderTopRightRadius: 30, backgroundColor: '#101318', borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.hairlineStrong, shadowColor: '#000', shadowOpacity: 0.6, shadowRadius: 24, shadowOffset: { width: 0, height: -8 } },
  x: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' },
  cell: { height: 58, borderRadius: 14, borderWidth: 1.5, borderColor: 'transparent', backgroundColor: alpha('#FFFFFF', 0.05), alignItems: 'center', justifyContent: 'center' },
  quick: { height: 36, borderRadius: 18, borderWidth: 1, borderColor: colors.hairline, alignItems: 'center', justifyContent: 'center' },
  key: { height: 50, borderRadius: 14, backgroundColor: alpha('#FFFFFF', 0.08), alignItems: 'center', justifyContent: 'center' },
});
