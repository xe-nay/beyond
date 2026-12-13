// Backups (final specification P6, X03): a folder the person saves where they choose (On My iPhone by
// default, through the system picker), holding the state, a manifest with a SHA-256 per file, and, only
// when chosen, the photo originals. Pure: the files are read and written by the backup screen.
// A checksum detects a damaged or changed file; it proves neither who made the file nor that it is secret.
// The backup is NOT encrypted, and is labelled so. Restore: preview first, the current data kept first,
// then everything replaced at once (or nothing).
import { STATE_VERSION } from './migrate.ts';

const BACKUP_FORMAT = 'beyond-backup';
const MAX_FILE = 64 * 1024 * 1024; // a photo or the state: larger is refused
const MAX_TOTAL = 4 * 1024 * 1024 * 1024;
const SAFE_PATH = /^(state\.json|photos\/[A-Za-z0-9_-]{1,80}\.jpg)$/;

export interface ManifestFile { path: string; sha256: string; bytes: number }
export interface Manifest {
  format: typeof BACKUP_FORMAT;
  version: 1;
  createdAt: string;
  appVersion: string;
  stateVersion: number;
  encrypted: false;
  photosIncluded: boolean;
  counts: Record<string, number>;
  files: ManifestFile[];
}

type Counted = { version?: number; sessions?: unknown[]; body?: unknown[]; entries?: unknown[]; checks?: unknown[]; cardio?: unknown[]; supplements?: unknown[]; photoSessions?: unknown[]; photoAssets?: { path: string }[] };

/** What a state holds, for the manifest and the restore preview. */
function countsOf(s: Counted): Record<string, number> {
  return {
    workouts: s.sessions?.length ?? 0, bodyChecks: s.body?.length ?? 0, foodEntries: s.entries?.length ?? 0, checkIns: s.checks?.length ?? 0,
    cardio: s.cardio?.length ?? 0, supplements: s.supplements?.length ?? 0, photoSessions: s.photoSessions?.length ?? 0, photos: s.photoAssets?.length ?? 0,
  };
}

export function makeManifest(state: Counted, files: ManifestFile[], photosIncluded: boolean, appVersion: string, now = new Date()): Manifest {
  return { format: BACKUP_FORMAT, version: 1, createdAt: now.toISOString(), appVersion, stateVersion: STATE_VERSION, encrypted: false, photosIncluded, counts: countsOf(state), files };
}

/** A manifest read from a folder: refused with reasons when it is not one this app can restore safely. */
export function checkManifest(m: unknown): { ok: true; manifest: Manifest } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const x = m as Partial<Manifest> | null;
  if (!x || x.format !== BACKUP_FORMAT || x.version !== 1) return { ok: false, errors: ['Not a Beyond backup (manifest.json missing or of another kind)'] };
  if (typeof x.stateVersion !== 'number') errors.push('The backup does not say which data version it holds');
  else if (x.stateVersion > STATE_VERSION) errors.push(`Made by a newer version of Beyond (data version ${x.stateVersion}): update the app first`);
  if (!Array.isArray(x.files) || !x.files.some((f) => f.path === 'state.json')) errors.push('The backup has no state.json');
  let total = 0;
  const seen = new Set<string>();
  for (const f of x.files ?? []) {
    // Only the two kinds of file the app writes, by relative name: nothing outside the folder, no tricks.
    if (typeof f.path !== 'string' || !SAFE_PATH.test(f.path)) { errors.push(`Refused file name: ${String(f.path).slice(0, 60)}`); continue; }
    if (seen.has(f.path)) errors.push(`Listed twice: ${f.path}`);
    seen.add(f.path);
    if (!/^[0-9a-f]{64}$/.test(f.sha256 ?? '')) errors.push(`No valid checksum: ${f.path}`);
    if (typeof f.bytes !== 'number' || f.bytes < 0 || f.bytes > MAX_FILE) errors.push(`Too large or no size: ${f.path}`);
    total += f.bytes ?? 0;
  }
  if (total > MAX_TOTAL) errors.push('The backup is larger than Beyond restores');
  return errors.length ? { ok: false, errors } : { ok: true, manifest: x as Manifest };
}

/** The files as read now against the manifest: any missing or changed one stops the restore. */
export function verifyFiles(m: Manifest, read: Record<string, { sha256: string | null; bytes: number } | undefined>) {
  const missing: string[] = [], changed: string[] = [];
  for (const f of m.files) {
    const r = read[f.path];
    if (!r || r.sha256 === null) missing.push(f.path);
    else if (r.sha256 !== f.sha256 || r.bytes !== f.bytes) changed.push(f.path);
  }
  return { ok: !missing.length && !changed.length, missing, changed };
}

export interface RestorePreview {
  current: Record<string, number>;
  backup: Record<string, number>;
  /** Photos the backup's data refers to whose files are not in it (left out when made, or lost). */
  photosMissing: number;
  /** The backup's data will be brought up to date after restoring. */
  migrateFrom: number | null;
  bytesNeeded: number;
  replaces: string;
}

export function restorePreview(current: Counted, backup: Counted, m: Manifest): RestorePreview {
  const inBackup = new Set(m.files.map((f) => f.path));
  const photosMissing = (backup.photoAssets ?? []).filter((a) => !a.path.includes(':') && !inBackup.has(a.path)).length;
  const v = typeof (backup as { version?: number }).version === 'number' ? (backup as { version: number }).version : 1;
  return {
    current: countsOf(current), backup: countsOf(backup), photosMissing,
    migrateFrom: v < STATE_VERSION ? v : null,
    bytesNeeded: m.files.reduce((n, f) => n + f.bytes, 0),
    replaces: 'Everything in Beyond now is replaced by the backup. A copy of the current data is kept first, and nothing changes if anything fails.',
  };
}
