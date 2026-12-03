# 먹먹한 장전 소리를 선명하게 보정한 V.4 만들기 (원본 V.2·V.3 파일은 그대로 둔다)
#   python3 tools/brighten_mech.py      (numpy, scipy 필요. games/frontline 에서 실행)
#   순서: 저음 정리 → 뭉친 중저음 깎기 → 존재감·고음 올리기 → 잘려 나간 고음 만들어 넣기 → 타격 순간 강조 → 음량 맞춤
import wave, numpy as np
from scipy import signal
D = 'content/sounds/'
SR = 44100
# 이름 → (원본 파일, 보정 세기 0~1)
SRC = {k: (f'mech_{k}_v_3.wav', s) for k, s in
       dict(magout=0.8, magin=1.0, bolt=1.0, boltback=1.0, boltfwd=1.0, cylload=1.0, beltin=1.0).items()}
SRC['shell'] = ('mech_shell_v_2.wav', 0.9)

def rd(f):
    with wave.open(D + f) as w:
        assert w.getframerate() == SR and w.getsampwidth() == 2
        x = np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(float) / 32768
        return x.reshape(-1, w.getnchannels()).mean(axis=1)
def biquad(x, kind, f, db, q=0.9):  # RBJ 쿡북: 'peak' | 'highshelf'
    A = 10 ** (db / 40); w = 2 * np.pi * f / SR; c = np.cos(w); al = np.sin(w) / (2 * q)
    if kind == 'peak':
        b = [1 + al * A, -2 * c, 1 - al * A]; a = [1 + al / A, -2 * c, 1 - al / A]
    else:
        r = 2 * np.sqrt(A) * al
        b = [A * ((A + 1) + (A - 1) * c + r), -2 * A * ((A - 1) + (A + 1) * c), A * ((A + 1) + (A - 1) * c - r)]
        a = [(A + 1) - (A - 1) * c + r, 2 * ((A - 1) - (A + 1) * c), (A + 1) - (A - 1) * c - r]
    return signal.lfilter(np.array(b) / a[0], np.array(a) / a[0], x)
def filt(x, kind, f, n=2): return signal.sosfilt(signal.butter(n, np.array(f) / (SR / 2), kind, output='sos'), x)
def env(x, ms): k = np.exp(-1 / (ms / 1000 * SR)); return signal.lfilter([1 - k], [1, -k], np.abs(x))
rms = lambda x: np.sqrt(np.mean(x ** 2)) + 1e-12

for name, (src, s) in SRC.items():
    x = rd(src)
    y = filt(x, 'highpass', 110)
    y = biquad(y, 'peak', 420, -6 * s, 0.9)
    y = biquad(y, 'peak', 3200, 4 * s, 0.8)
    y = biquad(y, 'highshelf', 5500, 6 * s, 0.7)
    # 고음 만들기: 2.5~7kHz 를 일그러뜨려 생긴 배음 중 7kHz 위만 더한다
    band = filt(y, 'bandpass', [2500, 7000])
    air = filt(np.abs(band), 'highpass', 7500, 4)
    y = y + air * (rms(y) / rms(air)) * 0.3 * s
    # 타격 강조: 소리가 갑자기 커지는 순간만 키운다
    fast, slow = env(y, 1.5), env(y, 30)
    y = y * (1 + 0.9 * s * np.clip(fast / (slow + 1e-6) - 1, 0, 1.2))
    # 음량: 원본과 비슷한 크기로, 튀는 정점은 부드럽게 눌러 담는다
    y *= rms(x) / rms(y) * 1.05
    y = np.where(np.abs(y) > 0.7, np.sign(y) * (0.7 + 0.27 * np.tanh((np.abs(y) - 0.7) / 0.27)), y)
    n = int(0.015 * SR); y[-n:] *= np.linspace(1, 0, n) ** 2
    out = f'mech_{name}_v_4.wav'
    with wave.open(D + out, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((np.clip(y, -1, 1) * 32767).astype(np.int16).tobytes())
    def share(z):
        S = np.abs(np.fft.rfft(z)) ** 2; f = np.fft.rfftfreq(len(z), 1 / SR)
        return f'중저음 {100 * S[f < 700].sum() / S.sum():3.0f}% 고음(6k+) {100 * S[f >= 6000].sum() / S.sum():3.0f}% 중심 {(f * S).sum() / S.sum():5.0f}Hz'
    print(f'{name:8} {share(x)}  →  {share(y)}  rms {20*np.log10(rms(x)):.0f}→{20*np.log10(rms(y)):.0f} peak {np.abs(y).max():.2f}')

# 비교용: 랜서 AR 장전 순서를 예전 → 새 소리로 이어 붙인 파일
seq = [(0.2, 'magout'), (0.56, 'magin'), (0.72, 'boltback'), (0.88, 'boltfwd')]
def track(get):
    t = np.zeros(int(2.4 * SR))
    for p, k in seq:
        z = get(k) * 0.95; i = int(p * 1.9 * SR); t[i:i + len(z)] += z[:len(t) - i]
    return t
both = np.concatenate([track(lambda k: rd(SRC[k][0])), np.zeros(SR // 2), track(lambda k: rd(f'mech_{k}_v_4.wav'))])
with wave.open('/tmp/reload_before_after.wav', 'wb') as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((np.clip(both, -1, 1) * 32767).astype(np.int16).tobytes())
