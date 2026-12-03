# FRONTIER weapon sound synthesizer (offline, numpy/scipy) — 2026-11-29
# 방향: "밝은 근미래" 전초기지. 깔끔하고 단단한 총소리 + 살짝 근미래 기계 느낌(짧은 금속 울림·서보·전기 징).
# 층: crack(초음속/총구 터짐) · body(화약 폭발 대역 잡음) · punch(저음 펀치, 음높이 내려감) · mech(작동 금속음)
#     · zing(근미래 맛, 아주 약하게) · tail(실외 울림 + 벽 반사). 모노, 44.1 kHz, 16-bit.
import numpy as np, wave, os, sys
from scipy import signal

SR = 44100
OUT = sys.argv[1] if len(sys.argv) > 1 else 'out'
os.makedirs(OUT, exist_ok=True)


def T(d): return np.arange(int(d * SR)) / SR


def sos(kind, f, order=2):
    f = np.atleast_1d(np.array(f, float)) / (SR / 2)
    f = np.clip(f, 1e-4, 0.999)
    return signal.butter(order, f if len(f) > 1 else f[0], kind, output='sos')


def filt(x, kind, f, order=2): return signal.sosfilt(sos(kind, f, order), x)


def env(t, tau, att=0.0004):
    a = np.clip(t / att, 0, 1) if att > 0 else 1
    return a * np.exp(-t / tau)


def place(buf, x, at):
    i = int(at * SR)
    if i >= len(buf): return
    n = min(len(x), len(buf) - i)
    buf[i:i + n] += x[:n]


def sat(x, drive):
    return np.tanh(x * drive) / np.tanh(drive)


class R:  # random helpers per variant
    def __init__(self, seed): self.g = np.random.default_rng(seed)
    def n(self, k): return self.g.standard_normal(k)
    def j(self, v, p=0.04): return v * (1 + self.g.uniform(-p, p))


# ---------------------------------------------------------------- layers
def crack(r, dur=0.0015, amp=1.0, hp=1800):
    """초음속 균열 / 총구 터짐: N-파 + 아주 짧은 고역 잡음"""
    t = T(0.012)
    nw = np.zeros_like(t); k = int(dur * SR)
    nw[:k] = np.linspace(1, -1, k)
    x = nw + 0.6 * r.n(len(t)) * env(t, 0.0018, 0.0001)
    return amp * filt(x, 'highpass', hp)


def body(r, lo, hi, tau, dur, amp=1.0, drive=2.0, sweep=0.6):
    """화약 폭발 대역 잡음: 대역이 시간에 따라 내려간다 (밝게 터지고 어둡게 사그라짐)"""
    dur = max(dur, tau * 3.2 * 4.5)
    t = T(dur)
    x = r.n(len(t))
    a = filt(x, 'bandpass', [lo, hi], 2)
    b = filt(x, 'bandpass', [lo * sweep, hi * sweep * 0.6], 2)
    m = np.exp(-t / (tau * 0.7))
    y = (a * m + b * (1 - m)) * env(t, tau, 0.0003)
    y /= np.abs(y).max() + 1e-9
    roar = filt(r.n(len(t)), 'bandpass', [lo * 0.5, hi * 0.35], 2) * env(t, tau * 3.2, 0.002)  # 화약 가스가 퍼지는 둔한 "우르릉"
    y = y + 0.45 * roar / (np.abs(roar).max() + 1e-9)
    y = sat(y / (np.abs(y).max() + 1e-9), drive)
    n = int(len(t) * 0.3); y[-n:] *= np.linspace(1, 0, n) ** 2   # 끝이 뚝 끊기지 않게
    return amp * y


def punch(r, f0, f1, ptau, atau, dur, amp=1.0, drive=2.5):
    """저음 펀치: 음높이가 f0 → f1 로 빠르게 떨어지는 사인 + 포화"""
    t = T(max(dur, atau * 6))
    f = f1 + (f0 - f1) * np.exp(-t / ptau)
    ph = 2 * np.pi * np.cumsum(f) / SR
    y = np.sin(ph) * env(t, atau, 0.0008)
    return amp * sat(y, drive)


