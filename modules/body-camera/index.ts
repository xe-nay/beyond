// Body Studio's camera (modules/body-camera/ios): a preview that reports, several times a second, what
// the checks in src/domain/capture.ts need (people, body landmarks, tilt, light), and takes the photo.
// Missing on the web and in tests: `BodyCameraView` is then null and `bodyCamera.available()` false, and
// the screens offer importing a photo instead (there is no pretend camera).
import { requireNativeViewManager, requireOptionalNativeModule } from 'expo-modules-core';
import type { ComponentType, Ref } from 'react';
import { Platform, type ViewProps } from 'react-native';

import type { FrameSignals, Landmark } from '../../src/domain/capture';

type Permission = 'granted' | 'denied' | 'restricted' | 'undetermined';
const native = requireOptionalNativeModule<{
  isAvailable(): boolean;
  permissionStatus(): Permission;
  requestPermission(): Promise<boolean>;
  sha256(uri: string): Promise<string>;
  imageSize(uri: string): Promise<{ width: number; height: number }>;
  shareCopy(uri: string, blurFaces: boolean): Promise<{ uri: string; faces: number }>;
  hideFace(uri: string): Promise<number>;
  saveToPhotos(uri: string, blurFaces: boolean): Promise<number>;
  protect(uri: string, file: boolean): Promise<boolean>;
}>('BodyCamera');

export const bodyCamera = {
  available: () => { try { return !!native?.isAvailable(); } catch { return false; } },
  permission: (): Permission | 'unavailable' => (native ? native.permissionStatus() : 'unavailable'),
  request: async () => (native ? native.requestPermission() : false),
  /** SHA-256 of a file, or null where the native module is missing. */
  sha256: async (uri: string) => (native ? native.sha256(uri) : null),
  imageSize: async (uri: string) => (native ? native.imageSize(uri) : null),
  /** Excludes a folder from iCloud backup, or gives a file complete protection (unreadable while locked). No-op elsewhere. */
  protect: async (uri: string, file: boolean) => (native ? native.protect(uri, file) : false),
  /** A copy for sharing without metadata (and with faces pixelated when asked), or null where unavailable. */
  shareCopy: async (uri: string, blurFaces: boolean) => (native ? native.shareCopy(uri, blurFaces) : null),
  /** Pixelates the head in the photo file itself (front, side or back); how many heads, or null where unavailable. */
  hideFace: async (uri: string) => (native ? native.hideFace(uri) : null),
  /** Saves a copy to the Photos library (no metadata; the head pixelated when asked); how many heads, or null where unavailable. */
  saveToPhotos: async (uri: string, blurFaces: boolean) => (native ? native.saveToPhotos(uri, blurFaces) : null),
};

/** What a photo comes back as. */
interface Taken { uri: string; width: number; height: number; mirrored: boolean; camera: 'rear' | 'front'; zoom: number }
export interface BodyCameraHandle { capture(): Promise<Taken> }
type Payload = { people: number; confidence?: number; points: Record<string, { x: number; y: number; c: number }>; roll?: number; pitch?: number; brightness?: number; sharpness?: number };
export type CameraStatus = { status: 'running' | 'interrupted' | 'error' | 'unavailable'; message?: string; camera?: 'rear' | 'front'; zoom?: number };
interface Props extends ViewProps {
  active: boolean;
  analyze: boolean;
  front: boolean;
  onFrame?: (e: { nativeEvent: Payload }) => void;
  onStatus?: (e: { nativeEvent: CameraStatus }) => void;
  ref?: Ref<BodyCameraHandle>;
}

export const BodyCameraView: ComponentType<Props> | null = native && Platform.OS === 'ios' ? requireNativeViewManager<Props>('BodyCamera') : null;

/** The native frame report in the shape the capture rules read. */
export function signalsOf(p: Payload): FrameSignals {
  return {
    people: p.people ?? 0,
    confidence: p.confidence ?? null,
    points: p.points as FrameSignals['points'] & Record<Landmark, { x: number; y: number; c: number }>,
    rollDegrees: p.roll ?? null,
    pitchDegrees: p.pitch ?? null,
    brightness: p.brightness ?? null,
    sharpness: p.sharpness ?? null,
  };
}
