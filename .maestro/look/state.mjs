// A state for the simulator, written straight into the app's folder: node state.mjs <the app's data folder>
// A workout whose exercises each show another drawing, and two drawn "photos" to compare.
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const data = process.argv[2], here = dirname(fileURLToPath(import.meta.url));
const day = (d) => new Date(Date.now() + d * 864e5).toISOString(), date = (d) => day(d).slice(0, 10);
const plan = [['archer-pull-ups', 7.5], ['archer-push-ups', 5], ['bodyweight-squat', 10], ['push-up', 12.5], ['plank', 5], ['incline-db-curl', 80], ['bench-press', 220], ['barbell-curl', 60], ['seated-cable-row', 45], ['assisted-pull-ups', -20]]
  .map(([exerciseId, loadKg]) => ({ exerciseId, sets: 3, minReps: 8, maxReps: 12, rir: 2, restSeconds: 120, loadKg }));
const photo = (id, d) => ({
  asset: { id, path: `photos/${id}.jpg`, sha256: null, width: 900, height: 1200, createdAt: day(d) },
  session: { id: `s-${id}`, entryId: `e-${id}`, protocol: 'relaxed-v1', source: 'import', capturedAt: day(d), setup: null, views: [{ id: `v-${id}`, assetId: id, pose: 'front-relaxed', capturedAt: day(d), quality: null, standardized: false, mirrored: false }] },
  entry: { id: `e-${id}`, date: date(d), weightKg: 84.7 },
});
const a = photo('a', -30), b = photo('b', -1);
const state = {
  version: 2, profile: { name: 'Test', onboarded: true, unit: 'kg' }, body: [a.entry, b.entry], photoAssets: [a.asset, b.asset], photoSessions: [a.session, b.session], bodyPrefs: { hideFace: false, lock: false },
  sessions: [{ id: 'now', date: date(0), programId: null, dayId: null, name: 'Every drawing', startedAt: day(-0.004), finishedAt: null, plan, sets: [], notes: '' }], activeSession: 'now',
};
const docs = join(data, 'Documents/beyond'), photos = join(data, 'Library/Application Support/beyond/photos');
for (const d of [docs, photos]) mkdirSync(d, { recursive: true });
writeFileSync(join(docs, 'state.json'), JSON.stringify(state));
for (const x of ['a', 'b']) copyFileSync(join(here, `${x}.jpg`), join(photos, `${x}.jpg`));
