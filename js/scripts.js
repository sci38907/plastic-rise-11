/* 《塑界崛起》快速一局的 6 個劇本（v3.3）
   每局隨機抽一個。劇本排好：每個人的起手牌、桌上公開的牌、牌堆最上面幾張、6 輪的事件順序。
   兩個電腦不再自己想，而是由「導演」挑牌：跟在你後面一點點、偶爾超前、偶爾黏你一下，製造緊張，
   但不會比你先到餐桌；6 輪到了也會排在你後面。你怎麼出牌都會影響過程，只是結局偏向讓你贏。
   測試：node tools/scripts-sim.js（用不同的玩家打法各跑幾百局，看勝率和差距）。 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./engine.js'), require('./bots.js'));
  else root.SCRIPTS = factory(root.E, root.BOT);
})(this, function (E, BOT) {
  'use strict';
  // 牌：flow 8、sun 6、wave 5、ride 5、stick 3、news 3（共 30 張，劇本裡用的不超過這個數）
  // 座位：0 你（寶特瓶，大小 5）、1 吸管（電腦，4）、2 輪胎屑（電腦，3）；三個都從河川出發
  // 第 4 輪以後的事件都排溫和的（烈日、颱風、風平浪靜）：照提示玩的人第 3～4 輪就到餐桌，用不到；
  // 走得慢的人才會遇到，這時候再被打回去，電腦來不及讓你（電腦每回合至少走 1 步）
  // gap：電腦「離餐桌的距離 − 你離餐桌的距離」的目標，每輪一個數。負的 = 電腦暫時領先你。
  // looseHands：放手局（約 15% 的局）用的起手牌：吸管拿到烈日＋兩張搭便車，第 3 輪就可能衝上桌
  // poke：哪一輪電腦會對你出「黏在一起」或「上新聞」（有機會就出）
  // need：這個劇本自己的「電腦最少落後你幾步」（不寫就用 NEED）
  // assist：電腦之間的配合，例如 { 1: { round: 3, target: 2 } } = 吸管第 3 輪把輪胎屑黏大（這張牌之前先留著）
  // turtle：{ bot: 1, from: 3, sea: 2 } = 吸管第 2 輪先到海上（還小，躲過淨灘），長滿藻類變大；第 3 輪起有機會就衝進深海、被海龜當成食物吞下
  const LIST = [
    {
      id: 'typhoon', name: '颱風夜',
      hands: [['sun', 'flow', 'wave'], ['flow', 'sun', 'stick'], ['wave', 'flow', 'news']],
      looseHands: [['sun', 'flow', 'wave'], ['sun', 'ride', 'ride'], ['wave', 'flow', 'news']],
      market: ['ride', 'sun', 'flow'],
      deck: ['wave', 'flow', 'ride', 'stick', 'sun', 'ride', 'flow', 'wave', 'news'],
      events: ['sunny', 'onshore', 'typhoon', 'cleanup', 'sunny', 'calm'],
      gap: { 1: [-2, -1, 0, 1, 1, 2], 2: [0, 1, 1, 2, 2, 3] },
      poke: {}
    },
    {
      id: 'wind', name: '乘風而起',
      hands: [['sun', 'ride', 'flow'], ['flow', 'sun', 'wave'], ['flow', 'wave', 'stick']],
      looseHands: [['sun', 'ride', 'flow'], ['sun', 'ride', 'ride'], ['flow', 'wave', 'stick']],
      market: ['wave', 'flow', 'sun'],
      deck: ['flow', 'ride', 'wave', 'news', 'flow', 'sun', 'ride', 'stick', 'wave'],
      events: ['sunny', 'calm', 'biofoul', 'typhoon', 'sunny', 'calm'],
      gap: { 1: [0, -1, 0, 1, 1, 2], 2: [1, 1, 1, 2, 2, 2] },
      poke: {}
    },
    {
      id: 'cleanup', name: '大淨灘',
      hands: [['sun', 'wave', 'flow'], ['sun', 'flow', 'news'], ['flow', 'sun', 'wave']],
      looseHands: [['sun', 'wave', 'flow'], ['sun', 'ride', 'ride'], ['flow', 'sun', 'wave']],
      market: ['flow', 'wave', 'sun'],
      deck: ['flow', 'stick', 'ride', 'sun', 'wave', 'flow', 'ride', 'news', 'sun'],
      events: ['straw', 'sunny', 'cleanup', 'typhoon', 'sunny', 'calm'],
      gap: { 1: [-1, -1, 0, 1, 2, 2], 2: [0, 0, 1, 1, 2, 3] },
      poke: { 1: [3] }
    },
    {
      id: 'sticky', name: '黏在一起',
      hands: [['sun', 'flow', 'wave'], ['stick', 'flow', 'sun'], ['flow', 'stick', 'wave']],
      looseHands: [['sun', 'flow', 'wave'], ['sun', 'ride', 'ride'], ['flow', 'stick', 'wave']],
      market: ['sun', 'wave', 'flow'],
      deck: ['flow', 'sun', 'ride', 'stick', 'wave', 'flow', 'ride', 'wave', 'news'],
      events: ['sunny', 'calm', 'typhoon', 'cleanup', 'biofoul', 'calm'],
      gap: { 1: [0, 0, 0, 1, 1, 2], 2: [0, 1, 1, 1, 2, 2] },
      poke: { 1: [2], 2: [3] }
    },
    {
      id: 'skyrain', name: '塑膠雨',
      hands: [['sun', 'wave', 'ride'], ['flow', 'wave', 'sun'], ['flow', 'sun', 'news']],
      looseHands: [['sun', 'wave', 'ride'], ['sun', 'ride', 'ride'], ['flow', 'sun', 'news']],
      market: ['flow', 'ride', 'sun'],
      deck: ['flow', 'wave', 'ride', 'stick', 'flow', 'sun', 'wave', 'ride', 'flow'],
      events: ['sunny', 'biofoul', 'skyrain', 'typhoon', 'sunny', 'calm'],
      gap: { 1: [-1, 0, 1, 1, 2, 2], 2: [0, 0, 1, 2, 2, 3] },
      poke: { 1: [3] }
    },
    {
      // 海龜：第 2 輪吸管衝到深海領先你，「長滿藻類」讓它變成指甲大；第 3 輪你小小的游過海龜那一格（海龜沒發現！），
      // 吸管太大、又長滿藻類，被海龜當成食物吞下；那一輪的號外正好是「海龜鼻孔的吸管」。
      id: 'turtle', name: '海龜',
      hands: [['sun', 'flow', 'wave'], ['wave', 'flow', 'flow'], ['flow', 'stick', 'sun']],
      looseHands: [['sun', 'flow', 'wave'], ['wave', 'flow', 'flow'], ['sun', 'ride', 'ride']],
      racers: [2],                 // 放手局換輪胎屑來搶（吸管照樣被海龜吞，海龜那一幕不會少）
      market: ['flow', 'flow', 'sun'],
      deck: ['flow', 'wave', 'flow', 'news', 'sun', 'flow', 'ride', 'wave', 'stick'],  // 前幾張沒有搭便車：你第 3 輪還到不了餐桌，海龜那一幕來得及演
      events: ['sunny', 'biofoul', 'straw', 'calm', 'sunny', 'calm'],  // 第 3 輪：吸管剛被海龜吞，號外就是「海龜鼻孔的吸管」
      gap: { 1: [0, -1, 1, 1, 2, 2], 2: [0, 0, 1, 2, 2, 3] },
      poke: {},
      need: [-3, -2, 1, 2, 2, 2],  // 第 2 輪讓吸管領先你 2 步（它第 3 輪就會被海龜擋住）
      assist: { 2: { round: 2, target: 1 } },  // 第 2 輪輪胎屑把吸管黏大（加上長滿藻類，吸管第 3 輪一定大到被海龜擋住）
      weight: 2.5,  // 抽中機會：其他劇本各 1，海龜 2.5 → 2.5 / 7.5 = 1/3
      turtle: { bot: 1, from: 3, sea: 2 },  // 吸管第 2 輪先到海上（海面、洋流），長滿藻類變大，第 3 輪衝進深海
      noBump: true                 // 電腦不要撞你、也不要撞要被海龜吞的那一個（撞了會磨小，海龜那一幕就沒了）
    }
  ];
  const byId = id => LIST.find(s => s.id === id) || null;
  const pick = r => { // 照 weight 抽（沒寫就是 1）
    const w = LIST.map(s => s.weight || 1), tot = w.reduce((a, b) => a + b, 0);
    let x = (r == null ? Math.random() : r) * tot;
    for (let i = 0; i < LIST.length; i++) { x -= w[i]; if (x < 0) return LIST[i]; }
    return LIST[LIST.length - 1]; };

  // ---------- 導演：替電腦挑牌 ----------
  const HERO = 0;
  function heroOf(g) { return g.players[HERO]; }
  const NEED = [-3, -1, 1, 2, 2, 2];   // 每一輪電腦最少要落後你幾步（原始距離）
  const PACE = [9, 6, 4, 2, 1, 0];     // 照提示玩的人，每一輪結束大概離餐桌幾步
  // 「實際上」離餐桌多遠：還太大就過不了深海的海龜（要先停下來、再碎小），停一回合也算慢一步
  function effDist(g, q) {
    let d = E.dist(g, q);
    if (q.pos !== E.GOAL && q.size >= 3 && (q.pos <= E.DEEP || q.pos >= E.SKY)) d += 2;
    return d + q.stuck * 2;
  }
  function choosePlay(g, sc) {
    // 放手局：吸管不再讓你，照正常想法搶第一
    if (g.loose && (sc.racers || [1]).includes(g.turn)) return BOT.bestPlay(g, 'smart');
    const me = g.turn, p = g.players[me], r = Math.max(0, Math.min(5, g.round - 1));
    const want = ((sc.gap && sc.gap[me]) || [1, 1, 1, 2, 2, 2])[r];
    const pokeNow = sc.poke && sc.poke[me] && sc.poke[me].includes(g.round);
    const as = sc.assist && sc.assist[me], tu = sc.turtle && sc.turtle.bot === me && g.round >= sc.turtle.from && !p.caughtBy.includes('turtle');
    const last = g.R.cap && g.round >= g.R.cap; // 最後一輪：時間到照「離餐桌多遠」排名
    let best = null, bv = -Infinity;
    for (const a of BOT.candidates(g)) {
      const h = E.clone(g), out = E.play(h, a) || [];
      let v = 0;
      if (h.phase === 'over') v -= h.winners.includes(me) ? 1e5 : 0; // 電腦不能先到餐桌
      if (sc.noBump && out.some(o => o.k === 'bump' && [HERO, sc.turtle && sc.turtle.bot].some(i => o.who === i || o.with.includes(i)))) v -= 40;
      const bq = h.players[me], hq = h.players[HERO];
      const bd = E.dist(h, bq), hd = E.dist(h, hq), be = effDist(h, bq), he = effDist(h, hq);
      if (bd < 2) v -= 2000;                       // 離餐桌太近，下回合就被逼著上桌
      if (last && bd <= hd) v -= 3000;             // 時間到的那一輪：一定要排在你後面
      // 最少要落後你幾步（負的 = 最多可以領先幾步）。電腦每回合至少會走 1 步、停不下來，
      // 所以越接近時間到，越要先拉開距離；你走得比預期慢（PACE），就再多讓 1 步。
      const need = (sc.need || NEED)[r] + (hd > PACE[r] ? 1 : 0);
      const lag = bd + bq.stuck - hd;              // 被海龜擋住、要停一回合的，算慢一步
      if (lag < need) v -= 400 * (need - lag);
      v -= Math.abs((be - he) - want) * 12;        // 照劇本的距離跟著你
      if (pokeNow && !a.drift && (a.card === 'stick' || a.card === 'news') && a.target === HERO) {
        v += he < be ? 60 : -50;                   // 黏你、推你之後你還是領先，才出
      }
      if (!pokeNow && a.target === HERO) v -= 6;   // 沒排到的輪次少欺負你
      if (as && !a.drift && a.card === 'stick') {  // 電腦之間的配合：時候到了才出，之前先留著
        v += g.round >= as.round && a.target === as.target ? 90 : -30;
      }
      if (tu && bq.caughtBy.length > p.caughtBy.length && bq.caughtBy[bq.caughtBy.length - 1] === 'turtle') v += 120; // 海龜那一幕
      if (sc.turtle && sc.turtle.bot === me && g.round <= sc.turtle.sea) { // 海龜那一幕之前：先躲過攔截、按時到海上
        if (bq.caught > p.caught) v -= 60;
        if (g.round < sc.turtle.sea && bq.size === 3) v += 25;   // 留在指甲大：等一下烈日當空才剛好剩細沙大（大小 2）
        if (g.round === sc.turtle.sea && bq.pos >= E.SURFACE && bq.pos <= E.DEEP) v += 70; // 第 2 輪到海上（之後會被黏大、長滿藻類）
      }
      if (a.drift) v -= 4;                         // 少「丟牌」，看起來比較像在認真玩
      if (!a.drift && E.SHRINK.includes(a.card) && p.size >= 3 && be > he) v += 3;
      v += BOT.value(h, me, 0.6) * 0.02;           // 同分時，選比較合理的那一步
      if (v > bv) { bv = v; best = a; }
    }
    return best;
  }
  // 拿牌：電腦照正常的想法拿（拿到好牌才追得上你，比賽才刺激）；出牌時再由導演控制
  function chooseTake(g) { return BOT.bestTake(g, 'smart'); }
  return { LIST, byId, pick, choosePlay, chooseTake, effDist, HERO };
});
