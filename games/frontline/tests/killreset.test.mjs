// 처치하면 단검 투척·슬래시(단검 돌진)의 쿨타임이 초기화된다. 다른 스킬은 그대로.
import { check, failed } from './helpers.mjs';
import { resetOnKill, KILL_RESET } from '../shared/sim/abilities.js';
import { SKILLS } from '../shared/skills.js';

const sk = id => SKILLS.find(s => s.id === id);
check(KILL_RESET.has('hookknife') && KILL_RESET.has('slash'), '단검 투척·슬래시가 초기화 대상이다');
check(sk('hookknife') && sk('slash') && sk('dash'), '스킬 정의가 있다');

const lo = [{ skill: sk('hookknife') }, { skill: sk('slash') }];
let ps = { sk: [{ cd: 7 }, { cd: 5 }] };
check(resetOnKill(ps, lo) === true && ps.sk[0].cd === 0 && ps.sk[1].cd === 0, '두 스킬의 쿨타임이 0이 된다');

ps = { sk: [{ cd: 7 }, { cd: 5 }] };
check(resetOnKill(ps, [{ skill: sk('hookknife') }, { skill: sk('dash') }]) && ps.sk[0].cd === 0 && ps.sk[1].cd === 5, '대쉬 같은 다른 스킬은 그대로');

ps = { sk: [{ cd: 0 }, { cd: 0 }] };
check(resetOnKill(ps, lo) === false, '이미 준비된 상태면 바뀐 것이 없다');
check(resetOnKill({ sk: [{ cd: 3 }] }, [{ skill: null }]) === false, '스킬이 없는 자리는 건너뛴다');
process.exit(failed() ? 1 : 0);
