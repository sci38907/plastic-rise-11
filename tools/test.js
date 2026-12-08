/* 規則自動測試：node tools/test.js */
'use strict';
const E = require('../js/engine.js');
const B = require('../js/bots.js');
let errors = 0, games = 0;
const bad = (m, g) => { errors++; if (errors < 15) console.log('✗', m, g ? `(${g.mode} round ${g.round})` : ''); };
const ok = (c, m) => { if (!c) bad(m); };
const CHARS = ['bottle', 'straw', 'tire', 'fleece'];
const total = g => Object.values(g.R.cards).reduce((a, b) => a + b, 0);

// ---------- 大量亂打：檢查不變量 ----------
for (let s = 1; s <= 3000; s++) {
  const mode = s % 2 ? 'judge' : 'full';
  const n = mode === 'judge' ? 3 : 2 + (s % 3);
  const ps = []; for (let i = 0; i < n; i++) ps.push({ char: mode === 'judge' ? ['bottle', 'straw', 'tire'][i] : CHARS[(i + s) % 4], bot: true });
  const g = E.createGame({ seed: s, mode, players: ps }); const r = E.rng(s * 31);
  for (const p of g.players) if (!p.hand.includes('sun')) bad('opening hand without sun', g);
  const TOTAL = total(g);
  let guard = 0, lastRound = 1;
  const hitBy = {};
  while (g.phase !== 'over' && guard++ < 600) {
    const p = E.cur(g);
    if (p.stuck) bad('stuck player got a turn', g);
    if (p.farm) bad('farm player got a turn', g);
    const opts = E.plays(g);
    if (!opts.length) bad('no legal play', g);
    // 亂出一張不合法的
    const fake = { i: Math.floor(r() * 5), card: ['flow', 'ride', 'storm', 'wave', 'news', 'feast', 'plankton', 'grind'][Math.floor(r() * 8)], target: Math.floor(r() * 4) };
    const legal = opts.some(o => o.i === fake.i && o.card === fake.card && !o.drift && (o.target == null || o.target === fake.target));
    if (!legal) { const before = JSON.stringify(g); if (E.play(g, fake)) bad('illegal play accepted ' + JSON.stringify(fake), g); if (JSON.stringify(g) !== before) bad('illegal play changed state', g); }
    const handBefore = p.hand.length;
    const before = E.clone(g);
    const a = s % 5 === 0 ? B.randomTurn(g, r) : B.smartTurn(g, s % 3 ? 'smart' : 'easy');
    if (!a) { bad('bot found nothing', g); break; }
    // 預覽要跟實際一樣
    const pv = E.preview(before, a);
    if (!pv) bad('preview failed', g);
    else if (pv.me.pos !== g.players[p.id].pos || pv.me.size !== g.players[p.id].size) bad('preview differs from play', g);
    if (g.phase !== 'over' && p.hand.length !== handBefore) bad('hand size changed', g);
    if (a.target != null && !a.drift) { const k = g.round + ':' + a.target; if (hitBy[k]) bad('same target twice in a round', g); hitBy[k] = 1; }
    for (const q of g.players) {
      if (q.size < 1 || q.size > 5) bad('size out of range ' + q.size, g);
      if (q.pos < 0 || q.pos >= E.NODES.length) bad('pos out of range', g);
      if (mode === 'judge' && (q.pos < E.RIVER || q.pos >= E.SKY)) bad('judge piece left the water route ' + q.pos, g);
      if (q.farm && q.pos !== E.PLANT) bad('farm piece not at plant', g);
      if (q.pos >= E.SKY && q.size > 2) bad('heavy piece in the sky', g);
    }
    const cards = g.deck.length + g.discard.length + g.market.length + g.players.reduce((x, q) => x + q.hand.length, 0);
    if (cards !== TOTAL) bad(`card count ${cards} != ${TOTAL}`, g);
    if (g.phase !== 'over') {
      const st = E.next(g);
      for (const x of st) if (x.k === 'event' && !(x.ev in g.R.events)) bad('unknown event ' + x.ev, g);
      if (g.round < lastRound) bad('round went back', g); lastRound = g.round;
    }
    if (g.phase !== 'over' && E.cur(g).stuck) bad('turn landed on stuck player', g);
  }
  if (g.phase !== 'over') bad('game did not end', g);
  else if (!g.capped && g.players[g.winner].pos !== E.GOAL) bad('winner not at goal', g);
  if (mode === 'judge' && g.round > 6) bad('judge game longer than 6 rounds', g);
  if (g.rank && !g.winners.includes(g.rank[0])) bad('rank[0] is not a winner', g);
  if (!g.winners.includes(g.winner)) bad('winner not in winners', g);
  games++;
}

