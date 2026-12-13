// Backups (final specification P6): the manifest, path safety, checksums and the restore preview (NATIVE-03, logic part).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkManifest, makeManifest, restorePreview, verifyFiles } from './backup.ts';
import { STATE_VERSION } from './migrate.ts';

const sha = (c: string) => c.repeat(64);
const state = { version: STATE_VERSION, sessions: [1, 2], body: [1], photoSessions: [1], photoAssets: [{ path: 'photos/a.jpg' }, { path: 'photos/b.jpg' }] };

test('a manifest: format, data version, not encrypted, a checksum per file', () => {
  const m = makeManifest(state, [{ path: 'state.json', sha256: sha('a'), bytes: 10 }, { path: 'photos/a.jpg', sha256: sha('b'), bytes: 20 }], true, '1.0.70', new Date('2030-01-07T10:00:00Z'));
  assert.equal(m.encrypted, false);
  assert.equal(m.stateVersion, STATE_VERSION);
  assert.equal(m.counts.workouts, 2);
  assert.equal(m.counts.photos, 2);
  assert.equal(checkManifest(m).ok, true);
});

test('unsafe or damaged backups are refused with reasons: paths outside the folder, no checksum, newer data, missing state', () => {
  const base = makeManifest(state, [{ path: 'state.json', sha256: sha('a'), bytes: 10 }], false, '1');
  const bad = (files: unknown[], extra: object = {}) => checkManifest({ ...base, files, ...extra });
  for (const p of ['../state.json', '/etc/passwd', 'photos/../../x.jpg', 'photos/a b.jpg', 'Documents/x.json', 'photos/x.png']) {
    const r = bad([{ path: 'state.json', sha256: sha('a'), bytes: 1 }, { path: p, sha256: sha('b'), bytes: 1 }]);
    assert.equal(r.ok, false, p);
  }
  assert.equal(bad([{ path: 'state.json', sha256: 'nope', bytes: 1 }]).ok, false);
  assert.equal(bad([{ path: 'photos/a.jpg', sha256: sha('a'), bytes: 1 }]).ok, false, 'no state.json');
  const newer = bad([{ path: 'state.json', sha256: sha('a'), bytes: 1 }], { stateVersion: STATE_VERSION + 1 });
  assert.equal(newer.ok, false);
  assert.match((newer as { errors: string[] }).errors[0], /newer version/);
  assert.equal(checkManifest({ hello: 1 }).ok, false);
});

test('NATIVE-03 (logic): a changed or missing file stops the restore; the preview counts and lists missing photos', () => {
  const m = makeManifest(state, [{ path: 'state.json', sha256: sha('a'), bytes: 10 }, { path: 'photos/a.jpg', sha256: sha('b'), bytes: 20 }], true, '1');
  assert.deepEqual(verifyFiles(m, { 'state.json': { sha256: sha('a'), bytes: 10 }, 'photos/a.jpg': { sha256: sha('b'), bytes: 20 } }), { ok: true, missing: [], changed: [] });
  assert.deepEqual(verifyFiles(m, { 'state.json': { sha256: sha('c'), bytes: 10 } }), { ok: false, missing: ['photos/a.jpg'], changed: ['state.json'] });
  const p = restorePreview({ sessions: [1, 2, 3] }, { ...state, version: 1 }, m);
  assert.equal(p.current.workouts, 3);
  assert.equal(p.backup.workouts, 2);
  assert.equal(p.photosMissing, 1, 'b.jpg is referred to but not in the backup');
  assert.equal(p.migrateFrom, 1);
  assert.equal(p.bytesNeeded, 30);
});
