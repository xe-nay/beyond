# From a natural voice to Yond's: a bigger body, a machine speaking the same words under him, metal around it.
import numpy as np
from scipy.signal import butter, sosfilt, sosfiltfilt, resample_poly, lfilter, fftconvolve
SR = 24000
def band(x, lo, hi, o=2, zero=False):
    s = butter(o, [lo, hi], 'band', fs=SR, output='sos'); return (sosfiltfilt if zero else sosfilt)(s, x)
def shelf_low(x, f, g): s = butter(2, f, 'low', fs=SR, output='sos'); return x + (g - 1) * sosfilt(s, x)
def env(x, ms=9): s = butter(2, 1000 / ms / 2 / np.pi, 'low', fs=SR, output='sos'); return np.maximum(0, sosfiltfilt(s, np.abs(x)))
def vocode(x, f0=58, bands=22):
    """The same words said by a machine: one low note, shaped by his voice."""
    t = np.arange(len(x)) / SR; saw = lambda f: 2 * ((t * f) % 1) - 1
    car = 0.5 * saw(f0) + 0.35 * saw(f0 * 1.006) + 0.3 * saw(f0 * 2.003) + 0.10 * np.random.default_rng(3).standard_normal(len(x))
    e = np.geomspace(90, 9500, bands + 1); y = np.zeros(len(x))
    for lo, hi in zip(e[:-1], e[1:]):
        c = band(car, lo, hi); y += c * env(band(x, lo, hi)) / (np.sqrt(np.mean(c ** 2)) + 1e-9)
    return y
def comb(x, ms, fb):
    d = int(SR * ms / 1000); a = np.zeros(d + 1); a[0] = 1; a[d] = -fb; return lfilter([1 - fb], a, x)
def rms(x): return np.sqrt(np.mean(x ** 2)) + 1e-9
_r = np.random.default_rng(7); _n = int(SR * .22); IR = _r.standard_normal(_n) * np.exp(-np.arange(_n) / (SR * .045)); IR = sosfilt(butter(2, [350, 5200], 'band', fs=SR, output='sos'), IR); IR /= np.sqrt(np.sum(IR ** 2))
def yond(x, deep=1.17, machine=0.42, metal=0.30, room=0.10, tail=.12):
    x = np.concatenate([np.zeros(240), x, np.zeros(int(SR * tail))])
    x = resample_poly(x, int(round(deep * 100)), 100)              # lower and larger
    x = sosfilt(butter(2, 45, 'high', fs=SR, output='sos'), x); r = rms(x)
    m = vocode(x); m *= r / rms(m)
    y = (1 - 0.35 * machine) * x + machine * m
    c = comb(y, 6.1, .55) - .5 * comb(y, 8.7, .5); y = y + metal * c * rms(y) / rms(c)
    y = shelf_low(y, 170, 1.35); y = y + .35 * band(y, 2200, 5200)
    y = y / (np.percentile(np.abs(y), 99.7) + 1e-9); y = np.tanh(1.5 * y) / np.tanh(1.5)
    w = fftconvolve(y, IR)[:len(y)]; y = y + room * w * rms(y) / rms(w)
    return .89 * y / np.max(np.abs(y))
def trim(x, sr=24000, floor=.012, pad=.012):
    e = np.convolve(np.abs(x), np.ones(240) / 240, 'same'); on = np.where(e > floor * max(e.max() / .25, .4))[0]
    if not len(on): return x
    a, b = max(0, on[0] - int(pad * sr)), min(len(x), on[-1] + int(pad * 2.5 * sr)); y = x[a:b].copy(); n = int(.006 * sr); y[:n] *= np.linspace(0, 1, n); y[-n * 2:] *= np.linspace(1, 0, n * 2); return y
