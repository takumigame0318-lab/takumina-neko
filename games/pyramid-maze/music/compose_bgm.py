"""『砂に眠る回廊』の譜面とチップ音源。すべての波形をここで合成する。"""
from functools import lru_cache
from pathlib import Path
import sys

import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt


RATE = 44100
BPM = 96
BEAT = 60 / BPM
STEP = BEAT / 4
BARS = 32
SAMPLES = round(BARS * 4 * BEAT * RATE)
OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("sleeping-corridor.wav")
NAMES = {"C": 0, "D": 2, "Eb": 3, "E": 4, "F#": 6, "G": 7, "A": 9, "Bb": 10}


def pitch(name):
    return (int(name[-1]) + 1) * 12 + NAMES[name[:-1]]


# 各セルは「小節内の16分位置 音高 長さ」。休符も旋律の一部にする。
MELODY = [
    "2 D4 4, 7 Eb4 1, 8 F#4 3, 13 Eb4 2",
    "0 D4 6, 9 A3 2, 12 C4 3",
    "2 D4 3, 6 Eb4 3, 10 G4 2, 13 F#4 2",
    "0 Eb4 5, 8 D4 4",
    "2 A4 3, 6 Bb4 1, 7 A4 3, 12 F#4 3",
    "0 G4 4, 6 Eb4 2, 10 D4 5",
    "3 C4 2, 6 D4 3, 11 Eb4 1, 12 F#4 2",
    "0 Eb4 6, 12 A3 2",
    "2 D4 4, 7 Eb4 1, 8 F#4 4, 14 A4 1",
    "0 G4 5, 8 F#4 2, 11 Eb4 3",
    "2 G4 2, 5 A4 2, 8 Bb4 4, 13 A4 2",
    "0 G4 4, 6 Eb4 4, 12 D4 3",
    "1 A4 4, 7 Bb4 1, 8 D5 4, 13 C5 2",
    "0 Bb4 5, 7 G4 2, 10 Eb4 4",
    "0 D4 3, 5 Eb4 2, 8 F#4 2, 11 Eb4 2, 14 C4 1",
    "0 D4 8",
    "4 A4 5, 11 Bb4 2, 14 A4 1",
    "1 G4 3, 6 Eb4 3, 11 G4 3",
    "2 Bb4 4, 8 C5 2, 11 D5 3",
    "0 C5 5, 8 Bb4 3, 13 G4 2",
    "2 A4 3, 6 Bb4 1, 7 A4 2, 10 F#4 4",
    "0 G4 5, 7 Eb4 3, 12 D4 3",
    "4 F#4 3, 8 G4 2, 11 Eb4 2",
    "0 Eb4 5, 8 A3 3",
    "2 D4 4, 7 Eb4 1, 8 F#4 3, 13 Eb4 2",
    "0 D4 4, 7 A3 1, 8 C4 3, 13 D4 2",
    "2 G4 3, 7 A4 1, 8 Bb4 3, 12 A4 2",
    "0 G4 6, 9 F#4 2, 12 Eb4 3",
    "1 D5 5, 8 C5 2, 11 A4 3",
    "0 Bb4 4, 6 G4 3, 11 Eb4 3",
    "2 F#4 4, 8 Eb4 3, 13 C4 2",
    "0 D4 6, 12 A3 2, 15 C4 0.65",
]

# 低音、分散和音の構成音。Dのペダルと半音上のEbを行き来する。
D = ("D2", ("D4", "A3", "F#4", "A4"))
EB = ("Eb2", ("Eb4", "Bb3", "G4", "Bb4"))
GM = ("G2", ("G3", "D4", "Bb3", "G4"))
CM = ("C2", ("C4", "G3", "Eb4", "G4"))
BB = ("Bb1", ("Bb3", "F#4", "D4", "Bb4"))
AS = ("A1", ("A3", "Eb4", "C4", "G4"))
HARMONY = [D,D,EB,D, D,GM,CM,AS, D,EB,GM,EB, D,BB,AS,D,
           GM,EB,BB,CM, D,GM,EB,AS, D,D,GM,EB, D,BB,AS,D]
assert len(MELODY) == len(HARMONY) == BARS

buses = {name: np.zeros(SAMPLES, np.float32) for name in ("lead", "pluck", "bass", "drums")}
TABLE = 4096


