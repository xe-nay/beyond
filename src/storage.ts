// On-device JSON storage in the app's documents folder. Writes go to a temp file first so a crash
// mid-write never loses the previous state.
import { Directory, File, Paths } from 'expo-file-system';

import { bodyCamera } from '../modules/body-camera';

const root = new Directory(Paths.document, 'beyond');
// Body photos live outside Documents (the Files app shows Documents, and iCloud backs it up):
// Library/Application Support/beyond, excluded from backup, each photo readable only while the phone is
// unlocked (iOS complete file protection, set by the body-camera module on the iPhone).
const docUri = (Paths.document as unknown as { uri?: string }).uri ?? String(Paths.document);
const privateRoot = /\/Documents\/?$/.test(docUri)
  ? new Directory(new Directory(docUri.replace(/Documents\/?$/, 'Library')), 'Application Support', 'beyond')
  : new Directory(root, 'private');
export const photosDir = new Directory(privateRoot, 'photos');
// Photos being taken or imported wait here until their session is saved (then moved next to the others).
const stagingDir = new Directory(photosDir, 'staging');
// Where photos were kept before (Documents/beyond/photos): moved once by movePhotosToPrivate.
const legacyPhotos = new Directory(root, 'photos');

let protectedOnce = false;
function ensure() {
  for (const d of [root, privateRoot, photosDir, stagingDir]) if (!d.exists) d.create({ intermediates: true, idempotent: true });
  if (!protectedOnce) {
    protectedOnce = true;
    bodyCamera.protect(privateRoot.uri, false).catch(() => {});
  }
}

function read<T>(file: File): T | null {
  if (!file.exists) return null;
  try {
    return JSON.parse(file.textSync()) as T;
  } catch {
    return null;
  }
}

export function loadJson<T>(name: string): T | null {
  ensure();
  return read<T>(new File(root, name)) ?? read<T>(new File(root, `${name}.tmp`));
}

export function saveJson(name: string, value: unknown) {
  ensure();
  const temp = new File(root, `${name}.tmp`);
  temp.create({ overwrite: true });
  temp.write(JSON.stringify(value));
  const target = new File(root, name);
  if (target.exists) target.delete();
  temp.copySync(target);
}

/** Writes a value under a name only when nothing is there yet (the copy kept before a migration). */
export function saveJsonOnce(name: string, value: unknown) {
  ensure();
  if (new File(root, name).exists) return;
  saveJson(name, value);
}

/** A photo's file from its stored path: relative to the private photo folder's parent, or an absolute URI as kept. */
const photoFile = (path: string) => (/^[a-z]+:/i.test(path) ? new File(path) : new File(privateRoot, path));
export const photoUri = (path: string) => photoFile(path).uri;
export const photoExists = (path: string) => photoFile(path).exists;

/**
 * Puts a taken or picked photo into the staging folder. A file the app made itself (the camera's temporary
 * JPEG) is moved; a picked one is copied (the picker's file is not ours).
 */
export function stagePhoto(uri: string, id: string, move = false) {
  ensure();
  const dest = new File(stagingDir, `${id}.jpg`);
  if (dest.exists) dest.delete();
  const from = new File(uri);
  if (move) from.moveSync(dest);
  else from.copySync(dest);
  return dest.uri;
}

/**
 * Moves a staged photo into private storage and returns its stored path ("photos/<id>.jpg"). Called before
 * the session that refers to it is saved, so a saved session never points at a missing file.
 */
export function commitPhoto(id: string) {
  ensure();
  const staged = new File(stagingDir, `${id}.jpg`);
  const dest = new File(photosDir, `${id}.jpg`);
  if (!dest.exists) {
    if (!staged.exists) throw new Error(`Photo ${id} is not staged`);
    staged.moveSync(dest);
  } else if (staged.exists) staged.delete();
  bodyCamera.protect(dest.uri, true).catch(() => {});
  return `photos/${id}.jpg`;
}

/** Puts a committed photo back into staging (a save that failed after it): nothing taken is lost, a retry works. */
export function uncommitPhoto(id: string) {
  ensure();
  const dest = new File(photosDir, `${id}.jpg`);
  const staged = new File(stagingDir, `${id}.jpg`);
  if (dest.exists && !staged.exists) dest.moveSync(staged);
}

/** Moves photos kept in Documents by earlier versions into the private folder (same relative paths). Idempotent. */
export function movePhotosToPrivate() {
  ensure();
  if (!legacyPhotos.exists) return;
  for (const f of legacyPhotos.list()) {
    if (!(f instanceof File)) continue;
    const dest = new File(photosDir, f.uri.split('/').pop()!);
    if (dest.exists) f.delete();
    else {
      f.moveSync(dest);
      bodyCamera.protect(dest.uri, true).catch(() => {});
    }
  }
}

