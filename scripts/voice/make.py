"""Yond's voice, heard in cardio: reads words.tsv out with a natural voice (Kokoro, Apache 2.0), makes it deep and metallic (dsp.py), and packs all of
it in assets/voice/yond.mp3 with where each piece is in yond.json. The frames of that file stand on their own (constant size, nothing
borrowed from the frame before) and silence lies between the pieces, so the app joins frames into a line.

  node scripts/voice/words.mjs > work/words.tsv
  python scripts/voice/make.py say  work <model.onnx> <voices.bin> <part> <parts>   (a few parts at once)
  python scripts/voice/make.py pack work assets
"""
import json, os, subprocess, sys
import numpy as np, soundfile as sf
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from dsp import SR, trim, yond

FRAME, KBPS = 576, 48                      # an MPEG-2 layer III frame at 24 kHz
FRAME_BYTES = 72 * KBPS * 1000 // SR       # 144

def lines(work):
    return [l.rstrip('\n').split('\t') for l in open(f'{work}/words.tsv', encoding='utf8') if '\t' in l]
def name(k): return ''.join(c if c.isalnum() else {'.': '-end', "'": '-ap'}.get(c, '_') for c in k)

def say(work, model, voices, part, parts):
    from kokoro_onnx import Kokoro
    k = Kokoro(model, voices); os.makedirs(f'{work}/raw', exist_ok=True)
    style = .75 * k.get_voice_style('am_onyx') + .25 * k.get_voice_style('am_michael')
    for i, (key, text) in enumerate(lines(work)):
        out = f'{work}/raw/{name(key)}.wav'
        if i % int(parts) != int(part) or os.path.exists(out): continue
        x, sr = k.create(text, voice=style, speed=1.06, lang='en-us', trim=False); assert sr == SR
        sf.write(out, trim(x), SR)

def pack(work, assets):
    at, sound, n = {}, [], 0
    def put(key, x):
        nonlocal n
        # Two silent frames on each side: what a frame leaves in the next one is silence.
        frames = int(np.ceil(len(x) / FRAME)) + 2; y = np.zeros(frames * FRAME); y[FRAME // 2:FRAME // 2 + len(x)] = x
        at[key] = [n, frames]; sound.append(np.concatenate([y, np.zeros(2 * FRAME)])); n += frames + 2
    put('_short', np.zeros(FRAME * 3)); put('_long', np.zeros(FRAME * 9))
    for key, text in lines(work):
        x = yond(sf.read(f'{work}/raw/{name(key)}.wav')[0])
        put(key, x)
    sf.write(f'{work}/all.wav', np.concatenate(sound), SR)
    encode(f'{work}/all.wav', f'{work}/all.mp3', ['-reservoir', '0', '-write_xing', '0'])
    b = open(f'{work}/all.mp3', 'rb').read(); b = b[b.index(b'\xff\xf3'):]
    assert all(b[i * FRAME_BYTES:i * FRAME_BYTES + 2] == b'\xff\xf3' for i in range(n)), 'frames are not all the same size'
    # The encoder is late by 1105 samples (576 + 529): close to two frames.
    at = {k: [f + 2, c] for k, (f, c) in at.items()}
    open(f'{assets}/voice/yond.mp3', 'wb').write(b)
    json.dump({'frameBytes': FRAME_BYTES, 'frameSeconds': FRAME / SR, 'at': at}, open(f'{assets}/voice/yond.json', 'w'), separators=(',', ':'))
    print(len(at), 'pieces', round(n * FRAME / SR), 's', round(len(b) / 1e6, 2), 'MB')

def encode(a, b, more): subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', a, '-ac', '1', '-ar', str(SR), '-c:a', 'libmp3lame', '-b:a', f'{KBPS}k', *more, '-map_metadata', '-1', '-id3v2_version', '0', b], check=True)

if __name__ == '__main__': {'say': say, 'pack': pack}[sys.argv[1]](*sys.argv[2:])