@lru_cache(None)
def wavetable(midi, shape, duty):
    freq = 440 * 2 ** ((midi - 69) / 12)
    phase = 2 * np.pi * np.arange(TABLE) / TABLE
    partials = min(72, int(9000 / freq))
    wave = np.zeros(TABLE)
    for k in range(1, partials + 1):
        if shape == "tri":
            if k % 2:
                wave += (-1) ** ((k - 1) // 2) * np.sin(k * phase) / k**2
        else:
            wave += 2 * np.sin(np.pi * k * duty) * np.cos(k * (phase - np.pi * duty)) / (np.pi * k)
    wave /= np.max(np.abs(wave))
    return np.round(wave * 63) / 63


def place(bus, pos, samples):
    start = round(pos * STEP * RATE) % SAMPLES
    count = min(len(samples), SAMPLES - start)
    buses[bus][start:start + count] += samples[:count]
    if count < len(samples):
        buses[bus][:len(samples) - count] += samples[count:]


def note(bus, pos, name, length, volume, duty=.25):
    midi = pitch(name)
    t = np.arange(round(length * STEP * RATE)) / RATE
    vib = np.zeros_like(t)
    if bus == "lead":
        vib = .0026 * np.minimum(1, np.maximum(0, (t - .17) * 5)) * np.sin(2 * np.pi * 4.65 * t)
        attack, decay, sustain, release = .012, .16, .55, .045
    elif bus == "bass":
        attack, decay, sustain, release = .008, .19, .69, .048
    else:
        attack, decay, sustain, release = .005, .088, .15, .044
    frequency = 440 * 2 ** ((midi - 69) / 12)
    phases = np.cumsum(1 + vib) * frequency / RATE
    wave = wavetable(midi, "tri" if bus == "bass" else "pulse", duty)
    tone = wave[(phases * TABLE).astype(int) % TABLE]
    age = np.maximum(t - attack, 0)
    envelope = np.minimum(1, t / attack) * (sustain + (1 - sustain) * np.exp(-age / decay))
    envelope *= np.clip((t[-1] - t) / release, 0, 1)
    place(bus, pos, volume * tone * envelope)


# 15ビットのシフトレジスタ。乱数録音や外部サンプルは使わない。
lfsr = np.zeros(32767)
register = 1
for i in range(len(lfsr)):
    lfsr[i] = 1 if register & 1 else -1
    tap = (register ^ (register >> 1)) & 1
    register = (register >> 1) | (tap << 14)


def percussion(pos, kind, amp):
    duration, clock, fade = {"sand": (.068, 12500, .017), "stone": (.125, 4200, .032),
                              "kick": (.15, 1850, .047), "brush": (.14, 9200, .041)}[kind]
    t = np.arange(round(duration * RATE)) / RATE
    noise = lfsr[(int(pos * 197) + (t * clock).astype(int)) % len(lfsr)]
    if kind == "kick":
        ph = 2 * np.pi * (47 * t + 64 * .026 * (1 - np.exp(-t / .026)))
        wave = .88 * (2 / np.pi) * np.arcsin(np.sin(ph)) + .12 * noise * np.exp(-t / .008)
    elif kind == "stone":
        wave = .40 * noise + .60 * np.sin(2 * np.pi * (295 * t + 2 * (1 - np.exp(-t / .023))))
    else:
        wave = np.r_[0, np.diff(noise)] * .55
    env = np.minimum(1, t / .0025) * np.exp(-t / fade) * np.minimum(1, (t[-1] - t) / .008)
    place("drums", pos, wave * amp * env)


for bar, (melody, (root, chord)) in enumerate(zip(MELODY, HARMONY)):
    base = bar * 16
    gallery = 16 <= bar < 24
    for phrase in melody.split(","):
        step, name, length = phrase.split()
        note("lead", base + float(step), name, float(length), .39 if not gallery else .35,
             .25 if not gallery else .375)
    # 三角波の足取り。4小節ごとに最後のアタックを減らして場所を空ける。
    bass_steps = [(0, root, 5.6), (7, root, .74), (8, chord[1][:-1] + "2", 3), (12, root, 2.65)]
    if gallery:
        bass_steps = [(0, root, 7.2), (9, root, 2), (12, chord[0][:-1] + "3", 2.4)]
    if bar % 8 == 7:
        bass_steps = [(0, root, 6.8), (9, "A2", 2), (14, "C3" if bar == 31 else "Eb3", 1.05)]
    for step, name, length in bass_steps:
        note("bass", base + step, name, length, .50 if step == 0 else .38)
    # 同じ和音でも位置と向きを変え、主旋律の休符に返事を入れる。
    plucks = [(1,0), (4,1), (10,2), (14,1)] if bar % 2 == 0 else [(2,1), (5,2), (11,0)]
    if 8 <= bar < 16 or 24 <= bar < 31:
        plucks += [(15, 3)] if bar % 2 else [(6, 3)]
    if gallery:
        plucks = [(2,0), (5,2), (8,1), (10,3), (14,2)] if bar % 2 == 0 else [(3,2),(7,1),(10,0),(13,3)]
    if bar % 8 == 7:
        plucks = [(2,0), (5,1), (9,2)]
    for step, idx in plucks:
        note("pluck", base + step, chord[idx], 1.28 if idx != 3 else 1.62,
             .19 if idx != 3 else .12, .125)
    percussion(base, "kick", .43)
    if bar % 4 != 3:
        percussion(base + (10 if bar % 2 else 8), "kick", .30)
    for step in ([4,12] if not gallery else [12]):
        percussion(base + step, "stone", .14 if step == 4 else .19)
    for step in ([2,6,10,14] if not gallery else [6,14]):
        if bar % 8 == 7 and step > 10:
            continue
        percussion(base + step, "sand", .075 if step % 8 == 2 else .102)
    if bar % 8 == 6:
        percussion(base + 15, "brush", .11)


def circular_filter(samples, hz):
    pad = RATE // 5
    return sosfilt(butter(2, hz, fs=RATE, output="sos"), np.r_[samples[-pad:], samples])[pad:]


def echo(samples, beats):
    return np.roll(samples, round(beats * BEAT * RATE))


lead = circular_filter(buses["lead"], 4500)
pluck = circular_filter(buses["pluck"], 4750)
bass = circular_filter(buses["bass"], 2250)
drums = circular_filter(buses["drums"], 5700)
center = bass + drums
# 短い反射を左右でずらす。周回の端でも残響を切らない。
left = center + .96 * lead + .71 * pluck + .15 * echo(lead, .75) + .12 * echo(pluck, .50)
right = center + .83 * lead + 1.00 * pluck + .12 * echo(lead, .50) + .10 * echo(pluck, .75)
stereo = np.column_stack((left, right))
stereo -= stereo.mean(axis=0)
stereo *= .86 / np.max(np.abs(stereo))
OUT.parent.mkdir(parents=True, exist_ok=True)
wavfile.write(OUT, RATE, np.rint(stereo * 32767).astype(np.int16))
print(f"{OUT.name}: {BARS} bars, {BPM} BPM, {len(stereo)/RATE:.2f}s")
