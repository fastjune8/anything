# 사용자가 준 녹음(임시)에서 게임용 소리 조각 만들기 — 2026-11-29
import wave, numpy as np, os
from scipy import signal
SR = 44100
def rd(f):
    w = wave.open(f); return np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(float) / 32768
def save(name, y, peak=0.89, rms_db=None):
    y = y - np.mean(y)
    if rms_db is not None:
        sos = signal.butter(2, 200 / 22050, 'high', output='sos'); xw = signal.sosfilt(sos, y)
        r = np.sqrt(np.mean(xw[:int(.15 * SR)] ** 2)) + 1e-9
        y = y * min(10 ** (rms_db / 20) / r, 0.95 / np.abs(y).max())
    else: y = y / np.abs(y).max() * peak
    os.makedirs('rec', exist_ok=True)
    with wave.open('rec/' + name, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((np.clip(y, -1, 1) * 32767).astype(np.int16).tobytes())
def fadeout(y, n_s=0.03):
    n = int(n_s * SR); y = y.copy(); y[-n:] *= np.linspace(1, 0, n) ** 2; return y
def cut(x, a, b, pre=0.003, fo=0.03):
    y = x[max(0, int((a - pre) * SR)):int(b * SR)].copy()
    n = int(pre * SR); y[:n] *= np.linspace(0, 1, n)
    return fadeout(y, fo)
def onsets(x, hp=800, thr=0.25, dist=0.03):
    e = np.abs(signal.hilbert(signal.sosfilt(signal.butter(2, hp / 22050, 'high', output='sos'), x)))
    e = signal.sosfilt(signal.butter(2, 60 / 22050, output='sos'), e)
    pk, _ = signal.find_peaks(e, height=e.max() * thr, distance=int(dist * SR), prominence=e.max() * 0.15)
    st = []
    for p in pk:  # 공격 시작: 정점 앞 15ms 안에서 정점의 10% 를 처음 넘는 곳
        k = p; lo = max(0, p - int(0.015 * SR))
        while k > lo and e[k] > e[p] * 0.1: k -= 1
        st.append(k / SR)
    return np.array(st)
def resample(y, rate): return signal.resample(y, int(len(y) / rate))

AR = rd('e2a93cd5-tfile_4.wav'); AUTO = rd('e8c70322-______2.wav'); SNIPE = rd('4886dae3-tfile_1.wav')
REV = rd('75281565-tfile.wav'); PIST = rd('fb95d267-tfile_2.wav'); RELOAD = rd('22b2158c-_______.wav'); HANDLE = rd('336c4696-tfile_3.wav')

def auto_shots(x, name, tail_from, n=3, gapk=0.95, tail_gain=0.35, rate=1.0, bass_db=0):
    """연사 녹음 → 한 발씩: 각 발(다음 발 직전까지) + 녹음 끝(사격이 멈춘 뒤)의 꼬리를 약하게"""
    on = onsets(x); gap = np.median(np.diff(on))
    tail = x[int(tail_from * SR):int((tail_from + 0.9) * SR)].copy(); tail *= np.exp(-np.arange(len(tail)) / (0.3 * SR))
    picks = np.linspace(2, len(on) - 4, n).astype(int)
    for i, k in enumerate(picks):
        a = on[k]; y = cut(x, a, a + gap * gapk, fo=0.02)
        y = np.concatenate([y, np.zeros(len(tail))]); g = int(gap * gapk * 0.6 * SR)
        y[g:g + len(tail)] += tail[:len(y) - g] * tail_gain * np.abs(y).max() / (np.abs(tail).max() + 1e-9)
        if bass_db: y = y + signal.sosfilt(signal.butter(2, 150 / 22050, output='sos'), y) * (10 ** (bass_db / 20) - 1)
        if rate != 1: y = resample(y, rate)
        save(f'{name}_{i + 1}.wav', fadeout(y, 0.08))
    return gap

print('AR gap', auto_shots(AR, 'ar_lancer_shot_v_2', 2.62))
print('SMG gap', auto_shots(AUTO, 'smg_hornet_shot_v_2', 3.35, tail_gain=0.3))
print('LMG gap', auto_shots(AR, 'lmg_buffalo_shot_v_2', 2.62, rate=0.88, bass_db=4, tail_gain=0.45))
# 저격총: 한 발 + 긴 꼬리
s0 = onsets(SNIPE)[0]
for i, r in enumerate([1.0, 0.97, 1.03]): save(f'sr_longbow_shot_v_2_{i + 1}.wav', fadeout(resample(cut(SNIPE, s0, s0 + 2.4), r), 0.4))
# 리볼버: 2.05 초의 한 발
s0 = [t for t in onsets(REV) if t > 1.5][0]
for i, r in enumerate([0.9, 0.87, 0.93]): save(f'pt_viper_shot_v_2_{i + 1}.wav', fadeout(resample(cut(REV, s0, s0 + 0.95), r), 0.25))
# 아킴보 권총: 2.0 초의 한 발 (짧게)
s0 = [t for t in onsets(PIST) if t > 1.5][0]
for i, r in enumerate([1.0, 0.97, 1.03]): save(f'pt_talon_shot_v_2_{i + 1}.wav', fadeout(resample(cut(PIST, s0, s0 + 0.45), r), 0.15))

# ---- 기계음 (RMS -18 dB 로 맞춤)
M = lambda k, y: save(f'mech_{k}_v_3.wav', y, rms_db=-18)
M('magout', cut(RELOAD, 0.52, 0.80, fo=0.03))
M('magin', cut(RELOAD, 1.37, 1.66, fo=0.03))
M('bolt', cut(RELOAD, 1.74, 2.06, fo=0.04))
M('boltback', cut(RELOAD, 1.74, 1.86, fo=0.02))
M('boltfwd', cut(RELOAD, 1.86, 2.06, fo=0.04))
M('slide', cut(PIST, 0.30, 0.45, fo=0.03))           # 권총 슬라이드 (두 번째 철컥)
M('cylopen', cut(REV, 0.09, 0.16, fo=0.02))
M('hammer', cut(REV, 0.165, 0.30, fo=0.02))
M('cylclose', cut(REV, 0.40, 0.52, fo=0.03))
M('eject', np.concatenate([cut(REV, 0.165, 0.23, fo=0.01), cut(REV, 0.09, 0.15, fo=0.01) * 0.7]))
M('cylload', cut(RELOAD, 1.37, 1.50, fo=0.02))
M('coveropen', cut(HANDLE, 0.18, 0.45, fo=0.04))
M('coverclose', cut(HANDLE, 0.55, 0.75, fo=0.04))
M('beltin', cut(HANDLE, 0.83, 1.25, fo=0.08))
M('dry', cut(REV, 0.235, 0.29, fo=0.015))
M('draw', cut(PIST, 0.09, 0.22, fo=0.04))
print('ok')
