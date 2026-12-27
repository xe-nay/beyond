import { ATTACHMENTS } from '../src/domain/attachments';
import * as Clipboard from 'expo-clipboard';
import * as DocumentPicker from 'expo-document-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { exercises } from '../src/catalog';
import { Icon } from '../src/components/Icon';
import { Button, Card, Press, Row, Segmented, T, Toggle } from '../src/components/ui';
import { sessionLeft } from '../src/domain/calc';
import { daysBetween } from '../src/domain/dates';
import type { Session } from '../src/domain/types';
import { applyChoices, keepLogs, logsAtRisk, needsChoice, parseTrainingFile, type Choice, type ImportResult, type ImportRow } from '../src/domain/importer';
import { askKeepLogs, confirmRemove } from '../src/confirm';
import { readPatch, type PatchPreview } from '../src/domain/planV2';
import { syntheticPlan } from '../src/domain/syntheticPlan';
import { IMPORT_GUIDE } from '../src/importGuide';
import { readUri } from '../src/storage';
import { today, useStore } from '../src/store';
import { alpha, colors, plural, space, radius } from '../src/theme';

/** One dated file for plans and history: past entries with results become history, the rest the plan. */
// Ends the copied exercise list: the attachments lat pulldowns and seated cable rows can name.
const ATTACHMENT_NOTE = `Lat pulldowns and seated cable rows can name the cable attachment with "attachment": ${ATTACHMENTS.map((a) => `${a.id} (${a.name.toLowerCase()})`).join(', ')}.`;

