// Google AdSense / H5 Game Ad Placement API 래퍼.
// 실제 광고가 없는 개발 환경에서도 게임 로직이 깨지지 않도록 모든 호출은 안전하게 실패한다.
import { ADS_CONFIG } from './adConfig.js';

const adQueue = window.adsbygoogle = window.adsbygoogle || [];
const enqueue = options => adQueue.push(options);

// 공식 스니펫과 같은 큐 방식이다. SDK가 늦게 로드되어도 호출 순서를 보존한다.
window.adBreak = window.adBreak || enqueue;
window.adConfig = window.adConfig || enqueue;

let sdkLoad;
export function loadAdSense() {
  if (sdkLoad) return sdkLoad;
  if (!ADS_CONFIG.publisherId || typeof document === 'undefined') return Promise.resolve(false);
  // 로컬/테스트 서버에서는 외부 광고 요청을 보내지 않는다. 큐와 테스트 플래그는
  // 유지하되, 실제 광고 요청은 승인된 운영 도메인에서만 발생하게 한다.
  if (ADS_CONFIG.testMode && /^(localhost|127\.0\.0\.1|::1)$/.test(location.hostname)) {
    document.documentElement.dataset.adbreakTest = 'on';
    sdkLoad = Promise.resolve(false);
    return sdkLoad;
  }
  sdkLoad = new Promise(resolve => {
    const existing = document.querySelector('script[data-frontier-adsense]');
    if (existing) {
      resolve(true);
      return;
    }
    const script = document.createElement('script');
    script.async = true;
    script.dataset.frontierAdsense = 'true';
    script.dataset.adClient = ADS_CONFIG.publisherId;
    if (ADS_CONFIG.testMode) script.dataset.adbreakTest = 'on';
    script.crossOrigin = 'anonymous';
    script.src = `${ADS_CONFIG.scriptUrl}?client=${encodeURIComponent(ADS_CONFIG.publisherId)}`;
    script.addEventListener('load', () => resolve(true), { once: true });
    script.addEventListener('error', () => resolve(false), { once: true });
    document.head.append(script);
  });
  return sdkLoad;
}

const call = (fn, ...args) => {
  if (typeof fn !== 'function') return;
  try { fn(...args); } catch (error) { console.error('[FRONTIER ads callback]', error); }
};

export function configureAds({ sound = 'on', preloadAdBreaks = 'auto', onReady } = {}) {
  return window.adConfig({ sound, preloadAdBreaks, ...(onReady ? { onReady } : {}) });
}

export function showInterstitialAd({
  name = 'frontier_interstitial',
  type = 'start',
  onBeforeAd,
  onAfterAd,
  onBreakDone,
  beforeAd,
  afterAd,
} = {}) {
  return window.adBreak({
    type,
    name,
    beforeAd: () => call(onBeforeAd || beforeAd),
    afterAd: () => call(onAfterAd || afterAd),
    adBreakDone: placementInfo => call(onBreakDone, placementInfo),
  });
}

export function showRewardedAd({
  name = 'frontier_reward',
  onBeforeReward,
  onRewardPrompt,
  onReward,
  onAdViewed,
  onDismissed,
  onAdDismissed,
  onBeforeAd,
  onAfterAd,
  onBreakDone,
  beforeAd,
  afterAd,
  autoShow = false,
} = {}) {
  return window.adBreak({
    type: 'reward',
    name,
    beforeReward: showAd => {
      const prompt = onBeforeReward || onRewardPrompt;
      if (prompt) call(prompt, showAd);
      else if (autoShow) showAd();
    },
    beforeAd: () => call(onBeforeAd || beforeAd),
    afterAd: () => call(onAfterAd || afterAd),
    adDismissed: () => call(onDismissed || onAdDismissed),
    adViewed: () => call(onReward || onAdViewed),
    adBreakDone: placementInfo => call(onBreakDone, placementInfo),
  });
}

// AdSense 스크립트는 광고(ins)의 모든 조상에 `height:auto !important` 같은 인라인 스타일을 찍어 로비 전체의 높이를 무너뜨린다.
//   (라이브에서 로비가 300px 로 줄고 배너·버튼이 겹친 원인.) 조상의 !important 높이 스타일이 생기면 바로 지운다. 광고 자신(ins)은 건드리지 않는다
const SIZE_PROPS = ['height', 'min-height', 'max-height'];
function guardLayout(container) {
  const chain = [];
  for (let e = container; e && e.id !== 'menu' && e !== document.body; e = e.parentElement) chain.push(e);
  const clean = el => { for (const p of SIZE_PROPS) if (el.style.getPropertyPriority(p) === 'important') el.style.removeProperty(p); };
  const mo = new MutationObserver(list => { for (const m of list) clean(m.target); });
  for (const el of chain) { clean(el); mo.observe(el, { attributes: true, attributeFilter: ['style'] }); }
}

export function mountBannerAds(root = document) {
  for (const container of root.querySelectorAll('[data-ad-slot-key]')) {
    if (container.querySelector('.adsbygoogle, .ad-slot-placeholder')) continue;
    const slot = ADS_CONFIG.bannerSlots[container.dataset.adSlotKey] || '';
    if (!slot || ADS_CONFIG.testMode) {
      const placeholder = document.createElement('span');
      placeholder.className = 'ad-slot-placeholder';
      placeholder.textContent = ADS_CONFIG.testMode ? '개발 테스트 모드 · 실제 광고는 운영 도메인에서 표시됩니다' : 'Advertisement';
      container.append(placeholder);
      continue;
    }
    const ad = document.createElement('ins');
    ad.className = 'adsbygoogle';
    ad.style.display = 'block';
    ad.dataset.adClient = ADS_CONFIG.publisherId;
    ad.dataset.adSlot = slot;
    ad.dataset.adFormat = container.dataset.adFormat || 'auto'; // 로비처럼 높이가 정해진 자리는 가로형(horizontal)으로 요청해 광고가 자리를 키우지 못하게 한다
    ad.dataset.fullWidthResponsive = container.dataset.fullWidth || 'true';
    guardLayout(container);
    container.append(ad);
    try { adQueue.push({}); } catch (error) { console.error('[FRONTIER banner ad]', error); }
  }
}

configureAds();
loadAdSense();
if (typeof document !== 'undefined') mountBannerAds();

