// Browser stand-in for the design preview: the same API backed by localStorage.
export const photosDir = null;

export function loadJson<T>(name: string): T | null {
  try {
    const v = localStorage.getItem(`beyond:${name}`);
    return v ? (JSON.parse(v) as T) : null;
  } catch {
    return null;
  }
}

export function saveJson(name: string, value: unknown) {
  try {
    localStorage.setItem(`beyond:${name}`, JSON.stringify(value));
  } catch {}
}

export function saveJsonOnce(name: string, value: unknown) {
  if (loadJson(name) === null) saveJson(name, value);
}
// The browser keeps a picked photo's object URL as its path (the preview has no private folder).
export const photoUri = (path: string) => path;
export const photoExists = (_path: string) => true;
const staged = new Map<string, string>();
export const stagePhoto = (uri: string, id: string, _move = false) => (staged.set(id, uri), uri);
export const commitPhoto = (id: string) => staged.get(id) ?? id;
export const clearStaging = () => {};
export const movePhotosToPrivate = () => {};
export const unlinkedPhotos = (_known: Set<string>): string[] => [];
export const deleteAllPhotos = () => {};
export const deleteTemp = (_uri: string) => {};
export const uncommitPhoto = (_id: string) => {};
// Backups need the phone's file system: not in the browser preview.
export const pickFolder = async (): Promise<never> => { throw new Error('Backups are made on the iPhone'); };
export const writeBackup = async (..._a: unknown[]): Promise<never> => { throw new Error('Backups are made on the iPhone'); };
export const readBackup = async (_d: unknown) => null;
export const restorePhoto = (_f: unknown, _p: string) => {};
export const deletePhoto = (_path: string) => {};

export function cacheText(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  return url;
}

export async function readUri(uri: string) {
  return (await fetch(uri)).text();
}

// The browser plays clips straight from the web.
export const cacheBytes = (_name: string, bytes: Uint8Array) => URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'audio/mpeg' }));
export const readBytes = async (uri: string) => new Uint8Array(await (await fetch(uri)).arrayBuffer());
export const voiceUri = (_id: string): string | null => null;
export async function downloadVoice(_id: string, url: string) {
  return url;
}
