"""Yond's voice, heard in cardio. Every sentence he can say is recorded whole, always by the same voice: designed once and then kept
(Qwen3-TTS 1.7B, Apache 2.0). `say` reads the sentences, listens to each and says it again when a word is wrong; it needs about 10 GB of
memory, so it runs in parts on another machine. `pack` makes the voice his (dsp.py) and puts all of it in assets/voice/yond.mp3, with where
each sentence is in yond.json. The frames of that file stand on their own (constant size, nothing borrowed from the frame before) and
silence lies between the sentences, so the app joins frames into a line.

  node scripts/voice/words.mjs > work/words.tsv
  python scripts/voice/say.py work <part> <parts>
  python scripts/voice/make.py work assets
"""
import json, os, re, subprocess, sys
from concurrent.futures import ProcessPoolExecutor
import numpy as np, soundfile as sf
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from dsp import SR, trim, yond

FRAME, KBPS = 576, 40                      # an MPEG-2 layer III frame at 24 kHz
FRAME_BYTES = 72 * KBPS * 1000 // SR       # 120

def lines(work): return [l.rstrip('\n').split('\t')[0] for l in open(f'{work}/words.tsv', encoding='utf8') if '\t' in l]
def name(key): return re.sub(r"[^a-z0-9.']", '_', key) + '.wav'
def one(path): return trim(yond(sf.read(path)[0]))

def pack(work, assets):
    at, sound, n = {}, [], 0
    def put(key, x):
        nonlocal n
        # Silent frames on each side: what a frame leaves in the next one is silence.
        frames = int(np.ceil(len(x) / FRAME)) + 1; y = np.zeros(frames * FRAME); y[FRAME // 2:FRAME // 2 + len(x)] = x
        at[key] = [n, frames]; sound.append(np.concatenate([y, np.zeros(2 * FRAME)])); n += frames + 2
    # The breath between two sentences.
    put('_', np.zeros(FRAME * 6)); keys = lines(work)
    with ProcessPoolExecutor(6) as pool:
        for key, x in zip(keys, pool.map(one, [f'{work}/raw/{name(k)}' for k in keys], chunksize=20)): put(key, x)
    sf.write(f'{work}/all.wav', np.concatenate(sound), SR)
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', f'{work}/all.wav', '-ac', '1', '-ar', str(SR), '-c:a', 'libmp3lame', '-b:a', f'{KBPS}k', '-reservoir', '0', '-write_xing', '0', '-map_metadata', '-1', '-id3v2_version', '0', f'{work}/all.mp3'], check=True)
    b = open(f'{work}/all.mp3', 'rb').read(); b = b[b.index(b'\xff\xf3'):]
    assert all(b[i * FRAME_BYTES:i * FRAME_BYTES + 2] == b'\xff\xf3' for i in range(n)), 'frames are not all the same size'
    # The encoder is late by 1105 samples (576 + 529): close to two frames.
    at = {k: [f + 2, c] for k, (f, c) in at.items()}
    open(f'{assets}/voice/yond.mp3', 'wb').write(b)
    json.dump({'frameBytes': FRAME_BYTES, 'frameSeconds': FRAME / SR, 'at': at}, open(f'{assets}/voice/yond.json', 'w'), separators=(',', ':'))
    print(len(at), 'recordings', round(n * FRAME / SR), 's', round(len(b) / 1e6, 2), 'MB')

if __name__ == '__main__': pack(*sys.argv[1:])