export default function Import() {
  const router = useRouter();
  // Opened from a beyond:// link there is no screen behind it: go to Today instead of staying here.
  const leave = () => (router.canGoBack() ? router.back() : router.replace('/today'));
  const s = useStore();
  // A plan shared as a link (beyond://import?text=…) opens here ready to review.
  // beyond://import?example=techniques opens the built-in sample plan that uses every technique, dated
  // from today (a whole plan is too long for a link: iOS cuts it).
  const { text: shared, example } = useLocalSearchParams<{ text?: string; example?: string }>();
  const linked = example === 'techniques' ? JSON.stringify(syntheticPlan(today())) : shared;
  // A linked patch opens in the patch preview; anything else is read as a plan or history file.
  const linkedPatch = !!linked && /"format"\s*:\s*"beyond-training-patch"/.test(linked);
  const [result, setResult] = useState<ImportResult | null>(() => (linked && !linkedPatch ? parseTrainingFile(linked, exercises, { sessions: s.sessions, cardio: s.cardio, planFiles: s.planFiles }) : null));
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  const [mode, setMode] = useState<'keep' | 'replace'>('keep');
  // Clashes: settled all at once, or day by day (with a jump to each one).
  const [how, setHow] = useState<'all' | 'each'>('all');
  const [onlyClashes, setOnlyClashes] = useState(false);
  const scroll = useRef<ScrollView>(null);
  // Where the list sits in the page: the result block, then the list within it.
  const blockY = useRef(0);
  const listY = useRef(0);
  const rowY = useRef<Record<string, number>>({});
  const [at, setAt] = useState(-1);
  const [copied, setCopied] = useState<'guide' | 'names' | number | null>(null);

  // A patch (changes to a plan already imported): previewed here, applied only on approval.
  const [patch, setPatch] = useState<PatchPreview | null>(() => (linked && linkedPatch ? readPatch(linked, exercises, { sessions: s.sessions, planFiles: s.planFiles }) : null));
  const read = (text: string) => {
    setPatch(null);
    if (/"format"\s*:\s*"beyond-training-patch"/.test(text)) {
      setResult(null);
      setPatch(readPatch(text, exercises, { sessions: s.sessions, planFiles: s.planFiles }));
      return;
    }
    setChoices({});
    setHow('all');
    setOnlyClashes(false);
    setAt(-1);
    const r = parseTrainingFile(text, exercises, { sessions: s.sessions, cardio: s.cardio, planFiles: s.planFiles });
    // A new version of a file imported before (its entries are already in the app) replaces its period;
    // anything else keeps what is there unless chosen otherwise.
    setMode(!r.errors.length && r.rows.some((x) => x.status !== 'new') ? 'replace' : 'keep');
    setResult(r);
  };
  // A new link while this screen is already open (another plan shared to Beyond): read it too. The first
  // link is read when the screen opens (the state above).
  const lastLinked = useRef(linked);
  useEffect(() => {
    if (!linked || linked === lastLinked.current) return;
    lastLinked.current = linked;
    read(linked);
  }, [linked]); // eslint-disable-line react-hooks/exhaustive-deps -- read only on a new link
  const pick = async () => {
    const r = await DocumentPicker.getDocumentAsync({ type: ['application/json', 'text/plain', '*/*'], copyToCacheDirectory: true });
    if (!r.canceled) read(await readUri(r.assets[0].uri));
  };
  const paste = async () => read(await Clipboard.getStringAsync());
  const copy = async (what: 'guide' | 'names') => {
    await Clipboard.setStringAsync(what === 'guide' ? IMPORT_GUIDE : `${exercises.map((e) => e.name).join('\n')}\n\n${ATTACHMENT_NOTE}\n\nCounted in time, not in reps (give seconds):\n${exercises.filter((e) => e.timed).map((e) => e.name).join('\n')}`);
    setCopied(what);
  };
  // The guide ends with "from what I tell you below, write the file:", so a request goes right after it.
  const copyAsk = async (i: number) => {
    await Clipboard.setStringAsync(`${IMPORT_GUIDE}\n${ASKS[i].text}\n`);
    setCopied(i);
  };

  const plan = result && !result.errors.length ? applyChoices(result, choices, mode) : null;
  // Logged workouts this import would overwrite or remove: each is asked about before anything changes.
  const atRisk = plan ? logsAtRisk(plan, { sessions: s.sessions, cardio: s.cardio }) : [];
  const apply = async () => {
    if (!plan) return;
    const keep = atRisk.length ? await askKeepLogs(atRisk) : [];
    if (keep === null) return;
    const go = keepLogs(plan, keep, { sessions: s.sessions, cardio: s.cardio });
    s.importData(go.sessions, go.cardio, go.remove, go.rest, result?.source);
    leave();
  };
  const count = plan ? plan.sessions.length + plan.cardio.length : 0;
  const conflicts = mode === 'keep' ? result?.rows.filter(needsChoice) ?? [] : [];
  const period = result?.period;
  const days = period ? daysBetween(period.from, period.until) + 1 : 0;
  const nice = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  const removing = result?.plannedInPeriod ?? [];
  // A day imported before can only be kept or replaced, so "both" updates it.
  // A rest day cannot sit next to a workout, so "both" keeps the workout.
  const fit = (r: ImportRow, c: Choice): Choice => (c !== 'both' ? c : r.type === 'rest' ? 'mine' : r.status === 'changed' ? 'import' : c);
  /** Scrolls to the clash after the one last shown (wraps to the first). */
  const nextClash = () => {
    if (!conflicts.length) return;
    const i = (at + 1) % conflicts.length;
    setAt(i);
    const y = rowY.current[conflicts[i].id];
    if (y !== undefined) scroll.current?.scrollTo({ y: Math.max(0, blockY.current + listY.current + y - 120), animated: true });
  };
  const chooseAll = (c: Choice) => setChoices(Object.fromEntries(conflicts.map((r) => [r.id, fit(r, c)])));
  const picked = conflicts.map((r) => choices[r.id] ?? 'mine');
  const all = (['mine', 'import', 'both'] as Choice[]).find((c) => conflicts.length && conflicts.every((r, i) => picked[i] === fit(r, c)));

  return (
    <ScrollView ref={scroll} contentContainerStyle={{ padding: space.xl, gap: space.lg }} keyboardShouldPersistTaps="handled">
      <T v="title">Import training</T>
      <T v="label" color={colors.dim}>Plans and past workouts from one JSON file or a reply copied from an AI chat. Nothing you logged is replaced without asking you first.</T>
      {/* What the last import replaced that held logs: one tap puts it back. */}
      {s.importUndo && (s.importUndo.sessions.length + s.importUndo.cardio.length) > 0 && (
        <Card style={{ gap: space.sm, borderColor: alpha(colors.amber, 0.5) }}>
          <T v="headline">Logs the last import replaced</T>
          <T v="footnote" color={colors.dim}>{[...s.importUndo.sessions.map((x) => `${x.name} (${nice(x.date)})`), ...s.importUndo.cardio.map((x) => `${x.name ?? x.activity} (${nice(x.date)})`)].join(' · ')}</T>
          <Button small kind="secondary" icon="arrow.uturn.backward" title="Bring them back" onPress={() => confirmRemove('Bring back these logs?', 'They take the place of what the import put on those days.', 'Bring back', () => s.undoImport())} />
        </Card>
      )}
      <Row gap={space.sm}>
        <Button icon="doc.on.clipboard" title="Paste" kind={result ? 'secondary' : 'primary'} onPress={paste} style={{ flex: 1 }} />
        <Button icon="doc.badge.plus" title="File" kind="secondary" onPress={pick} style={{ flex: 1 }} />
      </Row>

      {patch && (
        <Animated.View entering={FadeIn.duration(200)} style={{ gap: space.md }}>
          {patch.errors.length ? (
            <Card style={{ borderColor: colors.amber }}>
              <Row><Icon name="exclamationmark.triangle.fill" color={colors.amber} size={18} /><T v="headline">Patch not applied</T></Row>
              {patch.errors.slice(0, 8).map((e, i) => <T key={i} v="label" color={colors.dim}>{e}</T>)}
              <T v="footnote" color={colors.faint}>Nothing changed. Paste these lines back to the AI to get a corrected patch.</T>
            </Card>
          ) : (
            <>
              <Card style={{ gap: space.sm }}>
                <T v="caption" color={colors.faint}>Patch · {s.planFiles[patch.programId]?.name ?? patch.programId}</T>
                <T v="title3">Revision {patch.from} → {patch.to}</T>
                <T v="footnote" color={colors.dim}>Only workouts not started change. Logged history and weights per exercise stay as they are.</T>
              </Card>
              <Card style={{ padding: 0, gap: 0 }}>
                {patch.changes.map((c, i) => (
                  <View key={i} style={{ padding: space.md, gap: 2, borderTopWidth: i ? StyleSheet.hairlineWidth : 0, borderColor: colors.hairline }}>
                    <T v="caption" color={colors.faint}>{nice(c.date)}</T>
                    <T v="headline">{c.title}</T>
                    <T v="footnote" color={colors.dim}>{c.detail}</T>
                  </View>
                ))}
              </Card>
              <Button kind="lime" icon="checkmark" title={`Apply ${plural(patch.changes.length, 'change')}`} onPress={() => { const why = s.applyPatch(patch); if (why) Alert.alert('Not applied', why); else leave(); }} />
            </>
          )}
        </Animated.View>
      )}

      {result && (
        <Animated.View entering={FadeIn.duration(200)} style={{ gap: space.md }} onLayout={(e) => { blockY.current = e.nativeEvent.layout.y; }}>
          {result.errors.length > 0 ? (
            <Card style={{ borderColor: colors.amber }}>
              <Row><Icon name="exclamationmark.triangle.fill" color={colors.amber} size={18} /><T v="headline">Nothing imported</T></Row>
              {result.errors.slice(0, 8).map((e, i) => <T key={i} v="label" color={colors.dim}>{e}</T>)}
            </Card>
          ) : (
            <>
              {period && (
                <Card style={{ gap: space.md }}>
                  <View style={{ gap: 2 }}>
                    <T v="caption" color={colors.faint}>This file covers{result.source?.version === 2 ? ` · plan v2 · revision ${result.source.revision}${s.planFiles[result.source.id] ? ` (you have ${s.planFiles[result.source.id].revision})` : ''}` : ''}</T>
                    <T v="title3">{nice(period.from)} – {nice(period.until)} <T v="footnote" color={colors.dim}>· {plural(days, 'day')}</T></T>
                  </View>
                  <Segmented<'keep' | 'replace'>
                    value={mode}
                    onChange={setMode}
                    options={[{ value: 'replace', label: 'Replace this period' }, { value: 'keep', label: 'Keep what is there' }]}
                  />
                  <T v="footnote" color={colors.dim}>
                    {mode === 'replace'
                      ? `Everything planned between these dates is removed${removing.length ? ` (${plural(removing.length, 'planned session')})` : ''} and the file's plan goes in. Days with nothing in the file become rest days.${atRisk.length ? '' : result.doneInPeriod ? ` Your ${plural(result.doneInPeriod, 'logged session')} ${result.doneInPeriod === 1 ? 'stays' : 'stay'}.` : ' Logged workouts always stay.'}`
                      : 'Your plans stay. Where a day already has something, choose below: yours, the import, or both.'}
                  </T>
                  {mode === 'replace' && plan?.rest.days.length ? <T v="footnote" color={colors.cyan}>{plural(plan.rest.days.length, 'rest day')} in this period</T> : null}
                  {atRisk.length > 0 && (
                    <Row gap={space.sm} style={{ alignItems: 'flex-start' }}>
                      <Icon name="exclamationmark.triangle.fill" size={14} color={colors.amber} />
                      <T v="footnote" color={colors.amber} style={{ flex: 1 }}>
                        {atRisk.map((x) => `${x.name} (${nice(x.date)})`).join(', ')} {atRisk.length === 1 ? 'has' : 'have'} your logs and the file would replace {atRisk.length === 1 ? 'it' : 'them'}. You choose for each before anything changes.
                      </T>
                    </Row>
                  )}
                </Card>
              )}
              {conflicts.length > 0 && (
                <Card style={{ gap: space.md, borderColor: alpha(colors.amber, 0.5) }}>
                  <Row>
                    <Icon name="exclamationmark.triangle.fill" size={16} color={colors.amber} />
                    <View style={{ flex: 1 }}>
                      <T v="headline">{plural(conflicts.length, 'day')} clash with what you have</T>
                      <T v="footnote" color={colors.dim}>Yours stays unless you change it.</T>
                    </View>
                  </Row>
                  <Segmented<'all' | 'each'> value={how} onChange={setHow} options={[{ value: 'all', label: 'All at once' }, { value: 'each', label: 'Day by day' }]} />
                  {how === 'all' ? (
                    <View style={{ gap: 6 }}>
                      <Segmented<Choice | 'mixed'>
                        value={all ?? 'mixed'}
                        onChange={(c) => c !== 'mixed' && chooseAll(c)}
                        options={[{ value: 'mine', label: 'All mine' }, { value: 'import', label: 'All import' }, { value: 'both', label: 'All both' }]}
                      />
                      <T v="footnote" color={colors.faint}>
                        {all === 'mine' || !all ? 'Mine: the import skips these days.' : all === 'import' ? 'Import: the file replaces what these days had.' : 'Both: the day keeps yours and adds the import.'}
                        {all === 'both' && conflicts.some((r) => r.status === 'changed') ? ' Entries imported before are updated, not doubled.' : ''}
                      </T>
                    </View>
                  ) : (
                    <View style={{ gap: space.sm }}>
                      <Row gap={space.sm}>
                        <Button small icon="arrow.down.circle" title={at < 0 ? 'Go to the first clash' : `Next clash · ${at + 1}/${conflicts.length}`} onPress={nextClash} style={{ flex: 1 }} />
                      </Row>
                      <Row style={{ justifyContent: 'space-between' }}>
                        <T v="callout">Show only clashing days</T>
                        <Toggle value={onlyClashes} onChange={setOnlyClashes} />
                      </Row>
                      <T v="footnote" color={colors.faint}>Clashing days are marked in amber below, each with Mine, Import or Both.</T>
                    </View>
                  )}
                </Card>
              )}
              <View onLayout={(e) => { listY.current = e.nativeEvent.layout.y; }}>
              <Card style={{ padding: 0, gap: 0 }}>
                {result.rows.filter((r) => !(onlyClashes && how === 'each') || needsChoice(r)).map((r, i) => (
                  <View key={r.id} onLayout={(e) => { rowY.current[r.id] = e.nativeEvent.layout.y; }}>
                    <Entry row={r} plan={result.sessions.find((x) => x.id === r.id)} first={i === 0} ask={mode === 'keep' && how === 'each'} clash={mode === 'keep' && needsChoice(r)} current={at >= 0 && conflicts[at]?.id === r.id}
                      choice={choices[r.id] ?? 'mine'} onChoose={(c) => setChoices({ ...choices, [r.id]: c })} />
                  </View>
                ))}
              </Card>
              </View>
              <Button
                kind="lime" icon="checkmark" disabled={!count && !plan?.rest.days.length}
                title={mode === 'replace' ? `Replace with ${plural(count, 'session')}` : count ? `Import ${plural(count, 'entry', 'entries')}` : plan?.rest.days.length ? `Add ${plural(plan.rest.days.length, 'rest day')}` : 'Nothing new'}
                onPress={apply}
              />
            </>
          )}
        </Animated.View>
      )}

      <Card style={{ gap: space.md }}>
        <Row><Icon name="wand.and.stars" size={18} color={colors.cyan} /><T v="headline">Write it with an AI chat</T></Row>
        <T v="label" color={colors.dim}>Copy the guide into any AI chat, then describe your plan or past workouts with their dates. Copy the reply and tap Paste.</T>
        <Button icon={copied === 'guide' ? 'checkmark' : 'square.on.square'} kind="secondary" title={copied === 'guide' ? 'Guide copied' : 'Copy the guide'} onPress={() => copy('guide')} />
        <Button icon="curlybraces" kind="ghost" title="Send your training to the AI" onPress={() => router.push('/coach-export')} />
        <Button icon="doc.badge.plus" kind="ghost" title="Read a decision from the AI" onPress={() => router.push('/decision')} />
        <Button icon={copied === 'names' ? 'checkmark' : 'list.bullet'} kind="ghost" title={copied === 'names' ? `${exercises.length} names copied` : 'Copy exercise names'} onPress={() => copy('names')} />
        <View style={{ gap: space.sm }}>
          <T v="caption" color={colors.faint}>Or start from an example · copies the guide with it</T>
          {ASKS.map((a, i) => (
            <Press key={a.title} onPress={() => copyAsk(i)} label={`Copy the guide with: ${a.text}`} style={{ borderRadius: radius.md, borderWidth: 1, borderColor: copied === i ? alpha(colors.cyan, 0.5) : colors.hairline, padding: space.md, gap: 4 }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <T v="headline">{a.title}</T>
                <Icon name={copied === i ? 'checkmark' : 'square.on.square'} size={14} color={copied === i ? colors.cyan : colors.faint} />
              </Row>
              <T v="footnote" color={colors.dim}>{a.text}</T>
            </Press>
          ))}
          <T v="footnote" color={colors.faint}>Paste it in the AI chat, change the words to your own session, send, then copy the reply and tap Paste.</T>
        </View>
      </Card>
    </ScrollView>
  );
}

/** Requests to start from, written the way a person would ask; each one is copied after the guide. */
const ASKS = [
  { title: 'Treadmill, two hills', text: 'Tomorrow on the treadmill: 5 min easy walk at 1% incline, then 10 min at 6% incline and 10 min at 10% incline, both at 5.5 km/h, then 5 min cool-down.' },
  { title: 'Incline pyramid', text: 'Saturday, treadmill incline pyramid: 2-4-6-8-10-8-6-4-2% incline, 2 minutes each, walking at 5.5 km/h, with 5 min warm-up and cool-down.' },
  { title: 'StepMill ladder', text: 'Sunday, StepMill: 4 minutes each at level 6, 8 and 10, twice through with 2 easy minutes between, 3 min warm-up and cool-down.' },
  { title: 'Week of cardio', text: 'Plan next week (Monday to Sunday): a treadmill walk with two hills, an indoor bike session with climbs, a progression run outdoors and rest days in between.' },
];

const DECISION: Record<Choice, string> = { mine: 'Keeping yours', import: 'Using the import', both: 'Keeping both' };
const REST_DECISION: Record<Choice, string> = { mine: 'Keeping the workout', import: 'Rest day', both: 'Keeping the workout' };

function Entry({ row: r, plan, first, choice, onChoose, ask: asking, clash, current }: { row: ImportRow; plan?: Session; first: boolean; choice: Choice; onChoose: (c: Choice) => void; ask: boolean; clash?: boolean; current?: boolean }) {
  const ask = asking && needsChoice(r);
  // A planned workout's size and time: working sets, chained steps apart, and a time range (each set
  // about 45 s plus its rest, warm-ups 90 s; ±15% for setup and moving between stations).
  const size = plan && !plan.finishedAt && plan.plan.length ? (() => {
    const sets = plan.plan.reduce((n, p) => n + p.sets, 0);
    const ext = plan.plan.reduce((n, p) => n + (p.setPlan ? p.setPlan.reduce((m, t) => m + (t.extensions?.length ?? 0), 0) : p.technique ? p.technique.count * (p.technique.on === 'all' ? p.sets : 1) : 0), 0);
    const min = sessionLeft(plan.plan, []) / 60;
    return `${plan.plan.length} exercises · ${sets} sets${ext ? ` + ${ext} chained step${ext === 1 ? '' : 's'}` : ''} · ≈${Math.round(min * 0.85)}–${Math.round(min * 1.15)} min`;
  })() : null;
  return (
    <View style={{
      padding: space.md, gap: space.sm, borderTopWidth: first ? 0 : 0.5, borderTopColor: colors.hairline,
      borderLeftWidth: clash ? 3 : 0, borderLeftColor: colors.amber, backgroundColor: current ? alpha(colors.amber, 0.08) : clash ? alpha(colors.amber, 0.03) : 'transparent',
    }}>
      <Row>
        <Icon name={r.type === 'rest' ? 'bed.double.fill' : r.type === 'cardio' ? 'figure.run' : 'dumbbell.fill'} size={16} color={r.type === 'rest' ? colors.dim : r.kind === 'history' ? colors.lime : colors.cyan} />
        <View style={{ flex: 1 }}>
          <T v="headline" numberOfLines={1}>{r.name}</T>
          <T v="footnote" color={colors.dim}>{r.date} · {r.type === 'rest' ? 'Rest day' : r.kind === 'history' ? 'History' : 'Planned'}</T>
          {size && <T v="footnote" color={colors.faint}>{size}</T>}
        </View>
        {r.status === 'same' && <T v="footnote" color={colors.faint}>Already in</T>}
        {clash && !ask && <T v="footnote" color={colors.amber}>{(r.type === 'rest' ? REST_DECISION : DECISION)[choice]}</T>}
      </Row>
      {ask && (
        <>
          <T v="footnote" color={colors.amber}>
            {r.type === 'rest' ? `Planned in the app: ${r.clashes.map((c) => c.name).join(', ')}. "Rest day" removes it.` : r.status === 'changed' ? 'Imported before with different data' : `In the app: ${r.clashes.map((c) => c.name).join(', ')}`}
          </T>
          <Segmented<Choice>
            value={choice}
            onChange={onChoose}
            options={r.type === 'rest'
              ? [{ value: 'mine', label: 'Keep workout' }, { value: 'import', label: 'Rest day' }]
              : r.status === 'changed'
              ? [{ value: 'mine', label: 'Keep mine' }, { value: 'import', label: 'Use import' }]
              : [{ value: 'mine', label: 'Mine' }, { value: 'import', label: 'Import' }, { value: 'both', label: 'Both' }]}
          />
        </>
      )}
    </View>
  );
}