// ---------- 規則點檢 ----------
const mk = (mode, chars, setup) => {
  const g = E.createGame({ seed: 5, mode, players: chars.map((c, i) => ({ char: c, bot: i > 0 })) });
  if (setup) setup(g);
  return g;
};
const hand = (p, ...c) => { p.hand = c; };
{ // 攔河網：體積 4 被撈，退 2（評審版最多退到河川）
  const g = mk('judge', ['straw', 'tire', 'bottle']); const p = g.players[0];
  p.pos = 5; p.size = 4; hand(p, 'flow', 'flow', 'flow');
  E.play(g, { i: 0, card: 'flow' });
  ok(p.pos === 5 && p.caughtBy.includes('net'), 'net catches size 4 (pos ' + p.pos + ')');
}
{ // 海龜門檻
  const g = mk('judge', ['straw', 'tire', 'bottle']); const p = g.players[0];
  p.pos = 11; p.size = 3; hand(p, 'flow', 'flow', 'flow');
  E.play(g, { i: 0, card: 'flow' });
  ok(p.pos === 11 && p.stuck === 1 && p.harms.includes('turtle'), 'turtle gate');
}
{ // 寶特瓶：大塊碎得快
  const g = mk('judge', ['bottle', 'tire', 'straw']); const p = g.players[0];
  hand(p, 'sun', 'flow', 'flow');
  E.play(g, { i: 0, card: 'sun' });
  ok(p.size === 3 && p.pos === 6, 'bottle sun 5→3 (size ' + p.size + ')');
  const h = mk('judge', ['bottle', 'tire', 'straw']); const q = h.players[0];
  q.pos = 8; q.size = 4; hand(q, 'sun', 'flow', 'flow');
  E.play(h, { i: 0, card: 'sun' });
  ok(q.size === 1, 'bottle sun on beach at 4 → 1 (size ' + q.size + ')');
  const k = mk('judge', ['bottle', 'tire', 'straw']); const r = k.players[0];
  r.size = 3; hand(r, 'wave', 'flow', 'flow'); E.play(k, { i: 0, card: 'wave' });
  ok(r.size === 1, 'bottle wave at 3 → 1 (size ' + r.size + ')');
}
{ // 吸管：在水裡順流而下多走 1；搭便車在海裡再多 1
  const g = mk('judge', ['straw', 'tire', 'bottle']); const p = g.players[0];
  p.size = 2; hand(p, 'flow', 'ride', 'flow');
  E.play(g, { i: 0, card: 'flow' });
  ok(p.pos === 9, 'straw flow in water = 4 (pos ' + p.pos + ')');
  const h = mk('judge', ['straw', 'tire', 'bottle']); const q = h.players[0];
  q.pos = 8; q.size = 2; hand(q, 'ride', 'flow', 'flow');
  E.play(h, { i: 0, card: 'ride' });
  ok(q.pos === 14, 'straw ride at sea = 6 (pos ' + q.pos + ')');
}
{ // 輪胎屑：被黏 +2
  const g = mk('judge', ['bottle', 'tire', 'straw']); const p = g.players[0], t = g.players[1];
  t.pos = 7; hand(p, 'stick', 'flow', 'flow');
  E.play(g, { i: 0, card: 'stick', target: 1 });
  ok(t.size === 5, 'tire sticky +2 (size ' + t.size + ')');
  ok(!E.stickTargets(g, g.players[2]).includes(t), 'tire cannot be targeted twice in a round');
}
{ // 污水廠 → 農田 → 停 1 回合 → 回河川；刷毛外套放寬一級
  const g = mk('full', ['straw', 'bottle']); const w = g.players[0];
  w.pos = 3; w.size = 2; w.leaks = 9; hand(w, 'flow', 'flow', 'flow');
  E.play(g, { i: 0, card: 'flow' });
  ok(w.farm && w.pos === E.PLANT, 'plant sends size 2 to the farm');
  E.take(g, 0); let st = E.next(g), guard = 0;
  // v3.5 每輪換人先出：一直走到刷毛外套的那一回合（停 1 回合、從農田回河川）
  while (!st.some(x => x.k === 'skip' && x.farm) && guard++ < 6) {
    const b = E.cur(g); E.play(g, { i: 0, card: b.hand[0], drift: true }); if (g.phase === 'take') E.take(g, 0);
    st = E.next(g);
  }
  const sk = st.find(x => x.k === 'skip' && x.farm); // v3.5：回到河川後，同一輪結束可能又被「看見」退回，所以看這一步本身
  ok(sk && sk.to === E.RIVER && !w.farm, 'farm skips a turn and returns to the river');
  // v3.5 每輪換下一位先出（完整一局）
  const r = mk('full', ['straw', 'bottle', 'tire']); const firsts = [];
  for (let k = 0; k < 9 && r.phase !== 'over'; k++) { if (!firsts[r.round]) firsts[r.round] = r.turn + 1; const c = E.cur(r); c.pos = 0; c.size = 3; E.play(r, { i: 0, card: c.hand[0], drift: true }); if (r.phase === 'take') E.take(r, 0); E.next(r); for (const q of r.players) { q.pos = 0; q.stuck = 0; q.farm = false; } }
  ok(firsts[1] === 1 && firsts[2] === 2 && firsts[3] === 3, 'v3.5 first player rotates each round (' + firsts.join(',') + ')');
  const h = mk('full', ['fleece', 'bottle']); const f = h.players[0];
  f.pos = 3; f.size = 2; hand(f, 'flow', 'flow', 'flow');
  E.play(h, { i: 0, card: 'flow' });
  ok(!f.farm && f.pos === 6, 'fleece size 2 passes the plant (pos ' + f.pos + ')');
}
{ // 天空捷徑：馬路上體積 ≤2 被吹上天，塑膠雨落到海面
  const g = mk('full', ['tire', 'bottle']); const p = g.players[0];
  p.pos = 1; p.size = 2; hand(p, 'flow', 'flow', 'flow');
  E.play(g, { i: 0, card: 'flow' });
  ok(p.pos === E.SKY + 1, 'size 2 goes up into the sky (pos ' + p.pos + ')');
  ok(E.dist(g, p) === 8, 'sky distance (got ' + E.dist(g, p) + ')');
  const h = mk('full', ['tire', 'bottle']); const q = h.players[0];
  q.pos = 17; q.size = 2; hand(q, 'flow', 'flow', 'flow');
  E.play(h, { i: 0, card: 'flow' });
  ok(q.pos === 10, 'sky lands on the surface (pos ' + q.pos + ')');
  const k = mk('full', ['bottle', 'tire']); const a = k.players[0], b = k.players[1];
  b.pos = 16; b.size = 2; hand(a, 'stick', 'flow', 'flow'); a.pos = 5;
  E.play(k, { i: 0, card: 'stick', target: 1 });
  ok(b.pos === E.MOUTH && b.size === 4, 'heavy piece falls from the sky to the river mouth');
  const m = mk('full', ['straw', 'bottle']); const c = m.players[0];
  c.pos = 2; c.size = 3; hand(c, 'flow', 'flow', 'flow');
  E.play(m, { i: 0, card: 'flow' });
  ok(c.pos === 4 && c.farm, 'size 3 takes the water route');
}
{ // 塑膠雨事件
  const g = mk('full', ['tire', 'bottle']); const p = g.players[0];
  p.pos = 5; p.size = 1; g.nextEvent = 'skyrain';
  hand(p, 'flow', 'flow', 'flow'); E.play(g, { i: 0, card: 'flow', drift: true }); E.take(g, 0); E.next(g);
  const b = E.cur(g); E.play(g, { i: 0, card: b.hand[0], drift: true }); E.take(g, 0); E.next(g);
  ok(p.pos === E.SURFACE, 'skyrain drops size 1 onto the surface (pos ' + p.pos + ')');
}
{ // 放大鏡格：停上去，事件提早發生
  const g = mk('full', ['tire', 'bottle']); const p = g.players[0], b = g.players[1];
  p.pos = 4; p.size = 1; b.pos = 3; b.size = 5; g.nextEvent = 'straw';
  hand(p, 'flow', 'flow', 'flow');
  const out = E.play(g, { i: 0, card: 'flow' });
  ok(p.pos === E.MOUTH && out.some(o => o.k === 'event' && o.early && o.ev === 'straw') && b.pos === 1, 'lens triggers the public event early');
  ok(g.nextEvent !== null && g.early === 1, 'next event revealed after an early event');
}
{ // 同格碰撞：兩邊都磨小 1；評審版沒有
  const g = mk('full', ['straw', 'tire']); const p = g.players[0], t = g.players[1];
  p.pos = 4; p.size = 2; t.pos = 8; t.size = 2; hand(p, 'flow', 'flow', 'flow');
  const out = E.play(g, { i: 0, card: 'flow' });
  ok(p.pos === 8 && p.size === 1 && t.size === 1 && out.some(o => o.k === 'bump'), 'bump: both wear down (pos ' + p.pos + ', sizes ' + p.size + '/' + t.size + ')');
  const h = mk('full', ['bottle', 'tire']); const q = h.players[0], u = h.players[1];
  q.pos = 5; q.size = 4; q.leaks = 9; u.pos = 6; u.size = 3; hand(q, 'flow', 'flow', 'flow');
  E.play(h, { i: 0, card: 'flow', drift: true });
  ok(q.pos === 4 && q.size === 3, 'caught at the net: no bump, next one is smaller (pos ' + q.pos + ', size ' + q.size + ')');
  const j = mk('judge', ['bottle', 'tire', 'straw']); const x = j.players[0];
  x.size = 2; j.players[1].pos = 6; hand(x, 'flow', 'flow', 'flow');
  E.play(j, { i: 0, card: 'flow', drift: true });
  ok(x.size === 1 && j.players[1].size === 2, 'v1.5: collisions also in the judge version (sizes ' + x.size + '/' + j.players[1].size + ')');
  // v1.5 事件：四個區都有事、新事件
  { const g = mk('judge', ['bottle', 'straw', 'tire']); const [a, b, c] = g.players;
    a.pos = 5; a.size = 5; b.pos = 9; b.size = 2; c.pos = 10; c.size = 1; g.nextEvent = 'biofoul';
    g.turn = 2; g.phase = 'play'; E.next(g);
    ok(a.size === 5 && b.size === 3 && c.size === 2, 'biofoul: small ones in the sea grow 1 (' + [a.size, b.size, c.size] + ')');
    a.pos = 5; a.size = 4; b.pos = 9; b.size = 2; c.pos = 10; c.size = 2; g.nextEvent = 'onshore'; g.turn = 2; E.next(g);
    ok(b.pos === 8 && c.pos === 8, 'onshore: surface and current blown back to the beach (' + b.pos + ',' + c.pos + ')');
    a.pos = 6; a.size = 4; b.pos = 9; b.size = 2; c.pos = 12; c.size = 2; g.nextEvent = 'sunny'; g.turn = 2; E.next(g);
    ok(a.size === 2 && b.size === 1 && c.size === 2, 'sunny: river -1 (+bottle), surface -2, food chain 0 (' + [a.size, b.size, c.size] + ')'); }
}
{ // 海鮮大餐：出牌的人先走；其他人小的先
  const g = mk('full', ['tire', 'bottle', 'straw']); const p = g.players[0], b = g.players[1], s = g.players[2];
  p.pos = 9; p.size = 1; b.pos = 14; b.size = 2; s.pos = 14; s.size = 1; hand(p, 'feast', 'flow', 'flow');
  E.play(g, { i: 0, card: 'feast' });
  ok(g.winner == null && g.arrived.length === 2, 'full version waits for the round to finish');
  E.take(g, 0); let st = E.next(g);
  ok(g.turn === 0 || st.length, 'arrived players are skipped');
  while (g.phase !== 'over') { const c = E.cur(g); E.play(g, { i: 0, card: c.hand[0], drift: true }); E.take(g, 0); E.next(g); }
  ok(g.winner === 2, 'same round: the smaller piece wins (winner ' + g.winner + ')');
  const h = mk('full', ['tire', 'bottle']); const q = h.players[0];
  q.pos = 11; q.size = 1; h.players[1].pos = 14; hand(q, 'feast', 'flow', 'flow');
  E.play(h, { i: 0, card: 'feast' });
  while (h.phase !== 'over') { E.take(h, 0); E.next(h); if (h.phase === 'over') break; const c = E.cur(h); E.play(h, { i: 0, card: c.hand[0], drift: true }); }
  ok(h.winner === 0, 'feast: both arrive, the smaller one wins');
  const j = mk('judge', ['bottle', 'tire', 'straw']); const x = j.players[0];
  x.pos = 13; x.size = 2; hand(x, 'flow', 'flow', 'flow');
  E.play(j, { i: 0, card: 'flow' });
  ok(j.winner === 0 && j.phase === 'over', 'judge version: first to arrive wins at once');
}
{ // 評審版：最多 6 輪，離餐桌最近的贏；按 E 也一樣
  const g = mk('judge', ['bottle', 'straw', 'tire']);
  let guard = 0;
  while (g.phase !== 'over' && guard++ < 100) { const p = E.cur(g); E.play(g, { i: 0, card: p.hand[0], drift: true }); E.take(g, 0); E.next(g); }
  ok(g.capped && g.round === 6, 'judge cap after 6 rounds (round ' + g.round + ')');
  const d = g.players.map(p => E.dist(g, p));
  ok(d[g.winner] === Math.min(...d), 'cap winner is the closest');
  const h = mk('judge', ['bottle', 'straw', 'tire']); h.players[2].pos = 12;
  E.finishNow(h);
  ok(h.winner === 2 && h.phase === 'over', 'finishNow picks the closest');
}
{ // 洗衣機排水、雨水下水道、路面磨損
  const g = mk('full', ['fleece', 'bottle']); const p = g.players[0];
  p.size = 2; hand(p, 'wash', 'flow', 'flow');
  E.play(g, { i: 0, card: 'wash' });
  ok(p.pos === E.PLANT && !p.farm, 'fleece size 2 washes through the plant');
  const h = mk('full', ['bottle', 'tire']); const q = h.players[0];
  hand(q, 'storm', 'flow', 'flow'); E.play(h, { i: 0, card: 'storm' });
  ok(q.pos === E.RIVER && q.size === 5, 'storm drain skips the plant');
  const k = mk('full', ['bottle', 'tire']); const r = k.players[0];
  hand(r, 'grind', 'flow', 'flow'); E.play(k, { i: 0, card: 'grind' });
  ok(r.size === 2 && r.pos === 0, 'bottle grind 5→2 without moving');
}
{ // v3.4 地基（只有完整版）：曬不到太陽的地方、碰撞看地方、垃圾車只收停下的、換上來的小一點、比被抓次數
  const g = mk('full', ['tire', 'bottle']); const p = g.players[0];
  hand(p, 'sun', 'flow', 'flow'); E.play(g, { i: 0, card: 'sun' });
  ok(p.size === 3 && p.pos === 1, 'v3.4 home is shaded: sun only moves (size ' + p.size + ')');
  const g2 = mk('full', ['bottle', 'tire']); const p2 = g2.players[0]; p2.leaks = 9;
  hand(p2, 'sun', 'flow', 'flow'); E.play(g2, { i: 0, card: 'sun' });
  ok(p2.pos === 0 && p2.size === 4 && p2.caught === 1, 'v3.4 bottle sun at home stops at the truck: caught');
  ok(E.cur(g) === p, 'turn not advanced yet');
  const d = mk('full', ['straw', 'tire']); const q = d.players[0];
  q.pos = 10; q.size = 2; hand(q, 'sun', 'flow', 'flow'); E.play(d, { i: 0, card: 'sun' });
  ok(q.size === 1, 'v3.4 sea current still sunny');
  const dd = mk('full', ['straw', 'tire']); const q2 = dd.players[0];
  q2.pos = 11; q2.size = 2; dd.players[1].pos = 0; hand(q2, 'sun', 'flow', 'flow'); E.play(dd, { i: 0, card: 'sun' });
  ok(q2.size === 2, 'v3.4 deep sea is shaded');
  // 垃圾車：經過不抓，停下才抓
  const t = mk('full', ['bottle', 'tire']); const b = t.players[0];
  hand(b, 'flow', 'flow', 'flow'); E.play(t, { i: 0, card: 'flow' });
  ok(b.pos === 3 && b.caught === 0, 'v3.4 passing the truck is fine (pos ' + b.pos + ')');
  const t2 = mk('full', ['bottle', 'tire']); const b2 = t2.players[0]; b2.leaks = 9;
  hand(b2, 'flow', 'flow', 'flow'); E.play(t2, { i: 0, card: 'flow', drift: true });
  ok(b2.pos === 0 && b2.caught === 1 && b2.size === 4, 'v3.4 stopping at the truck: caught, next one size 4 (size ' + b2.size + ')');
  // 碰撞：河裡黏成團、沙灘磨小、生活區不碰撞
  const c = mk('full', ['tire', 'fleece']); const x = c.players[0], y = c.players[1];
  x.pos = 4; x.size = 1; y.pos = 6; y.size = 2; hand(x, 'wave', 'flow', 'flow');
  let out = E.play(c, { i: 0, card: 'wave', drift: true }); // 污水廠→河川（停在河川：沒人）
  x.pos = 5; c.phase = 'play'; hand(x, 'flow', 'flow', 'flow');
  out = E.play(c, { i: 0, card: 'flow', drift: true }); // 河川→攔河網，跟刷毛同格
  ok(out.some(o => o.k === 'bump' && o.mode === 'clump') && x.size === 2 && y.size === 3, 'v3.4 river bump clumps (' + x.size + '/' + y.size + ')');
  const c2 = mk('full', ['tire', 'fleece']); const x2 = c2.players[0], y2 = c2.players[1];
  x2.pos = 7; x2.size = 2; y2.pos = 8; y2.size = 2; hand(x2, 'flow', 'flow', 'flow');
  out = E.play(c2, { i: 0, card: 'flow', drift: true });
  ok(out.some(o => o.k === 'bump' && o.mode === 'wear') && x2.size === 1 && y2.size === 1, 'v3.4 beach bump wears');
  const c3 = mk('full', ['tire', 'fleece']); const x3 = c3.players[0], y3 = c3.players[1];
  x3.pos = 0; y3.pos = 1; hand(x3, 'flow', 'flow', 'flow');
  out = E.play(c3, { i: 0, card: 'flow', drift: true });
  ok(!out.some(o => o.k === 'bump') && x3.size === 3, 'v3.4 no bump in the living zone');
  // 吸管海浪拍打多走 1、刷毛被黏 +2（完整版）
  const w = mk('full', ['straw', 'fleece']); const s1 = w.players[0], f1 = w.players[1];
  s1.pos = 9; s1.size = 2; f1.pos = 3; hand(s1, 'wave', 'stick', 'flow'); E.play(w, { i: 0, card: 'wave' });
  ok(s1.pos === 12, 'v3.4 straw wave +1 in water (pos ' + s1.pos + ')');
  const w2 = mk('full', ['straw', 'fleece']); const s2 = w2.players[0], f2 = w2.players[1];
  f2.pos = 3; f2.size = 2; hand(s2, 'stick', 'flow', 'flow'); E.play(w2, { i: 0, card: 'stick', target: 1 });
  ok(f2.size === 4, 'v3.4 fleece stick +2 (size ' + f2.size + ')');
  // 同輪同大小：比被抓次數
  const e = mk('full', ['straw', 'tire']); e.players[0].pos = 15; e.players[1].pos = 15; e.players[0].size = 1; e.players[1].size = 1;
  e.players[0].caught = 2; e.players[1].caught = 0; e.arrived = [0, 1]; e.turn = 1; E.next(e);
  ok(e.phase === 'over' && e.winners.length === 1 && e.winner === 1, 'v3.4 tie broken by fewer catches');
  // 快速一局：照舊（家裡曬得到、碰撞一律磨小、經過垃圾車照抓、吸管浪不多走）
  const j = mk('judge', ['bottle', 'straw', 'tire']); const jp = j.players[0], js = j.players[1];
  jp.pos = 6; jp.size = 2; js.pos = 7; js.size = 2; hand(jp, 'flow', 'flow', 'flow');
  out = E.play(j, { i: 0, card: 'flow', drift: true });
  ok(out.some(o => o.k === 'bump' && o.mode === 'wear') && jp.size === 1, 'judge: bump still wears');
  ok(j.chars.straw.lightWave === undefined && j.chars.fleece.sticky === undefined, 'judge: character numbers unchanged');
}
{ // v3.5 提案一「看得見才撿得到」、提案二「漏網之魚」（只有完整一局）
  // 漏網：剛好卡在門檻才漏，每局 2 次；比門檻大照樣被抓
  const a = mk('full', ['bottle', 'tire']); const pa = a.players[0];
  pa.pos = 5; pa.size = 4; hand(pa, 'flow', 'flow', 'flow');
  let out = E.play(a, { i: 0, card: 'flow', drift: true }); // 河川 → 攔河網（≥4），大小剛好 4
  const mv = out.find(o => o.k === 'move');
  ok(pa.pos === 6 && pa.caught === 0 && pa.leaks === 1 && mv.leak && mv.leak[0] === 6, 'v3.5 leak at the net when size equals the threshold');
  ok(E.leaksLeft(a, pa) === 1, 'v3.5 one leak left');
  const b = mk('full', ['bottle', 'tire']); const pb = b.players[0];
  pb.pos = 5; pb.size = 5; hand(pb, 'flow', 'flow', 'flow');
  E.play(b, { i: 0, card: 'flow', drift: true });
  ok(pb.caught === 1 && pb.leaks === 0, 'v3.5 bigger than the threshold: caught, no leak used');
  const c = mk('full', ['straw', 'tire']); const pc = c.players[0];
  pc.pos = 1; pc.size = 2; pc.leaks = 2; hand(pc, 'wash', 'flow', 'flow');
  E.play(c, { i: 0, card: 'wash' });
  ok(pc.farm && pc.leaks === 2, 'v3.5 no leaks left: plant catches');
  const c2 = mk('full', ['straw', 'tire']); const pc2 = c2.players[0];
  pc2.pos = 1; pc2.size = 2; hand(pc2, 'wash', 'flow', 'flow');
  out = E.play(c2, { i: 0, card: 'wash' });
  ok(!pc2.farm && pc2.pos === E.PLANT && pc2.leaks === 1 && out.some(o => o.k === 'jump' && o.leak), 'v3.5 leak also works on a jump into the plant');
  // 看得見：號外之前，最前面、大小 ≥2 的退 2；最前面是大小 1 就沒人被看見；並列看最大的；一樣大分不出來
  const d = mk('full', ['bottle', 'straw', 'tire']); const [d0, d1, d2] = d.players;
  d0.pos = 9; d0.size = 3; d1.pos = 5; d1.size = 1; d2.pos = 2; d2.size = 3;
  ok(JSON.stringify(E.spotWho(d)) === '[0]', 'v3.5 spot: front and visible');
  d.turn = 2; d.phase = 'play'; let st = E.next(d);
  const sp = st.find(x => x.k === 'spot');
  const bk = sp && sp.out.find(o => o.k === 'back');
  ok(sp && sp.who[0] === 0 && bk && bk.from === 9 && bk.to === 7 && st.findIndex(x => x.k === 'spot') < st.findIndex(x => x.k === 'event'), 'v3.5 spot happens before the event, back 2 (to ' + (bk && bk.to) + ')');
  const e = mk('full', ['bottle', 'straw']); e.players[0].pos = 9; e.players[0].size = 1; e.players[1].pos = 5; e.players[1].size = 4;
  ok(E.spotWho(e).length === 0, 'v3.5 spot: the front one is invisible, nobody is seen');
  const f = mk('full', ['bottle', 'straw', 'tire']); f.players[0].pos = 9; f.players[0].size = 2; f.players[1].pos = 9; f.players[1].size = 3; f.players[2].pos = 0;
  ok(JSON.stringify(E.spotWho(f)) === '[1]', 'v3.5 spot: tie, the bigger one is seen');
  f.players[0].size = 3;
  ok(E.spotWho(f).length === 0, 'v3.5 spot: tie and same size, nobody');
  // 快速一局：沒有這兩條
  const j = mk('judge', ['bottle', 'straw', 'tire']); const jp = j.players[0];
  jp.pos = 5; jp.size = 4; hand(jp, 'flow', 'flow', 'flow');
  E.play(j, { i: 0, card: 'flow', drift: true });
  ok(jp.caught === 1 && E.spotWho(j).length === 0 && !j.R.spot && !j.R.leak, 'judge: no leak, no spot');
}
console.log(`${games} 局測試，錯誤 ${errors} 個`);
process.exit(errors ? 1 : 0);
