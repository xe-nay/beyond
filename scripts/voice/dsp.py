# From the recorded voice to Yond's: the same man, larger and closer. Every word stays his own; under it his own voice an octave lower, a
# hint of steel, a small dark room.
import os, subprocess
import numpy as np, soundfile as sf
from scipy.signal import butter, sosfilt, sosfiltfilt, resample_poly, fftconvolve
SR = 24000
# How much lower he is than the recording, and how much faster he says it.
LOWER, FASTER = 1.12, 1.16

def cut(x, f, kind, order=2): return sosfiltfilt(butter(order, f, kind, fs=SR, output='sos'), x)
def rms(x): return np.sqrt(np.mean(x ** 2)) + 1e-9

def stretch(x, lower, tempo):
    """`lower` times lower and larger, said in 1/`tempo` of the time it took."""
    y = resample_poly(x, int(round(lower * 200)), 200); t = lower * tempo
    if abs(t - 1) < .01: return y
    a, b = f'_t{os.getpid()}a.wav', f'_t{os.getpid()}b.wav'; sf.write(a, y, SR)
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', a, '-af', f'rubberband=tempo={t:.4f}:pitch=1:formant=preserved:channels=together', b], check=True)
    y = sf.read(b)[0]; os.remove(a); os.remove(b); return y

_r = np.random.default_rng(7); _n = int(SR * .16); IR = _r.standard_normal(_n) * np.exp(-np.arange(_n) / (SR * .035))
IR = sosfilt(butter(2, [180, 3200], 'band', fs=SR, output='sos'), IR); IR /= np.sqrt(np.sum(IR ** 2))

def yond(x, under=.35, steel=.16, room=.07):
    x = np.concatenate([np.zeros(480), x, np.zeros(int(SR * .10))]); x = cut(stretch(x, LOWER, FASTER), 45, 'high')
    # Even: the quiet end of a word comes up.
    e = np.sqrt(cut(x ** 2, 6, 'low', 1).clip(1e-8)); x = x * np.clip((e / rms(x)) ** -.35, .6, 1.8); r = rms(x)
    low = stretch(x, 2., 1.); low = np.pad(low, (0, max(0, len(x) - len(low))))[:len(x)]; low = cut(low, [40, 420], 'band')
    y = x + under * low * r / rms(low); d = int(SR * .0068); y[d:] += steel * cut(x, 700, 'high')[:-d]
    y = y + .45 * cut(y, 150, 'low', 1) + .22 * cut(y, [2300, 5200], 'band')
    y = y / (np.percentile(np.abs(y), 99.8) + 1e-9); y = np.tanh(1.35 * y) / np.tanh(1.35)
    w = fftconvolve(y, IR)[:len(y)]; y = y + room * w * rms(y) / rms(w)
    # Every sentence as loud as the next.
    y = y * .16 / rms(y[np.abs(y) > .02]); return y * min(1, .95 / np.abs(y).max())

def trim(x, floor=.02):
    """Without the silence around it."""
    n = SR // 100; e = np.array([np.abs(x[i:i + n]).max() for i in range(0, len(x) - n, n)]); on = np.where(e > floor * e.max() + .002)[0]
    y = x[max(0, on[0] * n - n):on[-1] * n + 4 * n].copy(); y[:n // 2] *= np.linspace(0, 1, n // 2); y[-n:] *= np.linspace(1, 0, n); return y
