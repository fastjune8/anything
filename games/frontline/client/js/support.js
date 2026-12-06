// 후원 안내 페이지 (client/support.html). 운영자가 #supportConfig 의 data- 값을 채우면 해당 카드가 보인다.
// 인라인 스크립트는 콘텐츠 보안 정책(script-src 'self')에 막히므로 파일로 둔다.
const cfg = document.getElementById('supportConfig').dataset;
const $ = id => document.getElementById(id);

// 카카오페이 송금 링크는 https://qr.kakaopay.com/ 로 시작하는 주소만 받는다 (다른 주소가 들어가도 링크로 만들지 않음)
const kakao = (cfg.kakao || '').trim();
const kakaoOk = /^https:\/\/qr\.kakaopay\.com\/[\w.-]+/.test(kakao);
if (kakaoOk) $('kakaoCard').hidden = false; // 보이는 QR 그림(img/support-qr.svg)은 이 링크로 만든 것이다

const account = (cfg.account || '').trim();
if (account) {
  $('bankName').textContent = (cfg.bank || '').trim();
  $('bankAccount').textContent = account;
  $('bankHolder').textContent = (cfg.holder || '').trim();
  $('bankCard').hidden = false;
  $('copyBtn').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(account); $('copyMsg').textContent = '복사했습니다'; }
    catch { $('copyMsg').textContent = '복사하지 못했습니다. 직접 선택해서 복사해 주세요'; }
  });
}

$('noneCard').hidden = kakaoOk || !!account;
