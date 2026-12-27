/** Colour in, colour out: rows of red, green, blue and an offset for each of the three. An illustration takes two steps: the first sorts what
 *  is skin (red), the shirt (green) and what is dark (blue), the second gives them chrome, his red and steel; its pale ground goes black. */
export const TONES = {
  drawing: [[1.7, 1.7, -2.4, -0.74, -2.2, 0.05, 2.15, -0.62, -0.42, -0.52, -0.3, 1.02], [0.92, 1.02, 0.62, 0, 0.97, 0.02, 0.65, 0, 1.03, -0.05, 0.71, 0]],
  photo: [[0.36, 0.62, 0.12, -0.12, 0.37, 0.64, 0.12, -0.11, 0.39, 0.67, 0.13, -0.1]],
};
export type ToneName = keyof typeof TONES;
/** The name a recoloured copy is kept under; a change of colours changes the version, so old copies are not shown. */
const VERSION = 1;
export const toneKey = (uri: string, tone: ToneName) => `${tone}${VERSION}-${uri.split('/').slice(-2).join('-').replace(/[^a-zA-Z0-9_-]/g, '_')}`;
