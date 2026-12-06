// 광고 설정은 이 파일만 바꾸면 된다.
// publisherId 는 AdSense의 ca-pub- 형식, slot 은 AdSense 광고 단위의 숫자 ID를 넣는다.
const productionHosts = new Set(['frontiers.run', 'www.frontiers.run']);
const hostname = typeof location === 'object' ? location.hostname : '';

export const ADS_CONFIG = Object.freeze({
  publisherId: 'ca-pub-5183588205392470',
  bannerSlots: Object.freeze({
    primary: '4070959444', // 외부 반응형 배너 광고 단위 ID
  }),
  testMode: !productionHosts.has(hostname),
  scriptUrl: 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js',
});

