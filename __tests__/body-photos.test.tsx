/// <reference types="jest" />
// Body Studio on the screens' side: saving photos (one owner, src/savePhotos.ts) and hiding faces in Compare.
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import BodyCompare from '../app/body-compare';
import { savePhotos } from '../src/savePhotos';
import { useStore } from '../src/store';

const mockCamera = {
  available: () => true,
  hideFace: jest.fn(), shareCopy: jest.fn(),
  sha256: jest.fn(() => Promise.resolve('hash')), imageSize: jest.fn(() => Promise.resolve({ width: 3, height: 4 })), protect: jest.fn(() => Promise.resolve(true)),
};
const mockFiles = { staged: [] as string[], committed: [] as string[], returned: [] as string[], deleted: [] as string[], failOn: 0 };
jest.mock('../modules/body-camera', () => ({ get bodyCamera() { return mockCamera; }, BodyCameraView: null }));
jest.mock('../src/storage', () => ({
  loadJson: () => null, saveJson: jest.fn(), saveJsonOnce: jest.fn(), clearStaging: jest.fn(), movePhotosToPrivate: jest.fn(() => []), unlinkedPhotos: () => [], deletePhoto: jest.fn(), deleteAllPhotos: jest.fn(),
  photoUri: (p: string) => `file:///${p}`, photoExists: () => true,
  stagePhoto: (uri: string, id: string) => { mockFiles.staged.push(id); return uri; },
  commitPhoto: (id: string) => {
    if (mockFiles.failOn && mockFiles.committed.length + 1 === mockFiles.failOn) throw new Error('disk full');
    mockFiles.committed.push(id);
    return `photos/${id}.jpg`;
  },
  uncommitPhoto: (id: string) => mockFiles.returned.push(id),
  deleteTemp: (uri: string) => mockFiles.deleted.push(uri),
}));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
// The library's mock makes a new shared value at each render; here it is kept, as on the phone.
jest.mock('react-native-reanimated', () => {
  const { useRef } = require('react');
  const useSharedValue = (first: unknown) => {
    const ref = useRef(null);
    ref.current ??= { value: first, get() { return this.value; }, set(v: unknown) { this.value = v; } };
    return ref.current;
  };
  return { ...require('react-native-reanimated/mock'), cubicBezier: () => 'ease', useReducedMotion: () => true, useSharedValue };
});
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn(), replace: jest.fn() }) }));
jest.mock('expo-sharing', () => ({ shareAsync: jest.fn() }));
jest.mock('expo-image', () => { const { View } = require('react-native'); return { Image: ({ source, accessibilityLabel }: any) => <View testID={`img:${source}`} accessibilityLabel={accessibilityLabel} /> }; });

const view = { pose: 'front-relaxed' as const, capturedAt: null, standardized: false, mirrored: false, quality: null };
const from = { protocol: 'unknown' as const, source: 'import' as const, capturedAt: null, setup: null };
const flush = () => act(async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); });

beforeEach(() => {
  Object.assign(mockFiles, { staged: [], committed: [], returned: [], deleted: [], failOn: 0 });
  mockCamera.hideFace.mockReset().mockResolvedValue(1);
  mockCamera.shareCopy.mockReset().mockImplementation((uri: string) => Promise.resolve({ uri: `${uri}#hidden`, faces: 1 }));
  useStore.setState({ body: [], photoSessions: [], photoAssets: [] });
  useStore.getState().setBodyPrefs({ hideFace: true, lock: false });
});

test('photos are saved as one session, the face hidden before the checksum', async () => {
  const said = await savePhotos([{ from: 'cam-1', view }, { id: 'lib-1', view }], from);
  expect(said).toBeNull();
  const s = useStore.getState();
  expect(s.photoSessions).toHaveLength(1);
  expect(s.photoSessions[0].views.map((v) => v.assetId)).toEqual(s.photoAssets.map((a) => a.id));
  expect(s.photoAssets).toHaveLength(2);
  expect(mockFiles.staged).toHaveLength(1); // the one from the library was in staging already
  expect(mockCamera.hideFace.mock.invocationCallOrder[0]).toBeLessThan(mockCamera.sha256.mock.invocationCallOrder[0]);
});

test('a failed save leaves nothing behind: files back to staging, no session', async () => {
  mockFiles.failOn = 2;
  await expect(savePhotos([{ id: 'a', view }, { id: 'b', view }], from)).rejects.toThrow('disk full');
  expect(mockFiles.returned).toEqual(['a']);
  expect(useStore.getState().photoSessions).toHaveLength(0);
});

test('a face that was not found, or could not be hidden, is said; with the setting off nothing is touched', async () => {
  mockCamera.hideFace.mockResolvedValueOnce(0).mockRejectedValueOnce(new Error('no'));
  expect(await savePhotos([{ id: 'a', view }, { id: 'b', view }], from)).toMatch(/2 photos/);
  mockCamera.hideFace.mockClear();
  useStore.getState().setBodyPrefs({ hideFace: false });
  expect(await savePhotos([{ id: 'c', view }], from)).toBeNull();
  expect(mockCamera.hideFace).not.toHaveBeenCalled();
});

const twoSessions = () => useStore.setState({
  body: [{ id: 'd1', date: '2030-01-01' }, { id: 'd2', date: '2030-02-01' }].map((x) => ({ ...x, weightKg: null })) as never,
  photoAssets: ['a', 'b'].map((id) => ({ id, path: `photos/${id}.jpg`, sha256: null, width: 3, height: 4, createdAt: '2030-01-01T10:00:00Z' })),
  photoSessions: ['a', 'b'].map((id, i) => ({ id: `s${id}`, entryId: `d${i + 1}`, ...from, views: [{ id: `${id}-v`, assetId: id, ...view }] })),
});

