// 원격 플레이어 목록과 미리 만들어 둔 몸
import { MAX_PLAYERS } from '/shared/modes.js';
import { makeRig } from './rig.js';

export const rigs = Array.from({ length: MAX_PLAYERS }, (_, i) => makeRig(i));

export const remotes = new Map(); // id → 원격 플레이어
