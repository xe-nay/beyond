import Constants from 'expo-constants';
import { useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';

import { PrivacyGate } from '../src/components/PrivacyGate';
import { Button, Card, Row, T, Toggle } from '../src/components/ui';
import { checkManifest, makeManifest, restorePreview, verifyFiles, type Manifest, type RestorePreview } from '../src/domain/backup';
import { pickFolder, readBackup, restorePhoto, saveJson, writeBackup } from '../src/storage';
import { useStore } from '../src/store';
import { colors, space } from '../src/theme';

const stamp = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`;

/**
 * Backup and restore through the Files app: a folder you choose (On My iPhone by default, nothing goes to a
 * cloud unless you pick one). Photos only when you include them. The backup is not encrypted: anyone with the
 * folder can read it. Restoring shows what it holds first, keeps your current data, then replaces everything at once.
 */
export default function Backup() {
  const s = useStore();
  const [photos, setPhotos] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, setPending] = useState<{ preview: RestorePreview; manifest: Manifest; state: Record<string, unknown>; read: NonNullable<Awaited<ReturnType<typeof readBackup>>> } | null>(null);
  const version = Constants.expoConfig?.version ?? 'unknown';

  const backUp = async () => {
    setBusy(true); setMsg(null);
    try {
      const parent = await pickFolder();
      const data = s.snapshot();
      const paths = photos ? s.photoAssets.map((a) => a.path).filter((p) => p.startsWith('photos/')) : [];
      const { files } = await writeBackup(parent, `Beyond Backup ${stamp()}`, JSON.stringify(data), paths, (f) => makeManifest(data, f, photos, version));
      setMsg(`Saved: ${files.length} files${photos ? `, ${files.length - 1} photos` : ', no photos'}. Not encrypted: keep the folder somewhere private.`);
    } catch (e) {
      setMsg(`Not saved: ${String((e as Error)?.message ?? e)}`);
    }
    setBusy(false);
  };

  const choose = async () => {
    setBusy(true); setMsg(null); setPending(null);
    try {
      const dir = await pickFolder();
      const read = await readBackup(dir);
      if (!read) throw new Error('No manifest.json in that folder: choose the "Beyond Backup …" folder itself');
      const m = checkManifest(JSON.parse(read.manifestText));
      if (!m.ok) throw new Error(m.errors.join('; '));
      const checks: Record<string, { sha256: string | null; bytes: number } | undefined> = {};
      for (const f of m.manifest.files) checks[f.path] = await read.check(f.path);
      const v = verifyFiles(m.manifest, checks);
      if (!v.ok) throw new Error(`${v.missing.length ? `Missing: ${v.missing.slice(0, 3).join(', ')}. ` : ''}${v.changed.length ? `Changed or damaged: ${v.changed.slice(0, 3).join(', ')}.` : ''} Nothing was restored.`);
      const state = JSON.parse(read.stateText ?? 'null');
      if (!state || typeof state !== 'object') throw new Error('state.json cannot be read');
      setPending({ preview: restorePreview(s.snapshot(), state, m.manifest), manifest: m.manifest, state, read });
    } catch (e) {
      setMsg(`Cannot restore: ${String((e as Error)?.message ?? e)}`);
    }
    setBusy(false);
  };

  const restore = () => {
    if (!pending) return;
    Alert.alert('Replace everything in Beyond?', `${pending.preview.replaces}`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Restore', style: 'destructive', onPress: async () => {
        let copied = 0;
        try {
          // Checked again now: the folder may have changed since it was chosen.
          const checks: Record<string, { sha256: string | null; bytes: number } | undefined> = {};
          for (const f of pending.manifest.files) checks[f.path] = await pending.read.check(f.path);
          if (!verifyFiles(pending.manifest, checks).ok) throw new Error('The backup folder changed since it was checked.');
          // The current data first, kept beside the app's state file.
          saveJson(`state.before-restore-${stamp().replace(' ', '-')}.json`, s.snapshot());
          for (const f of pending.manifest.files) if (f.path.startsWith('photos/')) { restorePhoto(pending.read.photo(f.path), f.path); copied++; }
          // A rest, cardio run or open workout in progress when the backup was made is long over: not brought back.
          const { rest: _rest, cardioRun: _run, activeSession: _active, ...kept } = pending.state;
          s.replaceAll(kept);
          setPending(null);
          setMsg('Restored. Your previous data was kept as a file beside the app’s data.');
        } catch (e) {
          setMsg(`Not restored: your data is as it was${copied ? `; ${copied} photos already copied are offered back in Body Studio (keep or delete)` : ''}. ${String((e as Error)?.message ?? e)}`);
        }
      } },
    ]);
  };

  return (
    <PrivacyGate>
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: 80 }}>
        <T v="title">Backup and restore</T>
        <Card style={{ gap: space.sm }}>
          <T v="headline">Back up</T>
          <T v="footnote" color={colors.dim}>A folder in the Files app, where you choose (On My iPhone is private to this phone). It holds your data, a list of the files with a checksum each, and your photos only if you include them.</T>
          <Row style={{ justifyContent: 'space-between', minHeight: 44 }}><T v="label">Include progress photos ({s.photoAssets.length})</T><Toggle value={photos} onChange={setPhotos} /></Row>
          <T v="footnote" color={colors.amber}>Not encrypted: anyone who has the folder can read it. A checksum shows a file is intact, not who made it.</T>
          <Button kind="primary" icon="square.and.arrow.down" title={busy ? 'Working…' : 'Back up now'} disabled={busy} onPress={backUp} />
        </Card>
        <Card style={{ gap: space.sm }}>
          <T v="headline">Restore</T>
          <T v="footnote" color={colors.dim}>Choose a “Beyond Backup …” folder. Every file is checked first; you see what it holds before anything changes.</T>
          <Button kind="secondary" icon="folder" title="Choose a backup" disabled={busy} onPress={choose} />
          {pending && (
            <View style={{ gap: 4 }}>
              {Object.keys(pending.preview.backup).map((k) => <Row key={k} style={{ justifyContent: 'space-between' }}><T v="footnote" color={colors.dim}>{k}</T><T v="footnote">{pending.preview.current[k]} now → {pending.preview.backup[k]}</T></Row>)}
              {pending.preview.photosMissing > 0 && <T v="footnote" color={colors.amber}>{pending.preview.photosMissing} photos are referred to but not in the backup: they will show as missing.</T>}
              {pending.preview.migrateFrom !== null && <T v="footnote" color={colors.dim}>Made by an older version (data version {pending.preview.migrateFrom}): brought up to date after restoring.</T>}
              <T v="footnote" color={colors.faint}>{Math.round(pending.preview.bytesNeeded / 1024 / 1024 * 10) / 10} MB</T>
              <Button kind="lime" icon="arrow.counterclockwise" title="Restore this backup" onPress={restore} />
            </View>
          )}
        </Card>
        {msg && <T v="footnote" color={msg.startsWith('Not') || msg.startsWith('Cannot') ? colors.amber : colors.lime}>{msg}</T>}
      </ScrollView>
    </PrivacyGate>
  );
}
