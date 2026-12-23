// The one way photos enter Body Studio, from its camera or the library: each file in place first, the head
// pixelated in the photo itself when chosen, then its checksum and size, then one session that refers to them.
// Nothing half-saved: on any failure every file goes back to staging (cleared at the next start) and the error
// is passed on, so the screen can offer another try.
import { bodyCamera } from '../modules/body-camera';
import type { PhotoAsset, PhotoSession, PhotoView } from './domain/types';
import { commitPhoto, photoUri, stagePhoto, uncommitPhoto } from './storage';
import { today, uid, useStore } from './store';

/** `id` when the photo is already in staging; `from` for a file still to be copied there (it stays where it is). */
type Incoming = ({ id: string } | { from: string }) & { view: Omit<PhotoView, 'id' | 'assetId'> };

/** Saves the photos as one session. Returns what to tell the person about faces that may still show, or null. */
export async function savePhotos(photos: Incoming[], session: Omit<PhotoSession, 'id' | 'entryId' | 'views'>): Promise<string | null> {
  const s = useStore.getState();
  const hide = s.bodyPrefs.hideFace !== false;
  const committed: string[] = [];
  try {
    const entryId = s.bodyCheckFor(today());
    const at = new Date().toISOString();
    const assets: PhotoAsset[] = [];
    const views: PhotoView[] = [];
    let unhidden = 0; // no head was found, or hiding failed
    for (const p of photos) {
      const id = 'id' in p ? p.id : uid();
      if ('from' in p) stagePhoto(p.from, id);
      const path = commitPhoto(id);
      committed.push(id);
      const uri = photoUri(path);
      // Before the checksum, which then stands for the file as kept.
      if (hide) { const heads = await bodyCamera.hideFace(uri).catch(() => 0); if (heads === 0) unhidden += 1; }
      const [sha256, size] = await Promise.all([bodyCamera.sha256(uri).catch(() => null), bodyCamera.imageSize(uri).catch(() => null)]);
      assets.push({ id, path, sha256, width: size?.width ?? null, height: size?.height ?? null, createdAt: at });
      views.push({ id: `${id}-v`, assetId: id, ...p.view });
    }
    s.savePhotoSession({ id: uid(), entryId, ...session, views }, assets);
    return unhidden ? `No head was found in ${unhidden === 1 ? 'one photo' : `${unhidden} photos`}, so the face may show. Check before you share; Save and Share hide it again where they can.` : null;
  } catch (e) {
    for (const id of committed) uncommitPhoto(id);
    throw e;
  }
}
