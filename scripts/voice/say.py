"""Says every sentence of <work>/words.tsv in one voice (voice.flac), listens to each and says it again when a word is wrong: python say.py <work> <part> <parts>.
Needs `pip install torch torchaudio qwen-tts==0.1.1 faster-whisper`; about 20 seconds a sentence on four cores."""
import sys, re, time, json, os, numpy as np, torch, soundfile as sf
from scipy.signal import resample_poly
from qwen_tts import Qwen3TTSModel
from faster_whisper import WhisperModel
work, part, parts = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]); here = os.path.dirname(os.path.abspath(__file__))
torch.set_num_threads(4); os.makedirs(f'{work}/raw', exist_ok=True)
REF = 'Round three of six. Work. Two minutes. Easy jog. Recover. Ninety seconds.'
L = [l.rstrip('\n').split('\t') for l in open(f'{work}/words.tsv', encoding='utf8')][part::parts]
m = Qwen3TTSModel.from_pretrained('Qwen/Qwen3-TTS-12Hz-1.7B-Base', device_map='cpu', dtype=torch.float32)
ref = m.create_voice_clone_prompt(ref_audio=f'{here}/voice.flac', ref_text=REF, x_vector_only_mode=False); ear = WhisperModel('small.en', device='cpu', compute_type='int8', cpu_threads=4)
ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(); TENS = 'twenty thirty forty fifty sixty seventy eighty ninety'.split()
def words(n): n = int(n); return (words(n // 1000) + ['thousand'] + (words(n % 1000) if n % 1000 else []) if n > 999 else [ONES[n // 100], 'hundred'] + (words(n % 100) if n % 100 else []) if n > 99 else [ONES[n]] if n < 20 else [TENS[n // 10 - 2]] + ([ONES[n % 10]] if n % 10 else []))
def norm(t):
    """The words alone, numbers written out, so "2:05" and "two oh five" are the same."""
    t = t.lower().replace('%', ' percent').replace('workout', 'work out').replace("'", ''); t = re.sub(r'(\d+)\.(\d)', r'\1 point \2', t); t = re.sub(r'(\d+):0(\d)', r'\1 oh \2', t); t = re.sub(r'\b0(\d)\b', r'oh \1', t)
    if re.match(r'\W*(aim|you)', t): t = re.sub(r'\b(\d{1,2})0(\d)\b', r'\1 oh \2', t); t = re.sub(r'\b(\d{1,2})(\d\d)\b', r'\1 \2', t)   # 350 is 3 50
    out = []; [out.extend(words(w) if w.isdigit() else [w]) for w in re.findall(r'\d+|[a-z]+', t)]; return ' '.join(out).replace('recovery', 'recover').replace(' per cent', ' percent').replace('one hundred', 'hundred').replace('a hundred', 'hundred')
def off(a, b):
    a, b = a.split(), b.split(); d = np.arange(len(b) + 1)
    for i, x in enumerate(a):
        e = [i + 1]
        for j, y in enumerate(b): e.append(min(e[j] + 1, d[j + 1] + 1, d[j] + (x != y)))
        d = e
    return d[-1]
def tidy(x, sr):
    n = int(.01 * sr); e = np.array([np.abs(x[i:i + n]).max() for i in range(0, len(x) - n, n)]); on = np.where(e > .02 * e.max() + .002)[0]; return x[max(0, on[0] * n - 480):on[-1] * n + 1440]
log = []; T0 = time.time()
for i, (key, text) in enumerate(L):
    best = None
    for take in range(4):
        torch.manual_seed(1000 * take + 7); w, sr = m.generate_voice_clone(text=text, language='English', voice_clone_prompt=ref, max_new_tokens=90); x = tidy(np.asarray(w[0], dtype=float), sr)
        got, _ = ear.transcribe(resample_poly(x, 2, 3).astype('f4'), language='en', beam_size=5, initial_prompt='Round 3 of 6. Work. 2 minutes 30. Speed 12.5. Aim for 7 05.'); got = ' '.join(g.text for g in got)
        long = len(x) / sr; most_long = .55 + .11 * len(text); bad = off(norm(text), norm(got)) + (2 if long > most_long else 0)
        if best is None or bad < best[0]: best = (int(bad), x, got.strip(), take, long)
        if not bad: break
    sf.write(f'{work}/raw/' + re.sub(r"[^a-z0-9.']", '_', key) + '.wav', best[1], sr); log.append(dict(key=key, text=text, bad=best[0], got=best[2], take=best[3], long=round(best[4], 2))); print(i, best[0], best[3], round(best[4], 2), text, '|', best[2], round(time.time() - T0), flush=True)
json.dump(log, open(f'{work}/log{part}.json', 'w'))