test('Compare: the switch changes the photos on screen, both ways, and the copies go when leaving', async () => {
  twoSessions();
  const r = render(<BodyCompare />);
  await flush();
  expect(screen.getAllByTestId(/#hidden$/)).toHaveLength(2);
  fireEvent.press(screen.getByText('Faces hidden'));
  expect(screen.queryAllByTestId(/#hidden$/)).toHaveLength(0);
  expect(screen.getAllByTestId(/^img:file/)).toHaveLength(2);
  fireEvent.press(screen.getByText('Hide faces'));
  expect(screen.getAllByTestId(/#hidden$/)).toHaveLength(2);
  expect(mockCamera.shareCopy).toHaveBeenCalledTimes(2); // made once
  r.unmount();
  expect(mockFiles.deleted).toHaveLength(2);
});

test('Compare: a photo in which no head was found is named, never passed off as hidden', async () => {
  twoSessions();
  mockCamera.shareCopy.mockImplementation((uri: string) => Promise.resolve({ uri: `${uri}#hidden`, faces: uri.includes('/a.') ? 0 : 1 }));
  render(<BodyCompare />);
  await flush();
  expect(screen.getByText(/No head was found in the (first|second) photo: nothing is hidden there/)).toBeTruthy();
});

test('Compare: while a face is being hidden, the photo with the face is not on screen', async () => {
  twoSessions();
  let done: (v: { uri: string; faces: number }) => void = () => {};
  mockCamera.shareCopy.mockImplementationOnce(() => new Promise((r) => { done = r; }));
  render(<BodyCompare />);
  await flush();
  expect(screen.getByText('Hiding…')).toBeTruthy();
  const shown = () => JSON.stringify(screen.toJSON());
  expect(shown()).not.toMatch(/\.jpg"/);
  await act(async () => { done({ uri: 'copy#hidden', faces: 1 }); });
  await flush();
  expect(shown()).toMatch(/copy#hidden/);
});

test('Compare: a copy that could not be made is said, and tried again at the next switch', async () => {
  twoSessions();
  mockCamera.shareCopy.mockRejectedValue(new Error('no'));
  render(<BodyCompare />);
  await flush();
  expect(screen.getByText(/could not be hidden in both photos/)).toBeTruthy();
  mockCamera.shareCopy.mockImplementation((uri: string) => Promise.resolve({ uri: `${uri}#hidden`, faces: 1 }));
  fireEvent.press(screen.getByText('Faces hidden'));
  fireEvent.press(screen.getByText('Hide faces'));
  await flush();
  expect(screen.queryByText(/could not be hidden/)).toBeNull();
  expect(screen.getAllByTestId(/#hidden$/)).toHaveLength(2);
});

test('Compare: blink shows the photo picked, whole, and the other one while held', async () => {
  twoSessions();
  render(<BodyCompare />);
  await flush();
  // Each photo is in a frame of its own that cuts it; what is seen is the frame that is not faded out.
  const seen = () => screen.getAllByTestId(/#hidden$/).map((img) => {
    for (let x = img.parent; x; x = x.parent) { const s = StyleSheet.flatten(x.props.style) as { opacity?: number; overflow?: string } | undefined; if (s?.overflow === 'hidden' && s.opacity !== undefined) return s.opacity; }
    return null;
  });
  expect(seen()).toEqual([1, 1]);
  fireEvent.press(screen.getByText('Blink'));
  const first = seen();
  expect([...first].sort()).toEqual([0, 1]);
  fireEvent(screen.getByLabelText('Hold to see the second photo'), 'pressIn');
  expect(seen()).toEqual([...first].reverse());
  fireEvent(screen.getByLabelText('Hold to see the second photo'), 'pressOut');
  expect(seen()).toEqual(first);
  fireEvent.press(screen.getByText('Second'));
  expect(seen()).toEqual([...first].reverse());
  expect(screen.getByLabelText('Hold to see the first photo')).toBeTruthy();
});

test('Compare: the top leans and the photo turns by the dials, only on the photo picked, within the limits', async () => {
  twoSessions();
  render(<BodyCompare />);
  await flush();
  fireEvent.press(screen.getByText('Fine-tune'));
  for (let i = 0; i < 30; i++) fireEvent.press(screen.getByLabelText('Lean the top, one degree less'));
  expect(screen.getByText('Tilted 25° closer')).toBeTruthy();
  // The photo itself, not only the words: one photo leaned, the other flat.
  const leans = () => (JSON.stringify(screen.toJSON()).match(/"rotateX":"[^"]*"/g) ?? []).sort();
  expect(leans()).toEqual(['"rotateX":"-25deg"', '"rotateX":"0deg"']);
  expect(screen.getByText(/Adjusted by hand/)).toBeTruthy();
  fireEvent.press(screen.getByText('First'));
  expect(screen.getByText('No tilt')).toBeTruthy();
  fireEvent(screen.getByLabelText('Turn'), 'accessibilityAction', { nativeEvent: { actionName: 'increment' } });
  expect(screen.getByText('Turned 1° right')).toBeTruthy();
  expect(JSON.stringify(screen.toJSON())).toContain('"rotate":"1deg"');
  fireEvent.press(screen.getByLabelText('Reset'));
  expect(screen.getByText('Not turned')).toBeTruthy();
});
