# 勝利・敗北のジングルを合成して assets/sound/bgm-win.wav / bgm-lose.wav に書き出す(標準ライブラリだけ・オリジナル曲)
# 使い方: python scripts/make-jingles.py
import math, random, struct, wave, os

SR = 22050
random.seed(7)

def midi(n):  # MIDI ノート番号 → 周波数
    return 440.0 * 2 ** ((n - 69) / 12)

def env(t, dur, a=0.01, r=0.25):
    if t < a: return t / a
    if t > dur - r: return max(0.0, (dur - t) / r)
    return 1.0

def tone(buf, start, dur, note, vol, harm, decay=0.0, vib=0.0, r=0.25):
    f = midi(note)
    i0 = int(start * SR)
    for i in range(int(dur * SR)):
        t = i / SR
        ph = 2 * math.pi * f * t + vib * math.sin(2 * math.pi * 5.5 * t) * min(1, t * 2)
        s = sum(a * math.sin(k * ph) for k, a in harm)
        e = env(t, dur, r=r) * (math.exp(-decay * t) if decay else 1.0)
        j = i0 + i
        if j < len(buf): buf[j] += s * e * vol

def noise(buf, start, dur, vol, decay):
    i0 = int(start * SR)
    last = 0.0
    for i in range(int(dur * SR)):
        t = i / SR
        last = 0.6 * last + 0.4 * random.uniform(-1, 1)
        j = i0 + i
        if j < len(buf): buf[j] += last * vol * math.exp(-decay * t)

def kick(buf, start, vol=0.5):
    i0 = int(start * SR)
    for i in range(int(0.25 * SR)):
        t = i / SR
        f = 120 * math.exp(-18 * t) + 45
        j = i0 + i
        if j < len(buf): buf[j] += math.sin(2 * math.pi * f * t) * math.exp(-10 * t) * vol

BRASS = [(1, 1.0), (2, 0.55), (3, 0.35), (4, 0.2), (5, 0.12), (6, 0.06)]
SOFT = [(1, 1.0), (2, 0.18), (3, 0.06)]
BELL = [(1, 1.0), (2, 0.3), (3.01, 0.15), (4.2, 0.08)]

def write(path, buf, level=0.7):
    peak = max(1e-9, max(abs(x) for x in buf))
    g = level / peak
    # 終わりを短くフェードして切れ目のノイズを防ぐ
    fade = int(0.05 * SR)
    for i in range(fade): buf[-1 - i] *= i / fade
    with wave.open(path, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes(b''.join(struct.pack('<h', int(max(-1, min(1, x * g)) * 32767)) for x in buf))

def win():
    L = 5.2; buf = [0.0] * int(L * SR)
    q = 0.14  # 8分の3連くらいの細かい刻み
    # 上り調子の駆け上がり(ハ長調)
    run = [60, 64, 67, 72, 67, 72, 76]
    for k, n in enumerate(run):
        tone(buf, k * q, q * 1.1, n, 0.22, BRASS, r=0.04)
    kick(buf, 0); noise(buf, 0, 0.3, 0.12, 14)
    t = len(run) * q
    # ファンファーレ: タ・タ・ターン
    for k, (n, d) in enumerate([(72, 0.18), (72, 0.18), (79, 0.62)]):
        tone(buf, t, d * 0.95, n, 0.3, BRASS, vib=0.004 if d > 0.5 else 0, r=0.06)
        tone(buf, t, d * 0.95, n - 5, 0.18, BRASS, r=0.06)
        t += d
    kick(buf, t - 0.62); noise(buf, t - 0.62, 0.4, 0.15, 10)
    # 終止: F → G → C の和音で締める
    for chord, d in [([65, 69, 72, 77], 0.36), ([67, 71, 74, 79], 0.36)]:
        for n in chord: tone(buf, t, d * 0.95, n, 0.12, BRASS, r=0.05)
        tone(buf, t, d * 0.95, chord[0] - 24, 0.25, SOFT, r=0.05)
        kick(buf, t, 0.35); t += d
    final = [60, 64, 67, 72, 76]
    dur = L - t
    for n in final: tone(buf, t, dur, n, 0.13, BRASS, decay=0.5, vib=0.003, r=1.2)
    tone(buf, t, dur, 36, 0.3, SOFT, decay=0.6, r=1.2)
    for k, n in enumerate([84, 88, 91, 96]):  # きらきら
        tone(buf, t + k * 0.07, 1.6, n, 0.07, BELL, decay=2.5, r=0.5)
    kick(buf, t, 0.6); noise(buf, t, 1.2, 0.18, 3)
    return buf

def lose():
    L = 5.6; buf = [0.0] * int(L * SR)
    # イ短調でゆっくり下がる旋律 + 静かな和音
    mel = [(76, 0.55), (74, 0.55), (72, 0.55), (71, 0.9), (69, 0.5), (68, 0.5), (69, 1.6)]
    pads = [([57, 60, 64], 1.1), ([53, 57, 60], 1.1), ([52, 56, 59], 1.4), ([45, 52, 57, 60], 2.0)]
    t = 0.0
    for chord, d in pads:
        for n in chord: tone(buf, t, d + 0.3, n, 0.09, SOFT, r=0.6)
        t += d
    t = 0.05
    for n, d in mel:
        tone(buf, t, d * 0.98, n, 0.26, SOFT, vib=0.006, decay=0.4, r=min(0.5, d * 0.5))
        t += d
    return buf

here = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'sound')
write(os.path.join(here, 'bgm-win.wav'), win())
write(os.path.join(here, 'bgm-lose.wav'), lose(), 0.4)   # 負けは控えめ
print('ok')