def modal(r, freqs, decays, amps, dur=0.25, strike=0.002, amp=1.0):
    """금속 부품 소리: 감쇠하는 비조화 사인 묶음 + 타격 잡음"""
    t = T(max(dur, max(decays) * 5))
    y = np.zeros_like(t)
    for f, d, a in zip(freqs, decays, amps):
        y += a * np.sin(2 * np.pi * r.j(f, 0.02) * t + r.g.uniform(0, 6.28)) * np.exp(-t / d)
    hit = filt(r.n(len(t)), 'highpass', 1500) * env(t, strike, 0.0001)
    y = y * np.clip(t / 0.0002, 0, 1) + 0.8 * hit
    n = int(len(t) * 0.35); y[-n:] *= np.linspace(1, 0, n) ** 2   # 끝 딸깍 방지
    return amp * y / (np.abs(y).max() + 1e-9)


def scrape(r, f0, f1, dur, amp=1.0, q=(0.7, 1.4)):
    """미끄러지는 금속 마찰 (탄창 넣기·노리쇠 당기기)"""
    t = T(dur)
    x = r.n(len(t))
    f = np.geomspace(f0, f1, len(t))
    y = np.zeros_like(t); hop = 256
    for i in range(0, len(t), hop):
        seg = x[max(0, i - 512):i + hop]
        fc = f[i]
        s = signal.sosfilt(sos('bandpass', [fc * q[0], fc * q[1]], 2), seg)[-min(hop, len(t) - i):]
        y[i:i + len(s)] = s
    e = np.sin(np.pi * np.clip(t / dur, 0, 1)) ** 0.7
    return amp * y * e / (np.abs(y * e).max() + 1e-9)


def zing(r, f0, f1, dur, amp=0.1, fm=0.0):
    """근미래 맛: 내려가는 전기 징 (아주 약하게)"""
    t = T(dur)
    f = np.geomspace(f0, f1, len(t))
    ph = 2 * np.pi * np.cumsum(f) / SR
    y = np.sin(ph + fm * np.sin(2 * np.pi * 63 * t)) * env(t, dur / 4, 0.001)
    return amp * y


def whoosh(r, f0, f1, dur, amp=1.0, q=(0.6, 1.6)):
    y = scrape(r, f0, f1, dur, 1.0, q)
    t = T(dur)
    e = np.clip(t / (dur * 0.55), 0, 1) ** 2 * np.exp(-np.clip(t - dur * 0.55, 0, None) / (dur * 0.12))
    return amp * y * e / (np.abs(y * e).max() + 1e-9)


def room(x, rt, wet, early=((0.085, 0.35), (0.13, 0.22), (0.19, 0.12)), damp=2500, seed=7):
    """실외 전초기지 울림: 벽 반사 몇 번 + 어두워지며 사라지는 꼬리"""
    g = np.random.default_rng(seed)
    t = T(rt * 1.3)
    ir = g.standard_normal(len(t)) * np.exp(-6.9 * t / rt)
    lo = filt(ir, 'lowpass', damp)
    hi = filt(ir, 'lowpass', damp * 3)
    k = np.exp(-t / (rt * 0.15))
    ir = hi * k + lo * (1 - k)
    ir[:int(0.012 * SR)] *= np.linspace(0, 1, int(0.012 * SR))
    ir /= np.sqrt(np.sum(ir ** 2)) + 1e-9
    tail = signal.fftconvolve(filt(x, 'highpass', 220), ir)[:len(x) + len(t)]  # 저음은 울리지 않는다 (웅웅거림 방지)
    y = np.zeros(len(tail)); y[:len(x)] += x
    y += wet * tail / (np.abs(tail).max() + 1e-9) * np.abs(x).max()
    smear = g.standard_normal(int(0.006 * SR)) * np.exp(-np.arange(int(0.006 * SR)) / (0.002 * SR))
    ex = signal.fftconvolve(filt(filt(x, 'lowpass', 2300), 'highpass', 180), smear)[:len(x)]
    ex /= np.abs(ex).max() + 1e-9; ex *= np.abs(x).max()
    for d, a in early:
        place(y, ex * a, d)
    return y