/** Photo files no record refers to (a save interrupted, a restore without its records): their stored paths. */
export function unlinkedPhotos(known: Set<string>) {
  ensure();
  return photosDir.list().filter((f): f is File => f instanceof File).map((f) => `photos/${decodeURIComponent(f.uri.split('/').pop()!)}`).filter((p) => !known.has(p));
}

/** Removes every body photo file (erasing all data). */
export function deleteAllPhotos() {
  ensure();
  for (const f of photosDir.list()) f.delete();
}

/** Photos staged but never saved (a capture cancelled, the app closed): removed at start. */
export function clearStaging() {
  ensure();
  for (const f of stagingDir.list()) f.delete();
}

/** Deletes a temporary file the app made (a camera JPEG left after a cancelled session, a share copy). */
export function deleteTemp(uri: string) {
  try { const f = new File(uri); if (f.exists) f.delete(); } catch {}
}

export function deletePhoto(path: string) {
  const f = photoFile(path);
  if (f.exists) f.delete();
}

/** Writes text to a cache file and returns its URI, for sharing exports. */
export function cacheText(name: string, text: string) {
  const f = new File(Paths.cache, name);
  f.create({ overwrite: true });
  f.write(text);
  return f.uri;
}

/** Writes sound put together here to a cache file and returns its URI. */
export function cacheBytes(name: string, bytes: Uint8Array) {
  const f = new File(Paths.cache, name);
  f.create({ overwrite: true });
  f.write(bytes);
  return f.uri;
}
export const readBytes = async (uri: string): Promise<Uint8Array> => new File(uri).bytes();

export async function readUri(uri: string) {
  return new File(uri).text();
}

const voicesDir = new Directory(root, 'voices');

/** Local copy of a downloaded voice clip, if present. */
export function voiceUri(id: string) {
  const f = new File(voicesDir, `${id}.mp3`);
  return f.exists && f.size > 1000 ? f.uri : null;
}

export async function downloadVoice(id: string, url: string) {
  if (!voicesDir.exists) voicesDir.create({ intermediates: true, idempotent: true });
  const dest = new File(voicesDir, `${id}.mp3`);
  if (dest.exists) dest.delete();
  const file = await File.downloadFileAsync(url, dest);
  return file.uri;
}

// ---------- Backups (domain/backup.ts decides what is valid; this only moves bytes) ----------

/** Asks for a folder through the system picker (On My iPhone, iCloud Drive…: the person's choice). */
export const pickFolder = () => Directory.pickDirectoryAsync();

/**
 * Writes a backup folder inside `parent`: state.json, the chosen photos under photos/, then manifest.json
 * last (a folder without a manifest is not a backup). Returns each file's path, size and SHA-256.
 */
export async function writeBackup(parent: Directory, name: string, stateText: string, photoPaths: string[], manifestOf: (files: { path: string; sha256: string; bytes: number }[]) => object) {
  const dir = parent.createDirectory(name);
  const files: { path: string; sha256: string; bytes: number }[] = [];
  const add = async (path: string, f: File) => {
    const sha256 = await bodyCamera.sha256(f.uri);
    if (!sha256) throw new Error('Checksums are not available here');
    files.push({ path, sha256, bytes: f.size ?? 0 });
  };
  const state = dir.createFile('state.json', 'application/json');
  state.write(stateText);
  await add('state.json', state);
  if (photoPaths.length) {
    const photos = dir.createDirectory('photos');
    for (const p of photoPaths) {
      const from = photoFile(p);
      if (!from.exists) continue;
      const to = photos.createFile(p.replace(/^photos\//, ''), 'image/jpeg');
      from.copySync(to);
      await add(p, to);
    }
  }
  dir.createFile('manifest.json', 'application/json').write(JSON.stringify(manifestOf(files), null, 1));
  return { dir, files };
}

/** Reads a backup folder chosen by the person: its manifest and state as text, and each file's checksum. */
export async function readBackup(dir: Directory) {
  const at = (path: string) => new File(dir, ...path.split('/'));
  const manifest = at('manifest.json');
  if (!manifest.exists) return null;
  return {
    manifestText: await manifest.text(),
    stateText: at('state.json').exists ? await at('state.json').text() : null,
    check: async (path: string) => { const f = at(path); return f.exists ? { sha256: await bodyCamera.sha256(f.uri), bytes: f.size ?? 0 } : undefined; },
    photo: (path: string) => at(path),
  };
}

/** Copies a backed-up photo into private storage under its path, unless a file is already there. */
export function restorePhoto(from: File, path: string) {
  ensure();
  const to = photoFile(path);
  if (to.exists) return;
  from.copySync(to);
  bodyCamera.protect(to.uri, true).catch(() => {});
}
