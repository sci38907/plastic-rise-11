/* 電腦對手（瀏覽器的電腦玩家用這一份；tools/ 裡的測試和平衡也用它）
   smart：會看公開的下一個事件、會防對手；easy：同樣的想法，但會失誤（評審版用）；naive：只顧自己往前（模擬一般玩家）。 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../js/engine.js'));
  else root.BOT = factory(root.E);
})(this, function (E) {
  'use strict';
  const LEVELS = {
    smart: { noise: 0, look: true, opp: 0.45 },
    easy: { noise: 20, look: true, opp: 0.3, care: 0.6 },
    naive: { noise: 0, look: false, opp: 0 }
  };
  const lv = level => (typeof level === 'object' && level) ? level : (LEVELS[level] || LEVELS.smart);

  // 手上這張牌之後還有多好用
  function cardWorth(g, p, c) {
    const big = p.size >= 3, z = E.zoneOf(p.pos);
    switch (c) {
      case 'sun': return big ? 5 : 1.5;
      case 'wave': return big ? 4 : 2;
      case 'grind': return z === 1 && big ? 5 : 0.5;
      case 'flow': return 3;
      case 'ride': return p.size <= 2 ? 5 : p.size === 3 ? 2 : 0.5;
      case 'storm': case 'wash': return z === 1 ? 3 : 0.3;
      case 'plankton': return z === 2 || z === 3 || z === 5 ? 3 : 0.5;
      case 'feast': return z === 3 || z === 4 ? 4 : 1.5;
      default: return 2.5; // stick、news
    }
  }
  function value(g, pid, care) {
    const p = g.players[pid];
    if (g.phase === 'over') return g.winners.includes(pid) ? 1e6 / g.winners.length : -1e5;
    if (p.pos === E.GOAL) return 5e5 - p.size * 1000; // 已到餐桌，等這一輪結束比體積
    if (care == null) care = 1;
    let v = -E.dist(g, p) * 10;
    for (const t of E.threats(g, p)) if (p.size >= t.min) v -= (Math.max(2, 16 - t.d * 3) + (p.size - t.min) * 2) * care;
    v -= p.stuck * 16;
    if (p.farm) v -= 6;
    if (p.size <= 2) v += 3;
    if (p.size === 1) v += 1;
    let hv = 0; for (const c of p.hand) hv += cardWorth(g, p, c);
    return v + hv * 0.6;
  }
  function evalState(h, me, L) {
    const k = L.look && h.phase !== 'over' ? E.afterEvent(h) : h;
    let worst = null;
    if (L.opp) for (const q of k.players) if (q.id !== me) { const x = value(k, q.id); if (worst == null || x > worst) worst = x; }
    return value(k, me, L.care) - (worst == null ? 0 : L.opp * worst);
  }
  function noise(g, a) { // 固定的假亂數：同一個局面同一個選項，失誤一樣
    let h = (g.round * 73856093) ^ (g.turn * 19349663) ^ ((a.i + 1) * 83492791) ^ (a.drift ? 0x5bd1e995 : 0) ^
      (((a.target == null ? 7 : a.target + 1) * 2654435761) | 0) ^ (g.rs & 0xffff);
    h = Math.imul(h ^ (h >>> 16), 0x45d9f3b); h = Math.imul(h ^ (h >>> 16), 0x45d9f3b); h ^= h >>> 16;
    return ((h >>> 0) / 4294967296) * 2 - 1;
  }
  // 所有可以出的選擇（手上同一種牌只算一次）
  const candidates = g => E.plays(g).filter(a => E.sameHandDup(g, a));
  function bestPlay(g, level) {
    const L = lv(level), me = g.turn;
    let best = null, bv = -Infinity;
    for (const a of candidates(g)) {
      const h = E.clone(g); E.play(h, a);
      let v = evalState(h, me, L);
      if (L.noise) v += noise(g, a) * L.noise;
      if (v > bv) { bv = v; best = a; }
    }
    return best;
  }
  // 拿哪張：先讓公開事件發生，再看手上多了這張，下回合能做到最好的結果
  function bestTake(g, level) {
    const L = lv(level), me = g.turn, inner = Object.assign({}, L, { look: false, noise: 0 });
    let best = 0, bv = -Infinity;
    for (let mi = 0; mi < g.market.length; mi++) {
      let h = E.clone(g); E.take(h, mi);
      if (L.look) h = E.afterEvent(h);
      h.phase = 'play'; h.turn = me;
      let v = -Infinity;
      for (const a of candidates(h)) { const k = E.clone(h); E.play(k, a); v = Math.max(v, evalState(k, me, inner)); }
      if (v > bv) { bv = v; best = mi; }
    }
    return best;
  }
  function randomTurn(g, r) {
    const o = E.plays(g); const a = o[Math.floor(r() * o.length)];
    E.play(g, a);
    if (g.phase === 'take') E.take(g, Math.floor(r() * g.market.length));
    return a;
  }
  function smartTurn(g, level) {
    const a = bestPlay(g, level);
    E.play(g, a);
    if (g.phase === 'take') E.take(g, bestTake(g, level));
    return a;
  }
  return { LEVELS, value, bestPlay, bestTake, smartTurn, randomTurn, candidates };
});