def master(y, length, fade=0.08, hp=35, peak=0.89):
    y = filt(y, 'highpass', hp, 2)
    y = y[:int(length * SR)]
    n = int(fade * SR); y[-n:] *= np.linspace(1, 0, n) ** 2
    y = sat(y / (np.abs(y).max() + 1e-9) * 1.15, 1.3)
    return y / (np.abs(y).max() + 1e-9) * peak


def save(name, y):
    p = os.path.join(OUT, name)
    with wave.open(p, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((np.clip(y, -1, 1) * 32767).astype(np.int16).tobytes())
    return p


# ---------------------------------------------------------------- weapons
def shot(r, P):
    L = P['len'] + 0.6
    y = np.zeros(int(L * SR))
    if P.get('crack'): place(y, crack(r, P.get('crack_dur', 0.0015), P['crack'], P.get('crack_hp', 1800)), 0)
    lo, hi = P['body']
    place(y, body(r, r.j(lo), r.j(hi), r.j(P['btau'], 0.06), P['len'], P['bamp'], P.get('drive', 2.0), P.get('sweep', 0.6)), 0.0005)
    f0, f1 = P['punch']
    place(y, punch(r, r.j(f0, 0.03), r.j(f1, 0.03), P['ptau'], P['patau'], P['len'], P['pamp'], P.get('pdrive', 2.5)), 0)
    for (fs, ds, am, at, a) in P.get('mech', []):
        place(y, modal(r, fs, ds, am, 0.2) * a, r.j(at, 0.08))
    if P.get('zing'): z = P['zing']; place(y, zing(r, r.j(z[0]), z[1], z[2], z[3], z[4] if len(z) > 4 else 0.0), z[5] if len(z) > 5 else 0.0)
    if P.get('extra'): P['extra'](r, y)
    y = room(y, P['rt'], P['wet'], P.get('early', ((0.085, 0.3), (0.13, 0.18), (0.19, 0.1))), P.get('damp', 2500), seed=int(r.g.integers(1e6)))
    return master(y, P['len'] + P['rt'] * 0.6, P.get('fade', 0.1))


METAL_SMALL = ([2900, 4300, 6100, 7900], [0.02, 0.014, 0.01, 0.006], [1, 0.7, 0.5, 0.3])
METAL_MID = ([1650, 2550, 3900, 5400], [0.03, 0.022, 0.015, 0.009], [1, 0.8, 0.5, 0.3])
METAL_BIG = ([980, 1730, 2780, 4100], [0.05, 0.035, 0.022, 0.012], [1, 0.8, 0.55, 0.35])

WEAPONS = {
    # 랜서 AR (650rpm): 균형 잡힌 중간 펀치, 노리쇠 덜컥, 근미래 금속 울림 약간
    'ar_lancer': dict(len=0.30, crack=0.55, body=(500, 3800), btau=0.035, bamp=1.0, drive=2.4,
                      punch=(150, 52), ptau=0.012, patau=0.055, pamp=0.5, pdrive=4,
                      mech=[(*METAL_MID, 0.016, 0.22)], zing=(5200, 2400, 0.09, 0.05, 1.5),
                      rt=0.55, wet=0.32),
    # 호넷 SMG (900rpm): 작고 빠르고 날카롭다, 짧은 꼬리
    'smg_hornet': dict(len=0.18, crack=0.45, crack_hp=2500, body=(900, 5200), btau=0.022, bamp=0.95, drive=2.8,
                       punch=(210, 85), ptau=0.008, patau=0.035, pamp=0.38, pdrive=4,
                       mech=[(*METAL_SMALL, 0.012, 0.25)], zing=(6500, 3600, 0.05, 0.04, 2.0),
                       rt=0.35, wet=0.25, early=((0.07, 0.25), (0.11, 0.12))),
    # 롱보우 저격소총: 강한 초음속 균열 + 깊은 저음 + 멀리 굴러가는 메아리, 레일건 같은 징을 살짝
    'sr_longbow': dict(len=0.55, crack=1.0, crack_dur=0.0022, crack_hp=1200, body=(300, 3200), btau=0.07, bamp=1.0, drive=2.2,
                       punch=(110, 34), ptau=0.02, patau=0.13, pamp=0.6, pdrive=4.5,
                       mech=[(*METAL_BIG, 0.03, 0.12)], zing=(3800, 900, 0.35, 0.07, 3.0, 0.005),
                       rt=1.5, wet=0.5, early=((0.11, 0.4), (0.24, 0.28), (0.42, 0.18), (0.7, 0.1)), damp=1800, fade=0.3),
    # 바이퍼 리볼버: 묵직한 매그넘, 실린더 금속 울림이 길게
    'pt_viper': dict(len=0.38, crack=0.7, crack_dur=0.0018, body=(380, 3000), btau=0.05, bamp=1.0, drive=2.6,
                     punch=(130, 42), ptau=0.016, patau=0.09, pamp=0.6, pdrive=4.5,
                     mech=[([1240, 2010, 3150, 4700], [0.12, 0.08, 0.05, 0.03], [1, 0.7, 0.45, 0.25], 0.004, 0.13)],
                     zing=(4200, 1800, 0.14, 0.04, 1.0), rt=0.9, wet=0.4, damp=2200, fade=0.2),
    # 트윈 아킴보 권총 (720rpm): 가볍고 또렷한 권총, 짧은 슬라이드 철컥
    'pt_talon': dict(len=0.16, crack=0.5, crack_hp=2200, body=(700, 4600), btau=0.022, bamp=0.9, drive=2.6,
                     punch=(230, 95), ptau=0.007, patau=0.03, pamp=0.4, pdrive=4,
                     mech=[(*METAL_SMALL, 0.022, 0.3)], zing=(7000, 4200, 0.04, 0.035, 0.0),
                     rt=0.32, wet=0.22, early=((0.07, 0.22), (0.12, 0.1))),
    # 버팔로 LMG (800rpm): 두껍고 낮다, 벨트 덜그럭
    'lmg_buffalo': dict(len=0.26, crack=0.55, body=(380, 3000), btau=0.04, bamp=1.0, drive=2.8,
                        punch=(125, 45), ptau=0.014, patau=0.065, pamp=0.6, pdrive=4.5,
                        mech=[(*METAL_MID, 0.014, 0.2), (*METAL_BIG, 0.04, 0.12)], zing=(4600, 2000, 0.08, 0.04, 1.0),
                        rt=0.6, wet=0.35, damp=2200),
}


# ---------------------------------------------------------------- mechanics
def mech_sounds(r):
    out = {}
    def mix(parts, L):
        y = np.zeros(int(L * SR))
        for x, at in parts: place(y, x, at)
        return master(room(y, 0.18, 0.12, early=(), damp=4000), L, 0.04, hp=120, peak=0.8)
    # 탄창 빼기: 걸쇠 딸깍 + 빠져나오는 마찰
    out['magout'] = mix([(modal(r, *METAL_MID[:3], 0.15) * 0.9, 0.0), (scrape(r, 2200, 900, 0.11) * 0.45, 0.012),
                         (modal(r, [1900, 3300], [0.02, 0.012], [1, 0.5], 0.1) * 0.35, 0.11)], 0.3)
    # 탄창 넣기: 밀어 넣는 마찰 + 단단한 철컥 (두 번 걸림)
    out['magin'] = mix([(scrape(r, 900, 2000, 0.07) * 0.4, 0.0), (modal(r, *METAL_BIG[:3], 0.18), 0.065),
                        (modal(r, *METAL_MID[:3], 0.15) * 0.55, 0.085)], 0.3)
    # 노리쇠: 뒤로 철컥 + 미끄러짐 → 앞으로 철컥 (근미래: 짧은 서보 윙)
    out['bolt'] = mix([(modal(r, *METAL_MID[:3], 0.15) * 0.85, 0.0), (scrape(r, 1800, 1100, 0.08) * 0.4, 0.01),
                       (modal(r, *METAL_BIG[:3], 0.15) * 0.8, 0.1), (scrape(r, 1200, 2100, 0.07) * 0.35, 0.16),
                       (modal(r, *METAL_MID[:3], 0.15), 0.23), (zing(r, 900, 1500, 0.12, 0.08), 0.15)], 0.45)
    # 산탄 한 발 넣기
    out['shell'] = mix([(scrape(r, 1400, 2600, 0.05) * 0.45, 0.0), (modal(r, [1450, 2650, 4100], [0.025, 0.015, 0.01], [1, 0.6, 0.3], 0.1) * 0.85, 0.045)], 0.18)
    # 빈 격발
    out['dry'] = mix([(modal(r, *METAL_SMALL[:3], 0.08), 0.0), (modal(r, [3600, 5200], [0.008, 0.005], [1, 0.5], 0.05) * 0.4, 0.03)], 0.12)
    # 꺼내기: 천 스침 + 걸쇠 + 짧은 기동음
    out['draw'] = mix([(whoosh(r, 700, 2400, 0.16) * 0.5, 0.0), (modal(r, *METAL_SMALL[:3], 0.1) * 0.55, 0.15),
                       (zing(r, 1400, 2600, 0.1, 0.07), 0.13)], 0.32)
    return out


def melee_sounds(r):
    out = {}
    # 나이프: 날카로운 바람 + 끝에 금속 스침
    y = np.zeros(int(0.3 * SR))
    place(y, whoosh(r, 1200, 5200, 0.2, 1.0, (0.7, 1.3)), 0)
    place(y, zing(r, 8200, 5400, 0.08, 0.12), 0.11)
    out['knife'] = master(y, 0.3, 0.05, hp=300, peak=0.8)
    # 쿠나이 던지기: 짧고 빠른 바람 + 사슬/줄 울림
    y = np.zeros(int(0.3 * SR))
    place(y, whoosh(r, 900, 4200, 0.14, 1.0, (0.6, 1.5)), 0)
    place(y, modal(r, [3100, 4700, 6600], [0.05, 0.03, 0.02], [1, 0.6, 0.4], 0.15) * 0.25, 0.1)
    out['kunai'] = master(y, 0.3, 0.05, hp=300, peak=0.8)
    return out


if __name__ == '__main__':
    VARS = 3
    for name, P in WEAPONS.items():
        for v in range(VARS):
            save(f'{name}_shot_v_1_{v + 1}.wav', shot(R(sum(map(ord, name)) * 7 + v * 101), P))
    for k, y in mech_sounds(R(42)).items(): save(f'mech_{k}_v_1.wav', y)
    for k, y in melee_sounds(R(77)).items(): save(f'{k}_swing_v_1.wav', y)
    print('ok')


# ================================================================ V.2 기계음 (2026-11-29)
# V.1 은 사인 울림이 길어 "종·실로폰"처럼 들렸다 → 실제 부품 소리처럼: 잡음을 짧은 공진 필터에 통과시킨 딸깍(3~12 ms),
#   플라스틱·폴리머 몸통의 둔한 "턱", 오돌토돌한 마찰. 사인 울림·전기 징은 뺐다.
def click(r, freqs, decay=0.006, amp=1.0, bright=1.0, dur=0.06):
    t = T(dur); x = np.zeros_like(t)
    exc = r.n(len(t)) * env(t, 0.0012, 0.00005)
    for i, f in enumerate(freqs):
        q = 9.0
        b, a = signal.iirpeak(min(r.j(f, 0.05), SR * 0.45) / (SR / 2), q)
        y = signal.lfilter(b, a, exc) * np.exp(-t / (decay * (1 - 0.12 * i)))
        x += y / (np.abs(y).max() + 1e-9) * (0.85 ** i)
    tr = filt(r.n(len(t)), 'highpass', 3000) * env(t, 0.0007, 0.00003) * 0.8 * bright
    x = x + tr
    n = int(len(t) * 0.3); x[-n:] *= np.linspace(1, 0, n)
    return amp * x / (np.abs(x).max() + 1e-9)


def thunk(r, f=420, decay=0.018, amp=1.0, dur=0.1):
    t = T(dur)
    y = filt(r.n(len(t)), 'bandpass', [f * 0.45, f * 1.8], 2) * env(t, decay, 0.0006)
    y += 0.5 * np.sin(2 * np.pi * f * 0.5 * t) * env(t, decay * 0.8, 0.001)
    n = int(len(t) * 0.3); y[-n:] *= np.linspace(1, 0, n)
    return amp * y / (np.abs(y).max() + 1e-9)


def grit(r, f0, f1, dur, amp=1.0):
    """오돌토돌한 마찰: 대역 잡음에 무작위 알갱이 크기 변화"""
    y = scrape(r, f0, f1, dur, 1.0, (0.6, 1.7))
    t = T(dur)
    g = np.abs(filt(r.n(len(t)), 'lowpass', 160)); g /= g.max() + 1e-9
    y = y * (0.35 + 0.65 * g)
    return amp * y / (np.abs(y).max() + 1e-9)


def mech_sounds_v2(r):
    out = {}
    def mix(parts, L):
        y = np.zeros(int(L * SR))
        for x, at in parts: place(y, x, at)
        y = room(y, 0.12, 0.08, early=(), damp=5000)
        return master(y, L, 0.03, hp=150, peak=0.8)
    S_ = [3400, 5200, 7600]; M_ = [2100, 3300, 4900]; H_ = [1300, 2200, 3600]
    out['magout'] = mix([(click(r, S_, 0.004, 0.7), 0.0),                       # 탄창 버튼
                         (grit(r, 1600, 900, 0.09, 0.45), 0.012),                 # 빠져나옴
                         (thunk(r, 520, 0.012, 0.35), 0.095)], 0.24)              # 손에 툭
    out['magin'] = mix([(grit(r, 900, 1500, 0.06, 0.4), 0.0),                     # 밀어 넣음
                        (thunk(r, 380, 0.02, 0.9), 0.058), (click(r, H_, 0.007, 1.0), 0.058),   # 철컥 (몸통 + 걸쇠)
                        (click(r, M_, 0.004, 0.45), 0.074)], 0.24)
    out['bolt'] = mix([(click(r, M_, 0.005, 0.8), 0.0), (grit(r, 1300, 800, 0.07, 0.4), 0.008),
                       (click(r, H_, 0.008, 0.85), 0.085), (thunk(r, 450, 0.012, 0.4), 0.085),   # 뒤 끝
                       (grit(r, 900, 1400, 0.05, 0.35), 0.15),
                       (thunk(r, 360, 0.02, 0.9), 0.205), (click(r, H_, 0.009, 1.0), 0.205), (click(r, M_, 0.004, 0.4), 0.222)], 0.36)  # 앞으로 쾅
    out['shell'] = mix([(grit(r, 1100, 1700, 0.045, 0.35), 0.0), (thunk(r, 600, 0.012, 0.7), 0.042), (click(r, M_, 0.004, 0.55), 0.044)], 0.14)
    out['dry'] = mix([(click(r, S_, 0.003, 0.9, 1.2), 0.0), (click(r, M_, 0.003, 0.35), 0.012)], 0.08)
    cloth = filt(R(5).n(int(0.16 * SR)), 'bandpass', [500, 2600], 2)
    tt = T(0.16); cloth *= np.sin(np.pi * tt / 0.16) ** 1.5 * (0.5 + 0.5 * np.abs(filt(R(6).n(len(tt)), 'lowpass', 60)) / 0.3)
    out['draw'] = mix([(cloth / np.abs(cloth).max() * 0.55, 0.0), (click(r, M_, 0.005, 0.6), 0.15), (thunk(r, 480, 0.01, 0.3), 0.15)], 0.26)
    return out


if __name__ == '__main__' and len(sys.argv) > 2 and sys.argv[2] == 'mech2':
    for k, y in mech_sounds_v2(R(43)).items(): save(f'mech_{k}_v_2.wav', y)
    print('mech v2 ok')


def mech_sounds_v2_more(r):
    """무기별 장전 순서에 맞춘 부품 소리 (V.2)"""
    out = {}
    def mix(parts, L):
        y = np.zeros(int(L * SR))
        for x, at in parts: place(y, x, at)
        y = room(y, 0.12, 0.08, early=(), damp=5000)
        return master(y, L, 0.03, hp=150, peak=0.8)
    S_ = [3400, 5200, 7600]; M_ = [2100, 3300, 4900]; H_ = [1300, 2200, 3600]
    # 노리쇠를 둘로: 당기기(뒤) / 놓기(앞으로 쾅)
    out['boltback'] = mix([(click(r, M_, 0.005, 0.8), 0.0), (grit(r, 1300, 800, 0.07, 0.4), 0.008),
                           (click(r, H_, 0.008, 0.85), 0.085), (thunk(r, 450, 0.012, 0.4), 0.085)], 0.2)
    out['boltfwd'] = mix([(grit(r, 900, 1400, 0.05, 0.35), 0.0), (thunk(r, 360, 0.02, 0.9), 0.05),
                          (click(r, H_, 0.009, 1.0), 0.05), (click(r, M_, 0.004, 0.4), 0.067)], 0.2)
    # 권총 슬라이드 놓기: 짧고 날카로운 철컥
    out['slide'] = mix([(click(r, [1700, 2800, 4300], 0.007, 1.0), 0.0), (thunk(r, 520, 0.01, 0.5), 0.0),
                        (click(r, S_, 0.003, 0.35), 0.014)], 0.14)
    # 리볼버: 실린더 열기(딸깍 + 짧은 미끄러짐) / 탄피 빼기(황동이 짤랑) / 장전 / 닫기(철컥) / 공이치기(두 단계 딸깍)
    out['cylopen'] = mix([(click(r, M_, 0.004, 0.7), 0.0), (grit(r, 1500, 1100, 0.05, 0.3), 0.01), (click(r, H_, 0.006, 0.6), 0.06)], 0.16)
    brass = [(click(r, [r.j(5200, .15), r.j(7400, .15), r.j(9800, .1)], 0.012, r.j(0.5, .4), 1.0, 0.08), 0.03 + k * r.j(0.035, .5)) for k in range(6)]
    out['eject'] = mix([(grit(r, 1100, 2200, 0.04, 0.4), 0.0)] + brass + [(click(r, [4600, 6900], 0.02, 0.25, 0.5, 0.1), 0.24)], 0.4)
    out['cylload'] = mix([(grit(r, 1200, 1900, 0.06, 0.4), 0.0), (click(r, [2600, 4100, 6200], 0.006, 0.7), 0.055), (thunk(r, 700, 0.008, 0.3), 0.055)], 0.15)
    out['cylclose'] = mix([(thunk(r, 420, 0.016, 0.8), 0.0), (click(r, H_, 0.008, 1.0), 0.0), (click(r, [2900, 4400], 0.004, 0.4), 0.02)], 0.15)
    out['hammer'] = mix([(click(r, [3000, 4700, 7000], 0.004, 0.6), 0.0), (click(r, [2400, 3800, 5600], 0.005, 0.9), 0.045)], 0.12)
    # LMG: 덮개 열기(걸쇠 + 경첩) / 덮개 닫기(묵직한 쾅) / 탄띠 놓기(사슬 짤그락)
    out['coveropen'] = mix([(click(r, M_, 0.005, 0.8), 0.0), (grit(r, 700, 1100, 0.12, 0.3), 0.015), (thunk(r, 380, 0.014, 0.35), 0.13)], 0.24)
    out['coverclose'] = mix([(grit(r, 1100, 700, 0.05, 0.3), 0.0), (thunk(r, 300, 0.024, 1.0), 0.05), (click(r, H_, 0.01, 0.9), 0.05),
                             (click(r, M_, 0.004, 0.4), 0.075)], 0.22)
    links = [(click(r, [r.j(2300, .2), r.j(3900, .2), r.j(5600, .2)], 0.005, r.j(0.5, .5)), k * r.j(0.022, .6)) for k in range(9)]
    out['beltin'] = mix(links + [(thunk(r, 500, 0.012, 0.4), 0.2)], 0.3)
    return out


if __name__ == '__main__' and len(sys.argv) > 2 and sys.argv[2] == 'mech2':
    for k, y in mech_sounds_v2_more(R(44)).items(): save(f'mech_{k}_v_2.wav', y)
    print('mech v2 more ok')
