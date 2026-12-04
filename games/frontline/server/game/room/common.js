// 방의 여러 부분이 함께 쓰는 값
export const BURST = 30;                    // 한 사람이 몰아서 보낼 수 있는 입력 수 (시간에 따라 다시 찬다)
export const r3 = v => Math.round(v * 1000) / 1000;
export const r2 = v => Math.round(v * 100) / 100;
export const KU_IDLE = '0,0|0,0||';         // 쿠나이 두 개 다 손에, 핀·와이어·영역 없음
