// Versioned migrations of the saved state (state.json). Pure: no file access. The store keeps a copy of
// the file as it was before saving the result (storage.saveJsonOnce), so a failed or interrupted migration
// leaves either the old state (and runs again at the next start) or the new one, never half of each.
// Each step keeps ids stable and adds nothing already there: running it twice gives the same result.
import type { BodyEntry, PhotoAsset, PhotoSession } from './types.ts';

export const STATE_VERSION = 2;

/** "file:///…/Documents/beyond/photos/x.jpg" → "photos/x.jpg" (the app folder can move on an update); anything else is kept. */
export function relativePhotoPath(uri: string) {
  const m = /\/beyond\/(photos\/[^/?#]+)$/.exec(uri);
  return m ? m[1] : uri;
}

export type Saved = { version?: number; body?: BodyEntry[]; photoSessions?: PhotoSession[]; photoAssets?: PhotoAsset[] } & Record<string, unknown>;

/**
 * Version 1 → 2: the one photo a body entry could hold becomes a photo session of its own, with what is
 * known (the file, the entry) and nothing guessed: pose unknown, unstandardized, capture time unknown.
 */
function toV2(s: Saved): Saved {
  const sessions = [...(s.photoSessions ?? [])];
  const assets = [...(s.photoAssets ?? [])];
  const body = (s.body ?? []).map((e) => {
    if (!e.photo) {
      if (!('photo' in e)) return e;
      const { photo: _none, ...rest } = e;
      return rest;
    }
    const id = `legacy-${e.id}`;
    if (!assets.some((a) => a.id === id)) assets.push({ id, path: relativePhotoPath(e.photo), sha256: null, width: null, height: null, createdAt: null });
    if (!sessions.some((x) => x.id === id)) {
      sessions.push({
        id, entryId: e.id, protocol: 'unknown', source: 'legacy', capturedAt: null, setup: null,
        views: [{ id: `${id}-v1`, pose: 'unknown', assetId: id, capturedAt: null, standardized: false, mirrored: false, quality: null }],
      });
    }
    const { photo: _moved, ...rest } = e;
    return rest;
  });
  return { ...s, body, photoSessions: sessions, photoAssets: assets, version: 2 };
}

const STEPS: [number, (s: Saved) => Saved][] = [[2, toV2]];

/**
 * Brings a saved state up to STATE_VERSION. A file without a version is version 1. A file written by a
 * newer app is returned untouched (changed: false), so an older build never rewrites data it does not know.
 */
export function migrate<T extends Saved>(saved: T): { state: T & Saved; from: number; changed: boolean } {
  const from = typeof saved.version === 'number' ? saved.version : 1;
  if (from >= STATE_VERSION) return { state: saved, from, changed: false };
  let s: Saved = saved;
  for (const [to, step] of STEPS) if (from < to) s = step(s);
  return { state: s as T, from, changed: true };
}
