// Paddle 결제창(Paddle.js 오버레이). 서버가 준 값(가격 ID · 서명한 custom_data)만 쓴다. 지급은 결제 뒤 Paddle 알림을 받은 서버가 한다.
//   결제창은 필요할 때 처음 불러온다 (결제를 안 쓰는 사람은 Paddle 스크립트를 받지 않는다)
import { lobby, net } from './state.js';
import { register, report } from './diagnostics.js';

const SRC = 'https://cdn.paddle.com/paddle/v2/paddle.js';
let loading = null, ready = false, lastEvent = '';
const load = () => loading ||= new Promise((ok, no) => {
  const s = document.createElement('script');
  s.src = SRC; s.async = true; s.onload = ok; s.onerror = () => { loading = null; no(new Error('Paddle.js 를 불러오지 못했습니다')); };
  document.head.append(s);
});
register('paddle', () => ({ loaded: !!window.Paddle, ready, lastEvent }));

export async function openCheckout(m) {
  try {
    await load();
    if (!ready) {
      if (m.env === 'sandbox') window.Paddle.Environment.set('sandbox'); // Initialize 보다 먼저
      window.Paddle.Initialize({ token: m.token, eventCallback: e => { lastEvent = e.name; if (e.name === 'checkout.completed') net.send({ t: 'shop' }); } });
      ready = true;
    }
    window.Paddle.Checkout.open({
      items: [{ priceId: m.priceId, quantity: 1 }],
      customData: m.custom,
      customer: lobby.store?.region ? { address: { countryCode: lobby.store.region } } : undefined,
      settings: { displayMode: 'overlay', locale: 'ko' },
    });
  } catch (e) { report('paddle', e.message); }
}
