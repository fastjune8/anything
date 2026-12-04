// 방(Room)의 일부 — 봇 채우기·빼기. room.js 가 Room 에 합친다 (this = 방)
import { botOutfit } from '../../../shared/cosmetics.js';
import { makeLoadout } from '../../../shared/sim/player.js';
import { Brain, botLoadout } from '../../bots/brain.js';
import { BOT_NAMES } from '../../bots/names.js';
import { botFillFor } from '../../config.js';

export const botsMethods = {
  // ───── 봇 ─────
  balanceBots() {
    const humans = this.humans().length;
    const fill = this.custom && !this.custom.bots ? 0 : Math.min(botFillFor(this.cfg), this.maxPlayers);
    const want = Math.max(0, Math.min(fill - humans, this.maxPlayers - humans));
    while (this.bots().length < want) this.addBot();
    while (this.bots().length > want) this.removeBot();
  },
  addBot() {
    const id = this.freeId();
    if (id < 0) return;
    const used = new Set([...this.players.values()].map(p => p.name));
    const pool = BOT_NAMES.filter(n => !used.has(n));
    const name = pool.length ? pool[(Math.random() * pool.length) | 0] : `Bot${id}`;
    const team = this.cfg.teams ? (this.teamCount(0) <= this.teamCount(1) ? 0 : 1) : -1;
    const P = this.newPlayer(id, name, team, makeLoadout(botLoadout(id)), botOutfit(id));
    P.bot = new Brain(P, this);
    this.players.set(id, P);
    this.emit({ e: 'pj', p: this.info(P) });
    if (this.state === 'playing') this.spawn(P);
  },
  removeBot(preferTeam = -2) {
    const bots = this.bots();
    if (!bots.length) return;
    const big = this.cfg.teams ? (preferTeam >= 0 ? preferTeam : this.teamCount(0) >= this.teamCount(1) ? 0 : 1) : -1;
    const b = bots.sort((a, c) => (c.team === big) - (a.team === big) || a.kills - c.kills)[0];
    this.players.delete(b.id);
    this.emit({ e: 'pl', id: b.id });
  },
};
