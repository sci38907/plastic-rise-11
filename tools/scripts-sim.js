/* 劇本模擬：node tools/scripts-sim.js [每種打法局數]
   用 5 種「教授打法」各跑 N 局，看每個劇本：你贏的比例、幾輪到、最後差幾格、有沒有飛上天、被抓幾次、電腦有沒有領先過。 */
'use strict';
const path = require('path');
const dir = process.argv[3] || path.join(__dirname, '..', 'js');
const E = require(path.join(dir, 'engine.js'));
const B = require(path.join(dir, 'bots.js'));
const SC = require(path.join(dir, 'scripts.js'));
const N = +process.argv[2] || 200;
const POL = {
  coach: (g, r) => { // 照第一回合提示：先出烈日曝曬，之後照預覽挑最好的
    if (g.round === 1 && g.players[0].hand.includes('sun')) { const i = g.players[0].hand.indexOf('sun'); E.play(g, { i, card: 'sun' }); if (g.phase === 'take') E.take(g, B.bestTake(g, 'smart')); return { i, card: 'sun' }; }
    return B.smartTurn(g, 'smart'); },
  smart: (g, r) => B.smartTurn(g, 'smart'),
  easy: (g, r) => B.smartTurn(g, 'easy'),
  naive: (g, r) => B.smartTurn(g, 'naive'),
  first: (g, r) => { // 每次出手上第一張能出的牌、拿桌上第一張（很隨便的玩家）
    const o = E.plays(g).filter(a => !a.drift); const a = o[0] || E.plays(g)[0]; E.play(g, a); if (g.phase === 'take') E.take(g, 0); return a; },
  random: (g, r) => B.randomTurn(g, r)
};
const res = {};
const only = process.env.ONLY;
for (const sc of SC.LIST) {
  if (only && sc.id !== only) continue;
  res[sc.id] = {};
  for (const pn in POL) {
    const st = { turtle: 0, heroTurtle: 0, pre: 0, preClose: 0, win: 0, cap: 0, rounds: 0, gapEnd: 0, closeEnd: 0, sky: 0, caught: 0, botLed: 0, minGap: 0, poked: 0 };
    for (let s = 1; s <= N; s++) {
      const g = E.createGame({ seed: s * 104729 + 7, mode: 'judge', script: sc, players: [{ char: 'bottle' }, { char: 'straw', bot: true }, { char: 'tire', bot: true }] });
      const r = E.rng(s * 31 + 1);
      let guard = 0, led = false, sky = false, poked = 0, minGap = 99, preGap = 99;
      while (g.phase !== 'over' && guard++ < 300) {
        const p = E.cur(g);
        if (p.id === 0) {
          { const hd0 = E.dist(g, g.players[0]); preGap = Math.min(...g.players.slice(1).map(q => E.dist(g, q))) - hd0; }
          const a = POL[pn](g, r);
          if (g.players[0].seen.includes(E.SKY)) sky = true;
        } else {
          const a = SC.choosePlay(g, sc); if (a.target === 0 && !a.drift) poked++;
          E.play(g, a); if (g.phase === 'take') E.take(g, SC.chooseTake(g));
        }
        if (g.phase !== 'over') {
          const hd = E.dist(g, g.players[0]);
          for (const q of g.players.slice(1)) { const d = E.dist(g, q) - hd; if (d < 0) led = true; if (d < minGap) minGap = d; }
          E.next(g);
        }
      }
      const w = g.winners.includes(0);
      if (w) st.win++; if (g.capped) st.cap++; st.rounds += g.round;
      const hd = E.dist(g, g.players[0]);
      const gap = Math.min(...g.players.slice(1).map(q => E.dist(g, q))) - hd;
      st.gapEnd += gap; if (gap <= 2) st.closeEnd++;
      st.pre += preGap; if (preGap <= 2) st.preClose++;
      if (g.players.some(q => q.caughtBy.includes('turtle'))) st.turtle++; if (g.players[0].caughtBy.includes('turtle')) st.heroTurtle++;
      if (sky) st.sky++; st.caught += g.players[0].caught; if (led) st.botLed++; st.minGap += minGap; st.poked += poked;
    }
    const f = x => (x / N);
    res[sc.id][pn] = { 勝率: Math.round(f(st.win) * 100) + '%', 時間到: Math.round(f(st.cap) * 100) + '%', 平均輪數: f(st.rounds).toFixed(1),
      最後一手前差幾步: f(st.pre).toFixed(1), 最後一手前兩步內: Math.round(f(st.preClose) * 100) + '%', 飛上天: Math.round(f(st.sky) * 100) + '%',
      你被抓: f(st.caught).toFixed(2), 電腦領先過: Math.round(f(st.botLed) * 100) + '%', 被欺負: f(st.poked).toFixed(1), 海龜: Math.round(f(st.turtle) * 100) + '%', 你被吞: Math.round(f(st.heroTurtle) * 100) + '%' };
  }
}
for (const id in res) { console.log('\n== ' + id + ' ' + SC.byId(id).name); console.table(res[id]); }
