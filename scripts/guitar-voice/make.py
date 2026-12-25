"""
Records the teacher's voice for the guitar app.

    python3 scripts/guitar-voice/make.py MODEL_DIR [--check] [--only TEXT]

Reads every line there is to say from lines.ts, makes the recordings that are
missing or whose reading has changed, takes away those no longer needed, and
writes the list the app looks them up in (lib/guitar/audio/voice-list.ts).

The voice is af_heart of Kokoro, an open speech model under the Apache licence
(huggingface.co/hexgrad/Kokoro-82M). MODEL_DIR holds config.json,
kokoro-v1_0.pth and af_heart.pt from there. It is only needed here: the app
plays recordings, and nothing of the model goes into it. Needs Python with
kokoro, soundfile, numpy and torch; --check also needs faster-whisper, listens
to every recording, and prints those that do not sound like their words.
"""

import argparse
import json
import os
import re
import subprocess
import sys
import tempfile
import time
import warnings

import numpy as np

warnings.filterwarnings('ignore')
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
OUT = os.path.join(ROOT, 'public', 'guitar', 'voice')
LIST = os.path.join(ROOT, 'lib', 'guitar', 'audio', 'voice-list.ts')
# What each recording says, as it was read out. A line that is read differently is recorded again.
MADE = os.path.join(HERE, 'recorded.txt')
RATE = 24000
# A little slower than the model's own pace. The person it speaks to is hearing most of it for the first time.
SPEED = 0.92
# Loudness of the speech itself, without the pauses in it, and the most a peak may reach, in dB under full scale.
LEVEL, PEAK = -19.0, -1.5
# The model learned from sentences. A word or two on its own comes out wrong: a lone "E" begins with the vowel of "A".
# So a line with fewer sounds than this is said after a sentence, and cut out at the pause between the two.
SHORT = 18
BEFORE = 'ðə nˈɛkst kˈɔɹd ɪz ðˈɪs wˌʌn. '


def lines():
    """Everything there is to say, from lines.ts."""
    with tempfile.TemporaryDirectory() as d:
        js = os.path.join(d, 'lines.js')
        subprocess.run(['npx', 'esbuild', 'scripts/guitar-voice/lines.ts', '--bundle', '--platform=node', '--external:typescript', f'--alias:@={ROOT}', f'--outfile={js}', '--log-level=warning'], cwd=ROOT, check=True)
        out = subprocess.run(['node', js], cwd=ROOT, check=True, capture_output=True, env={**os.environ, 'NODE_PATH': os.path.join(ROOT, 'node_modules')})
    return json.loads(out.stdout)


def made():
    if not os.path.exists(MADE):
        return {}
    with open(MADE, encoding='utf8') as f:
        return dict(line.rstrip('\n').split(' ', 1) for line in f if ' ' in line)


