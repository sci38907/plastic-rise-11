/* 平衡模擬
   node tools/sim.js judge [局數] [評審代理: smart|naive|random] [電腦: easy|smart] ['{"modes.judge.cap":6}']
   node tools/sim.js full [局數] ['{"chars.bottle.start":5}'] */
'use strict';
const E = require('../js/engine.js');
const B = require('../js/bots.js');
const [, , MODE = 'judge', NS = '1000', A3, A4, A5] = process.argv;
const N = +NS;
const patchOf = js => {
  if (!js) return null;
  const P = JSON.parse(js);
  return cfg => { for (const k in P) { const ks = k.split('.'); let o = cfg; while (ks.length > 1) o = o[ks.shift()]; o[ks[0]] = P[k]; } };
};
function playGame(g, kinds, r, stats) {
  let guard = 0;
  while (g.phase !== 'over' && guard++ < 500) {
    const kind = kinds[g.turn];
    const a = kind === 'random' ? B.randomTurn(g, r) : B.smartTurn(g, kind);
    if (stats && a) { const k = a.drift ? 'drift' : a.card; stats.plays[k] = (stats.plays[k] || 0) + 1; }
    if (g.phase !== 'over') E.next(g);
  }
  return g;
}
function pct(a, b) { return (100 * a / b).toFixed(1) + '%'; }

if (MODE === 'judge') {
  const proxy = A3 || 'smart', bot = A4 || 'easy', patch = patchOf(A5);
  let win = 0, rounds = 0, capped = 0, caught = 0, food = 0, shrunk = 0, firstCaught = 0, net = 0, beach = 0, turtle = 0, eaten = 0;
  const evs = {}; const stats = { plays: {}, bump: {} };
  for (let s = 1; s <= N; s++) {
    const g = E.createGame({ seed: s * 7919, mode: 'judge', patch, players: [{ char: 'bottle' }, { char: 'straw', bot: true }, { char: 'tire', bot: true }] });
    const r = E.rng(s);
    // 第 1 回合後評審有沒有被抓（看第一輪的事件會不會懲罰照提示走的人）
    let r1 = null;
    let guard = 0;
    while (g.phase !== 'over' && guard++ < 500) {
      const kind = g.turn === 0 ? proxy : bot;
      const a = kind === 'random' ? B.randomTurn(g, r) : B.smartTurn(g, kind);
      if (a && g.turn === 0) { const k = a.drift ? 'drift' : a.card; stats.plays[k] = (stats.plays[k] || 0) + 1; }
      if (g.phase !== 'over') { const st = E.next(g); for (const x of st) if (x.k === 'event') { evs[x.ev] = (evs[x.ev] || 0) + 1; if (x.round === 1) r1 = x.out.some(o => o.who === 0 && (o.caught || o.k === 'back')); } }
    }
    const me = g.players[0];
    if (g.winner === 0) win++;
    rounds += g.round; if (g.capped) capped++;
    caught += me.caught; if (me.harms.some(h => h !== 'turtle')) food++;
    if (me.size <= 2) shrunk++;
    if (r1) firstCaught++;
    if (me.caughtBy.includes('net')) net++; if (me.caughtBy.includes('beach')) beach++; if (me.caughtBy.includes('turtle')) turtle++;
    eaten += me.harms.filter(h => h !== 'turtle').length;
  }
  console.log(`評審版 ${N} 局｜評審代理=${proxy}、電腦=${bot}`);
  console.log(`  評審贏 ${pct(win, N)}；平均 ${(rounds / N).toFixed(2)} 輪；時間到結束 ${pct(capped, N)}`);
  console.log(`  評審每局被抓 ${(caught / N).toFixed(2)} 次（攔河網 ${pct(net, N)}、沙灘 ${pct(beach, N)}、海龜 ${pct(turtle, N)}）；第 1 輪事件吃虧 ${pct(firstCaught, N)}`);
  console.log(`  評審進到食物鏈 ${pct(food, N)}（平均經過 ${(eaten / N).toFixed(2)} 種生物）；結束時體積 ≤2 ${pct(shrunk, N)}`);
  console.log('  事件出現', JSON.stringify(evs));
  const tot = Object.values(stats.plays).reduce((a, b) => a + b, 0);
  console.log('  評審出牌', Object.entries(stats.plays).sort((a, b) => b[1] - a[1]).map(([k, v]) => k + ' ' + Math.round(v / tot * 100) + '%').join(', '));
} else {
  // 完整版：同一輪一起到、一樣小就一起贏 → 勝場按人數平分
  const patch = patchOf(A3);
  const chars = ['bottle', 'straw', 'tire', 'fleece'];
  for (const n of [4, 3, 2]) {
    const seat = Array(n).fill(0), ch = {}, app = {}, stats = { plays: {}, bump: {} };
    let shared = 0, rounds = 0, sky = 0, farm = 0, early = 0;
    for (let s = 1; s <= N; s++) {
      const ps = []; for (let i = 0; i < n; i++) { const c = chars[(i + s) % 4]; ps.push({ char: c, bot: true }); app[c] = (app[c] || 0) + 1; }
      const g = E.createGame({ seed: s * 7919, mode: 'full', patch, players: ps });
      playGame(g, Array(n).fill('smart'), E.rng(s), stats);
      const k = g.winners.length; if (k > 1) shared++;
      for (const w of g.winners) { seat[w] += 1 / k; const c = g.players[w].char; ch[c] = (ch[c] || 0) + 1 / k; }
      rounds += g.round; early += g.early;
      for (const p of g.players) { if (p.seen.includes(E.SKY)) sky++; if (p.caughtBy.includes('plant')) farm++; }
    }
    const pc = x => (100 * x).toFixed(1) + '%';
    console.log(`完整版 ${n} 人｜平均 ${(rounds / N).toFixed(1)} 輪｜一起贏 ${pc(shared / N)}｜提早事件 ${(early / N).toFixed(2)}/局｜走天空 ${pc(sky / N / n)}｜進農田 ${pc(farm / N / n)}`);
    console.log(`   角色勝率（出場時）${chars.map(c => c + ' ' + pc((ch[c] || 0) / app[c])).join('、')}`);
    console.log(`   座位勝率 ${seat.map(x => pc(x / N)).join(' ')}`);
    const tot = Object.values(stats.plays).reduce((a, b) => a + b, 0);
    if (n === 4) console.log('   出牌', Object.entries(stats.plays).sort((a, b) => b[1] - a[1]).map(([k, v]) => k + ' ' + (100 * v / tot).toFixed(1) + '%').join(', '));
  }
}