def loudness(x):
    """How loud the speech is, in dB: the mean over the tenths of a second in which somebody is speaking."""
    n = RATE // 10
    blocks = np.array([np.mean(x[i:i + n] ** 2) for i in range(0, max(1, len(x) - n // 2), n // 2)])
    loud = blocks[blocks > blocks.max() * 10 ** -2.5]
    return 10 * np.log10(loud.mean() + 1e-12)


def finish(x):
    """The ends cut close, a short fade at each, one loudness, and no peak too high."""
    x = x - x.mean()
    n = RATE // 200
    env = np.sqrt(np.convolve(x ** 2, np.ones(n) / n, mode='same'))
    heard = np.flatnonzero(env > max(env.max() * 0.012, 1e-4))
    # A soft consonant at either end lies under the line it is found by, so a little is left before and after.
    a, b = max(0, heard[0] - int(0.025 * RATE)), min(len(x), heard[-1] + int(0.06 * RATE))
    x = x[a:b].copy()
    fade_in, fade_out = int(0.008 * RATE), int(0.03 * RATE)
    x[:fade_in] *= np.linspace(0, 1, fade_in)
    x[-fade_out:] *= np.linspace(1, 0, fade_out)
    x *= 10 ** ((LEVEL - loudness(x)) / 20)
    top = 10 ** (PEAK / 20)
    # Now and then one syllable stands out. It is leant on softly, so the rest can keep its loudness.
    knee = top * 0.7
    over = np.abs(x) > knee
    x[over] = np.sign(x[over]) * (knee + (top - knee) * np.tanh((np.abs(x[over]) - knee) / (top - knee)))
    return x.astype(np.float32)


class Voice:
    def __init__(self, folder, threads):
        import torch
        from kokoro import KModel, KPipeline

        torch.set_num_threads(threads)
        self.torch = torch
        repo = 'hexgrad/Kokoro-82M'
        model = KModel(repo_id=repo, config=os.path.join(folder, 'config.json'), model=os.path.join(folder, 'kokoro-v1_0.pth')).eval()
        self.pipe = KPipeline(lang_code='a', repo_id=repo, model=model)
        self.voice = torch.load(os.path.join(folder, 'af_heart.pt'), weights_only=True)

    def say(self, text):
        """The words, spoken. A long text comes in parts, with a breath between them."""
        self.torch.manual_seed(7)
        sounds = [ps for _, ps, _ in self.pipe.en_tokenize(self.pipe.g2p(text)[1])]
        if len(sounds) == 1 and len(sounds[0]) < SHORT:
            return self.short(sounds[0].strip())
        parts = [r.audio.numpy() for r in self.pipe(text, voice=self.voice, speed=SPEED, split_pattern=None)]
        return np.concatenate(parts) if len(parts) > 1 else parts[0]

    def short(self, sounds):
        """A word or two, said after a sentence and cut out of it."""
        model = self.pipe.model
        every = BEFORE + sounds + ('' if sounds[-1] in '.?!,:;' else '.')
        out = model(every, self.voice[len(every) - 1], SPEED, return_output=True)
        x, lasts = out.audio.numpy(), out.pred_dur.numpy()
        # How long each sound lasts, in steps of 25 ms, with a step of quiet at either end that is counted too.
        begins = int(lasts[: 1 + sum(c in model.vocab for c in BEFORE)].sum()) * RATE // 40
        n = RATE // 100
        env = np.sqrt(np.convolve(x ** 2, np.ones(n) / n, mode='same'))
        a = max(0, begins - RATE * 3 // 20)
        cut = a + int(np.argmin(env[a : begins + RATE // 40]))
        if env[cut] > 0.003:
            raise ValueError(f'no pause before "{sounds}"')
        return x[cut:]


def record(todo, folder, threads):
    import soundfile as sf

    voice = Voice(folder, threads)
    t0, spoken = time.time(), 0.0
    for i, line in enumerate(todo):
        x = finish(voice.say(line['read']))
        spoken += len(x) / RATE
        path = os.path.join(OUT, line['name'] + '.mp3')
        with open(path + '.part', 'wb') as f:
            sf.write(f, x, RATE, format='MP3', subtype='MPEG_LAYER_III', bitrate_mode='VARIABLE', compression_level=0.8)
        os.replace(path + '.part', path)
        with open(MADE, 'a', encoding='utf8') as f:
            f.write(f"{line['name']} {line['read']}\n")
        if i % 50 == 49 or i == len(todo) - 1:
            print(f'{i + 1} of {len(todo)}, {spoken / 60:.1f} minutes of speech in {(time.time() - t0) / 60:.1f}', flush=True)


def plain(text):
    """Words to compare by: numbers as digits, and the names of notes that are heard as other words."""
    t = re.sub(r'\[([^\]]+)\]\([^)]*\)', r'\1', text).lower()
    digits = {w: str(i) for i, w in enumerate('zero one two three four five six seven eight nine ten eleven twelve'.split())}
    t = re.sub(r'[^a-z0-9 ]', ' ', t.replace("'", '').replace('ñ', 'n').replace('é', 'e').replace('ü', 'u'))
    same = {'to': '2', 'too': '2', 'for': '4', 'won': '1', 'ate': '8', 'see': 'c', 'be': 'b', 'dee': 'd', 'gee': 'g', 'hey': 'a', 'ay': 'a', 'ii': '2', 'baseline': 'bassline', 'base': 'bass', 'cord': 'chord', 'chords': 'chord', 'cords': 'chord', 'bar': 'barre', 'colour': 'color', 'practise': 'practice', 'practised': 'practiced', 'okay': 'ok'}
    return [digits.get(w, same.get(w, w)) for w in t.split()]


def check(todo, threads):
    """
    Listens to the recordings, and prints the words heard wherever they are not
    those that were meant. It hears half a minute at a time whatever is in it,
    and short words better among others, so the short ones are heard together.
    """
    from difflib import SequenceMatcher
    import soundfile as sf
    from faster_whisper import WhisperModel
    from scipy.signal import resample_poly

    ears = WhisperModel('small.en', device='cpu', compute_type='int8', cpu_threads=threads)
    rate, gap, longest = 16000, 0.8, 27.0
    wrong = 0

    def listen(batch):
        nonlocal wrong
        sound = np.concatenate([np.concatenate([np.zeros(int(gap / 2 * rate), np.float32), x, np.zeros(int(gap / 2 * rate), np.float32)]) for _, x in batch])
        ends = np.cumsum([len(x) / rate + gap for _, x in batch])
        heard = [[] for _ in batch]
        for part in ears.transcribe(sound, beam_size=2, condition_on_previous_text=False, word_timestamps=True)[0]:
            for w in part.words:
                heard[min(len(batch) - 1, int(np.searchsorted(ends, (w.start + w.end) / 2)))].append(w.word)
        for (line, _), words in zip(batch, heard):
            a, b = plain(line['read']), plain(''.join(words))
            if ''.join(a) != ''.join(b):
                wrong += 1
                print(f"{SequenceMatcher(None, a, b).ratio():.2f} {line['name']} | {' '.join(a)} | {' '.join(b)}", flush=True)

    batch, held = [], 0.0
    for line in todo:
        x = sf.read(os.path.join(OUT, line['name'] + '.mp3'), dtype='float32')[0]
        x = resample_poly(x, 2, 3).astype(np.float32)
        if batch and held + len(x) / rate + gap > longest:
            listen(batch)
            batch, held = [], 0.0
        batch.append((line, x))
        held += len(x) / rate + gap
    if batch:
        listen(batch)
    print(f'{wrong} of {len(todo)} heard differently', flush=True)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('model')
    ap.add_argument('--check', action='store_true', help='listen to the recordings instead of making them')
    ap.add_argument('--only', help='only lines that match this pattern')
    ap.add_argument('--part', default='1/1', help='one part of the work, such as 2/3, to run several at once')
    ap.add_argument('--threads', type=int, default=4)
    a = ap.parse_args()
    os.makedirs(OUT, exist_ok=True)
    every = lines()
    n, of = map(int, a.part.split('/'))
    chosen = [x for x in every if not a.only or re.search(a.only, x['text'])][n - 1::of]
    if a.check:
        return check(chosen, a.threads)

    before = made()
    todo = [x for x in chosen if before.get(x['name']) != x['read'] or not os.path.exists(os.path.join(OUT, x['name'] + '.mp3'))]
    print(f"{len(every)} lines, {len(todo)} to record", flush=True)
    if todo:
        record(todo, a.model, a.threads)
    if of > 1 or a.only:
        return
    names = {x['name'] for x in every}
    for f in os.listdir(OUT):
        if f[:-4] not in names:
            os.remove(os.path.join(OUT, f))
    done = made()
    with open(MADE, 'w', encoding='utf8') as f:
        f.writelines(f'{name} {done[name]}\n' for name in sorted(names))
    with open(LIST, 'w', encoding='utf8') as f:
        f.write('/**\n * The recordings of the teacher\'s voice there are, eight letters a name, one after the other.\n * Written by scripts/guitar-voice/make.py. See words.ts for how a line finds its recordings.\n */\n')
        f.write(f"export const VOICE = '{''.join(sorted(names))}';\n")
    size = sum(os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT))
    print(f'{len(names)} recordings, {size / 1e6:.1f} MB')


if __name__ == '__main__':
    sys.exit(main())
