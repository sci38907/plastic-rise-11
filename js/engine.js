/* 《塑界崛起》規則引擎。純規則、不碰畫面；瀏覽器裡是 window.E，Node 裡是 require('./engine')。
   兩個版本共用這一份：judge = 評審版（5 分鐘），full = 完整版。 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.E = factory();
})(this, function () {
  'use strict';

  // ---------- 地圖 ----------
  // 0–15 是主路線（水路）；16–18 是天空捷徑（體積 ≤2 經過馬路時被風吹上天，最後落到海面）。
  // zone：1 生活區、2 河川與污水廠、3 海洋、4 食物鏈與餐桌、5 天空。
  // catch = 人類攔截點（體積 ≥ min 就被抓）；gate = 海龜門檻（太大離不開深海）；lens = 放大鏡格（完整版）。
  const NODES = [
    { id: 'home', zone: 1 },
    { id: 'truck', zone: 1, catch: { min: 5, act: 'back', n: 2 } },
    { id: 'road', zone: 1, fork: true },
    { id: 'drain', zone: 1 },
    { id: 'plant', zone: 2, catch: { min: 2, act: 'farm' } },
    { id: 'river', zone: 2 },
    { id: 'net', zone: 2, catch: { min: 4, act: 'back', n: 2 } },
    { id: 'mouth', zone: 2, lens: true },
    { id: 'beach', zone: 3, catch: { min: 3, act: 'back', n: 2 }, sunny: true },
    { id: 'surface', zone: 3, sunny: true },
    { id: 'current', zone: 3 },
    { id: 'deep', zone: 3, gate: { min: 3 } },
    { id: 'plankton', zone: 4, eat: true },
    { id: 'fish', zone: 4, eat: true, lens: true },
    { id: 'bigfish', zone: 4, eat: true },
    { id: 'table', zone: 4, goal: true },
    { id: 'dust', zone: 5 },
    { id: 'cloud', zone: 5, lens: true },
    { id: 'rain', zone: 5 }
  ];
  const GOAL = 15, ROAD = 2, PLANT = 4, RIVER = 5, MOUTH = 7, BEACH = 8, SURFACE = 9, DEEP = 11, PLANKTON = 12, SKY = 16, SKYEND = 18;

  const CONFIG = {
    hand: 3, market: 3, maxSize: 5,
    // 起始體積：寶特瓶、吸管是大塊碎出來的（次生）；輪胎屑、刷毛纖維一出生就很小（原生）
    chars: {
      bottle: { start: 5, bigBreak: 1, bigMin: 3 },  // 大塊碎得快：體積 3 以上時，每次縮小多縮 1
      straw: { start: 4, light: 1 },      // 很輕：在水裡用「順流而下」「搭便車」多走 1
      tire: { start: 3, sticky: 1 },      // 會黏砂土：被黏住時 +2（代價）
      fleece: { start: 3, fiber: 1 }      // 纖維細長：污水廠對你放寬一級
    },
    modes: {
      judge: {
        // v3.3：快速一局開放天空——在河川區打「搭便車」，會被風捲上天（揚塵 → 雲層 → 塑膠雨 → 海面）
        start: RIVER, minPos: RIVER, sky: false, skyRide: true, collide: true, lens: false, cap: 6,
        cards: { flow: 8, sun: 6, wave: 5, ride: 5, stick: 3, news: 3 },
        // 前 4 輪事件固定（沒有劇本時用）；有劇本（js/scripts.js）就照劇本
        evFixed: ['sunny', 'biofoul', 'straw', 'typhoon'],
        events: { cleanup: 1, skyrain: 1, onshore: 1, sunny: 1, straw: 1, typhoon: 1, biofoul: 1 },
        seatBonus: {}
      },
      full: {
        // finishRound：有人到餐桌，這一輪還是走完（後面的人還有機會）；同一輪到的比體積，一樣小就一起贏
        start: 0, minPos: 0, sky: true, collide: true, lens: true, cap: 0, finishRound: true,
        // v3.4 地基：讓「變小」撐完整局（只有完整版）
        // shade：曬不到太陽的格子（烈日曝曬只前進）；bump：'sci' = 河海黏成團、沙灘磨小、其他不碰撞；
        // truckStop：垃圾車只收停下來的；relay：被抓換上來的下一個碎得小一點；tieCaught：同輪同大小比被抓次數
        shade: ['home', 'deep', 'plankton', 'fish', 'bigfish'], bump: 'sci', truckStop: true, relay: 1, tieCaught: true,
        // v3.5 提案一「看得見才撿得到」：每輪號外之前，離餐桌最近、大小 ≥ min 的那一塊退 back 格（並列看最大的；一樣大就分不出來）
        spot: { min: 2, back: 2 },
        // v3.5 提案二「漏網之魚」：大小剛好卡在攔截點門檻的那一塊，每局有 n 次漏過去（攔截不是百分之百）
        leak: { n: 2 },
        // v3.5 每輪換下一位先出牌（「看得見」在號外前檢查，最後出牌的人看得最清楚；不換的話第 4 位贏 31%、第 1 位 19%）
        rotate: true,
        // 完整版的角色調整（快速一局的吸管、輪胎屑是電腦，數值不能動）
        chars: { straw: { lightWave: 1 }, fleece: { sticky: 1 } },
        cards: { sun: 5, wave: 4, grind: 2, flow: 6, wash: 3, storm: 2, ride: 4, stick: 3, news: 3, plankton: 2, feast: 2 },
        evFixed: [],
        events: { straw: 2, sunny: 2, typhoon: 2, rain: 2, skyrain: 1, recycle: 1, cleanup: 1, onshore: 1, biofoul: 1 },
        seatBonus: {}
      }
    }
  };
  const SHRINK = ['sun', 'wave', 'grind'];
  const deep = o => JSON.parse(JSON.stringify(o));

  // ---------- 亂數（可重現） ----------
  function nextRand(g) {
    let s = g.rs >>> 0 || 1;
    s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
    g.rs = s;
    return s / 4294967296;
  }
  function shuffle(g, a) {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(nextRand(g) * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  function rng(seed) { const g = { rs: seed }; return () => nextRand(g); }

  // 複製一局（給預覽、電腦對手用）。設定是共用的，不會被改。
  function clone(g) {
    const h = Object.assign({}, g);
    h.deck = g.deck.slice(); h.discard = g.discard.slice(); h.market = g.market.slice(); h.evDeck = g.evDeck.slice();
    h.rank = g.rank ? g.rank.slice() : null; h.arrived = g.arrived.slice(); h.winners = g.winners.slice();
    h.players = g.players.map(p => Object.assign({}, p, {
      hand: p.hand.slice(), harms: p.harms.slice(), seen: p.seen.slice(), caughtBy: p.caughtBy.slice(), shrunk: Object.assign({}, p.shrunk)
    }));
    return h;
  }

  // ---------- 開局 ----------
  function createGame(opts) {
    opts = opts || {};
    let cfg = CONFIG;
    if (opts.patch) { cfg = deep(CONFIG); opts.patch(cfg); }
    const mode = opts.mode === 'full' ? 'full' : 'judge';
    const R = cfg.modes[mode];
    const chars = {};
    for (const k in cfg.chars) chars[k] = Object.assign({}, cfg.chars[k], (R.chars && R.chars[k]) || {});
    const g = {
      cfg, R, mode, chars, rs: (opts.seed >>> 0) || 1,
      round: 1, turn: 0, first: 0, phase: 'play', winner: null, winners: [], capped: false, rank: null, early: 0, arrived: [],
      deck: [], discard: [], market: [], evDeck: [], nextEvent: null, players: []
    };
    for (let i = 0; i < 3; i++) nextRand(g);
    for (const k in R.cards) for (let i = 0; i < R.cards[k]; i++) g.deck.push(k);
    shuffle(g, g.deck);
    const sc = opts.script || null; g.script = sc ? sc.id : null;
    (opts.players || [{ char: 'bottle' }, { char: 'straw', bot: true }, { char: 'tire', bot: true }]).forEach((p, i) => {
      const ch = chars[p.char] || { start: 5 };
      g.players.push({
        id: i, char: p.char, bot: !!p.bot, level: p.level || '', name: p.name || '',
        pos: Math.max(R.start, ch.at || 0), size: Math.max(1, Math.min(cfg.maxSize, p.size || ch.start)), hand: [], stuck: 0, farm: false, hit: 0,
        harms: [], seen: [Math.max(R.start, ch.at || 0)], caughtBy: [], shrunk: {}, caught: 0, plays: 0, turns: 0, leaks: 0
      });
    });
    // 劇本的「放手局」：少數幾局，吸管拿到一手快牌、照正常想法搶第一（評審偶爾會輸，比較真實）
    g.loose = sc ? nextRand(g) < (sc.loose == null ? 0.15 : sc.loose) : false;
    if (sc) setupScript(g, sc);
    else for (const p of g.players) for (let i = 0; i < cfg.hand + seatExtra(R, p.id, g.players.length); i++) p.hand.push(draw(g));
    // 開局保證每個人手上有 1 張「烈日曝曬」，不會一開始就卡住（劇本自己排好，不動）
    if (!sc) for (const p of g.players) {
      if (p.hand.includes('sun')) continue;
      const k = Math.floor(nextRand(g) * p.hand.length);
      const j = g.deck.indexOf('sun');
      if (j >= 0) { g.deck[j] = p.hand[k]; p.hand[k] = 'sun'; continue; }
      const q = g.players.find(o => o.hand.filter(c => c === 'sun').length > 1); // 牌堆沒有了：跟有兩張的人換
      if (q) { const m = q.hand.indexOf('sun'); q.hand[m] = p.hand[k]; p.hand[k] = 'sun'; }
    }
    if (!sc) for (let i = 0; i < cfg.market; i++) g.market.push(draw(g));
    g.evDeck = ((sc && (g.loose && sc.hard ? sc.hard : sc.events)) || R.evFixed || []).slice(); // 放手局換一組比較不順的事件
    refillEvents(g);
    g.nextEvent = g.evDeck.shift();
    return g;
  }
  // 劇本：手牌、桌上公開的牌、牌堆最上面幾張照劇本排；剩下的牌洗勻接在後面（總張數不變）
  function setupScript(g, sc) {
    const pool = g.deck.slice();
    const takeOut = k => { const j = pool.indexOf(k); if (j >= 0) pool.splice(j, 1); return k; };
    const hands = (g.loose && sc.looseHands) || sc.hands;
    g.players.forEach((p, i) => { p.hand = ((hands && hands[i]) || []).map(takeOut); while (p.hand.length < g.cfg.hand) p.hand.push(pool.shift() || 'flow'); });
    g.market = (sc.market || []).map(takeOut); while (g.market.length < g.cfg.market) g.market.push(pool.shift() || 'flow');
    const top = (sc.deck || []).map(takeOut);
    g.deck = top.concat(pool);
  }
  function seatExtra(R, i, n) { const b = R.seatBonus && R.seatBonus[n]; return b ? (b[i] || 0) : 0; }
  function draw(g) {
    if (!g.deck.length) { g.deck = shuffle(g, g.discard); g.discard = []; }
    return g.deck.shift() || 'flow';
  }
  function refillEvents(g) {
    const a = [];
    for (const k in g.R.events) for (let i = 0; i < g.R.events[k]; i++) a.push(k);
    g.evDeck = g.evDeck.concat(shuffle(g, a));
  }

  // ---------- 路線 ----------
  const zoneOf = pos => NODES[pos].zone;
  const wet = z => z >= 2 && z <= 4;        // 在水裡（河川、海洋、食物鏈）
  const cur = g => g.players[g.turn];
  const shaded = (g, pos) => !!(g.R.shade && g.R.shade.includes(NODES[pos].id)); // 曬不到太陽（室內、深海、生物肚子裡）
  const charOf = (g, p) => (g.chars || g.cfg.chars)[p.char] || {};
  // 從這一格往前走一步會到哪（馬路：體積 ≤2 被吹上天）
  function stepFrom(g, pos, size) {
    if (pos === GOAL) return GOAL;
    if (g.wind && NODES[pos].zone === 2) return SKY; // 搭便車的那一步：被風捲上天
    if (pos === ROAD && g.R.sky && size <= 2) return SKY;
    if (pos === SKYEND) return SURFACE;
    return pos + 1;
  }
  function prevOf(pos) {
    if (pos === SKY) return ROAD;
    if (pos > SKY) return pos - 1;
    return Math.max(0, pos - 1);
  }
  function backFrom(g, pos, n) {
    for (let i = 0; i < n && pos > g.R.minPos; i++) pos = prevOf(pos);
    return Math.max(pos, g.R.minPos);
  }
  // 照現在的體積，離餐桌還要走幾步
  function distFrom(g, pos, size) {
    if (pos === GOAL) return 0;
    if (pos >= SKY) return (SKYEND - pos + 1) + (GOAL - SURFACE);
    if (pos <= ROAD && g.R.sky && size <= 2) return (ROAD - pos) + (SKYEND - SKY + 2) + (GOAL - SURFACE);
    return GOAL - pos;
  }
  const dist = (g, p) => p.farm ? GOAL - RIVER : distFrom(g, p.pos, p.size);
  function catchMin(g, p, pos) {
    const c = NODES[pos].catch; if (!c) return 0;
    return c.min + (pos === PLANT && charOf(g, p).fiber ? charOf(g, p).fiber : 0);
  }
  // 前面會遇到的關卡（給畫面和電腦用）：d = 再走幾步會被檢查
  function threats(g, p) {
    const res = []; let pos = p.pos, d = 0;
    for (let guard = 0; guard < 25 && pos !== GOAL; guard++) {
      if (NODES[pos].gate) res.push({ at: pos, d: d + 1, min: NODES[pos].gate.min, kind: 'gate', id: 'deep' });
      pos = stepFrom(g, pos, p.size); d++;
      const m = catchMin(g, p, pos);
      if (m) res.push({ at: pos, d, min: m, kind: NODES[pos].catch.act, id: NODES[pos].id });
    }
    return res;
  }
  function route(g, p, n) { // 往前 n 步的格子
    const r = [p.pos]; let pos = p.pos;
    for (let i = 0; i < n && pos !== GOAL; i++) { pos = stepFrom(g, pos, p.size); r.push(pos); }
    return r;
  }

  // ---------- 基本動作 ----------
  const addOnce = (a, x) => { if (!a.includes(x)) a.push(x); };
  // 到餐桌：評審版第一個到就贏；完整版要等這一輪大家都走完（後面的人還有機會），同一輪到的比體積
  function arrive(g, p) {
    g.arrived.push(p.id);
    if (!g.R.finishRound) decide(g);
  }
  function decide(g) { // 同一輪到的：體積小的贏；一樣小，被抓比較少次的贏；再一樣就一起贏
    const key = i => g.players[i].size * 100 + (g.R.tieCaught ? g.players[i].caught : 0);
    const min = Math.min(...g.arrived.map(key));
    g.winners = g.arrived.filter(i => key(i) === min);
    g.winner = g.winners[0]; g.phase = 'over'; g.rank = ranking(g);
  }
  function caughtAt(g, p, pos, res) {
    const sp = NODES[pos];
    p.caught += 1; p.caughtBy.push(sp.id);
    res.caught = { at: pos, act: sp.catch.act, id: sp.id };
    if (sp.catch.act === 'back') {
      p.pos = backFrom(g, pos, sp.catch.n);
      // v3.4：人類收走的是大塊的，留下來接著走的本來就比較碎（大小 −1；不算進「它是怎麼變小的」）
      if (g.R.relay && p.size > 1) { res.relay = { from: p.size, to: Math.max(1, p.size - g.R.relay) }; p.size = res.relay.to; }
    }
    else { p.farm = true; p.stuck = 1; }
  }
  // 一格一格走，遇到攔截點就檢查
  function move(g, p, n, out) {
    const res = { k: 'move', who: p.id, from: p.pos, path: [p.pos], caught: null };
    for (let i = 0; i < n; i++) {
      if (p.pos === GOAL) break;
      const here = NODES[p.pos];
      if (here.gate && p.size >= here.gate.min) {
        p.stuck = 1; p.caught += 1; p.caughtBy.push('turtle'); addOnce(p.harms, 'turtle');
        res.caught = { at: p.pos, act: 'turtle', id: 'deep' };
        break;
      }
      p.pos = stepFrom(g, p.pos, p.size); res.path.push(p.pos); addOnce(p.seen, p.pos);
      const sp = NODES[p.pos];
      if (sp.eat) addOnce(p.harms, sp.id);
      if (sp.goal) { res.win = true; arrive(g, p); break; }
      const m = catchMin(g, p, p.pos);
      const passing = g.R.truckStop && sp.id === 'truck' && i < n - 1; // 只是經過垃圾車，沒有停下來
      if (m && p.size >= m && !passing) {
        if (canLeak(g, p, m)) { p.leaks += 1; (res.leak = res.leak || []).push(p.pos); continue; } // 漏網之魚
        caughtAt(g, p, p.pos, res); break;
      }
    }
    res.to = p.pos; res.farm = p.farm;
    res.ok = !res.caught && !res.win && res.path.length > 1;
    if (out) { out.push(res); if (res.relay) out.push({ k: 'size', who: p.id, from: res.relay.from, to: res.relay.to, why: 'relay' }); }
    return res;
  }
  // 直接跳到某一格（牌、事件）；落地也要檢查攔截點
  function jump(g, p, to, out, why) {
    const res = { k: 'jump', who: p.id, from: p.pos, land: to, why, caught: null };
    p.pos = to; addOnce(p.seen, to);
    if (NODES[to].eat) addOnce(p.harms, NODES[to].id);
    const m = catchMin(g, p, to);
    if (m && p.size >= m) { if (canLeak(g, p, m)) { p.leaks += 1; res.leak = [to]; } else caughtAt(g, p, to, res); }
    res.to = p.pos; res.farm = p.farm; res.ok = !res.caught;
    if (out) { out.push(res); if (res.relay) out.push({ k: 'size', who: p.id, from: res.relay.from, to: res.relay.to, why: 'relay' }); }
    return res;
  }
  function shrink(g, p, n, out, why) {
    const from = p.size;
    const ch = charOf(g, p);
    if (ch.bigBreak && from >= (ch.bigMin || 4)) n += ch.bigBreak;
    p.size = Math.max(1, p.size - n);
    if (p.size !== from) { p.shrunk[why] = (p.shrunk[why] || 0) + (from - p.size); if (out) out.push({ k: 'size', who: p.id, from, to: p.size, why }); }
  }
  function grow(g, p, n, out, why) {
    const from = p.size; p.size = Math.min(g.cfg.maxSize, p.size + n);
    if (p.size !== from && out) out.push({ k: 'size', who: p.id, from, to: p.size, why });
    if (p.pos >= SKY && p.size >= 3) jump(g, p, MOUTH, out, 'fall'); // 在天上被黏重了，掉進河口
  }
  // v3.5 漏網之魚：大小剛好等於門檻（不是更大），而且這局還有次數
  const canLeak = (g, p, m) => !!(g.R.leak && (p.leaks || 0) < g.R.leak.n && p.size === m);
  const leaksLeft = (g, p) => (g.R.leak ? Math.max(0, g.R.leak.n - (p.leaks || 0)) : 0);
  // v3.5 看得見才撿得到：現在如果輪到號外，誰會被看見（離餐桌最近、大小 ≥ min；並列看最大的，一樣大就分不出來）
  function spotWho(g) {
    const sp = g.R.spot; if (!sp) return [];
    let best = Infinity;
    for (const o of g.players) if (o.pos !== GOAL && !o.farm) best = Math.min(best, dist(g, o));
    let cand = g.players.filter(o => o.pos !== GOAL && !o.farm && dist(g, o) === best && o.size >= sp.min);
    if (cand.length > 1) { const mx = Math.max(...cand.map(o => o.size)); cand = cand.filter(o => o.size === mx); if (cand.length > 1) cand = []; }
    return cand.map(o => o.id);
  }
  function spotCheck(g) {
    const who = spotWho(g); if (!who.length) return null;
    const out = [];
    for (const id of who) knock(g, g.players[id], g.R.spot.back, out, 'spot');
    return { k: 'spot', who, out, round: g.round };
  }
  function knock(g, p, n, out, why) {
    const from = p.pos; p.pos = why === 'recycle' ? 0 : backFrom(g, p.pos, n);
    if (p.pos !== from && out) out.push({ k: 'back', who: p.id, from, to: p.pos, why });
  }

  // 同一格碰撞會怎樣：'wear' 互相磨小、'clump' 黏成一團、null 不碰撞
  // 完整版 v3.4：沙灘（沙子和浪）磨小；河川、海裡黏成一團（藻類、細菌把碎屑黏在一起）；生活區、天上、食物鏈不碰撞
  function bumpMode(g, pos) {
    if (g.R.bump !== 'sci') return 'wear';
    if (NODES[pos].id === 'beach') return 'wear';
    const z = zoneOf(pos);
    return z === 2 || z === 3 ? 'clump' : null;
  }

  // ---------- 能出什麼牌 ----------
  const needsTarget = c => c === 'stick' || c === 'news';
  const rideUp = (g, p) => !!g.R.skyRide && zoneOf(p.pos) === 2;
  function canPlay(g, p, card) {
    const z = zoneOf(p.pos);
    switch (card) {
      case 'wave': return wet(z);
      case 'grind': case 'storm': case 'wash': return z === 1;
      case 'ride': return p.size <= 2;
      case 'plankton': return z === 3 && p.size <= 2;
      case 'feast': return z === 3 || z === 4;
      case 'stick': case 'news': return targetsFor(g, p, card).length > 0;
      default: return true;
    }
  }
  function targetsFor(g, p, card) {
    return g.players.filter(q => q !== p && q.pos !== GOAL && !q.farm && q.hit !== g.round &&
      (card === 'stick' ? q.size < g.cfg.maxSize : q.size >= 3 && q.pos > g.R.minPos));
  }
  const stickTargets = (g, p) => targetsFor(g, p, 'stick');
  const newsTargets = (g, p) => targetsFor(g, p, 'news');
  function plays(g) {
    if (g.phase !== 'play') return [];
    const p = cur(g); const out = [];
    p.hand.forEach((card, i) => {
      if (canPlay(g, p, card)) {
        if (needsTarget(card)) for (const q of targetsFor(g, p, card)) out.push({ i, card, target: q.id });
        else out.push({ i, card });
      }
      out.push({ i, card, drift: true });
    });
    return out;
  }
  const sameHandDup = (g, a) => cur(g).hand.indexOf(a.card) === a.i; // 手上同一種牌只留一個選項

  // ---------- 出牌 ----------
  function play(g, a) {
    if (g.phase !== 'play' || !a) return null;
    const p = cur(g);
    if (a.i == null || p.hand[a.i] !== a.card) return null;
    if (!a.drift && !canPlay(g, p, a.card)) return null;
    const tgt = a.target != null ? g.players[a.target] : null;
    if (!a.drift && needsTarget(a.card) && (!tgt || !targetsFor(g, p, a.card).includes(tgt))) return null;
    const out = [];
    p.hand.splice(a.i, 1); g.discard.push(a.card);
    p.plays += 1;
    const ch = charOf(g, p), z = zoneOf(p.pos), light = ch.light && wet(z) ? ch.light : 0;
    let mv = null;
    if (a.drift) mv = move(g, p, 1, out);
    else switch (a.card) {
      case 'flow': mv = move(g, p, 3 + light, out); break;
      case 'sun': if (!shaded(g, p.pos)) shrink(g, p, NODES[p.pos].sunny ? 2 : 1, out, 'sun'); mv = move(g, p, 1, out); break;
      case 'wave': shrink(g, p, 1, out, 'wave'); mv = move(g, p, 2 + (ch.lightWave && wet(z) ? ch.lightWave : 0), out); break;
      case 'grind': shrink(g, p, 2, out, 'grind'); break;
      case 'ride': {
        const up = rideUp(g, p); // 快速一局：在河川區搭便車，走天上（天上也多 1）
        if (up) g.wind = true;
        mv = move(g, p, 4 + (z >= 3 || up ? 1 : 0) + light, out);
        g.wind = false; if (up) mv.sky = true;
        break;
      }
      case 'storm': mv = jump(g, p, RIVER, out, 'storm'); break;
      case 'wash': mv = jump(g, p, PLANT, out, 'wash'); break;
      case 'plankton': mv = jump(g, p, PLANKTON, out, 'plankton'); break;
      case 'stick': tgt.hit = g.round; grow(g, tgt, 1 + (charOf(g, tgt).sticky || 0), out, 'stick'); mv = move(g, p, 1, out); break;
      case 'news': tgt.hit = g.round; knock(g, tgt, 2, out, 'news'); mv = move(g, p, 1, out); break;
      case 'feast': { // 你前進 4；在食物鏈區的對手也前進 1（小的先）
        mv = move(g, p, 4, out);
        if (g.phase === 'over') break;
        const qs = g.players.filter(q => q !== p && zoneOf(q.pos) === 4 && q.pos !== GOAL).sort((x, y) => x.size - y.size || x.id - y.id);
        for (const q of qs) { move(g, q, 1, out); if (g.phase === 'over') break; }
        break;
      }
    }
    if (g.phase !== 'over' && mv && mv.ok) {
      // 同格碰撞：停在有對手的格子（家裡、餐桌除外），互相摩擦，兩邊都磨小 1
      const here = g.players.filter(q => q !== p && q.pos === p.pos && !q.farm);
      const bm = here.length && p.pos !== 0 && p.pos !== GOAL ? bumpMode(g, p.pos) : null;
      if (g.R.collide && bm) {
        out.push({ k: 'bump', who: p.id, with: here.map(q => q.id), mode: bm });
        if (bm === 'wear') { shrink(g, p, 1, out, 'wear'); for (const q of here) shrink(g, q, 1, out, 'wear'); }
        else { for (const q of here) grow(g, q, 1, out, 'clump'); grow(g, p, 1, out, 'clump'); }
      }
      // 放大鏡格：已公開的下一個事件提早發生
      if (g.R.lens && NODES[p.pos].lens) { g.early += 1; out.push(resolveEvent(g, true)); }
    }
    if (g.phase !== 'over') g.phase = 'take';
    return out;
  }
  // 出完牌，從公開牌市拿 1 張補回手上
  function take(g, mi) {
    if (g.phase !== 'take') return false;
    const p = cur(g);
    if (!(mi >= 0 && mi < g.market.length)) return false;
    p.hand.push(g.market[mi]);
    g.market.splice(mi, 1, draw(g));
    g.phase = 'play';
    return true;
  }

  // ---------- 換人、回合結束事件 ----------
  function next(g) {
    const steps = [];
    if (g.phase === 'over') return steps;
    cur(g).turns += 1;
    for (let guard = 0; guard < 20; guard++) {
      const rot = g.R.rotate, n = g.players.length, first = g.first || 0;
      g.turn = rot ? (g.turn + 1) % n : g.turn + 1;
      if (rot ? g.turn === first : g.turn >= n) {
        g.turn = rot ? first : 0;
        if (g.arrived.length) { decide(g); steps.push({ k: 'final', winner: g.winner, arrived: g.arrived.slice() }); return steps; }
        if (g.R.spot) { const sp = spotCheck(g); if (sp) steps.push(sp); } // v3.5：號外之前，跑最前面又看得見的先被發現
        steps.push(resolveEvent(g, false));
        if (g.phase === 'over') return steps;
        if (g.R.cap && g.round >= g.R.cap) { finishNow(g); steps.push({ k: 'cap', winner: g.winner }); return steps; }
        g.round += 1;
        if (rot) { g.first = (first + 1) % n; g.turn = g.first; } // 每輪換下一位先出牌
      }
      const p = cur(g);
      if (p.pos === GOAL) continue; // 已經到餐桌的人，這一輪不用再走
      if (p.stuck > 0) {
        p.stuck -= 1;
        const st = { k: 'skip', who: p.id, farm: p.farm, from: p.pos, to: p.pos };
        if (p.farm) { p.farm = false; p.pos = RIVER; st.to = RIVER; addOnce(p.seen, RIVER); }
        p.turns += 1;
        steps.push(st);
        continue;
      }
      break;
    }
    g.phase = 'play';
    return steps;
  }
  function resolveEvent(g, early) {
    const ev = g.nextEvent, out = [];
    const ps = g.players.filter(p => p.pos !== GOAL && !p.farm);
    // v1.5：每張事件四個區都有事（評審、玩家幾乎每次都會被影響到）
    for (const p of ps) {
      const z = zoneOf(p.pos), sea = p.pos === SURFACE || p.pos === SURFACE + 1;
      switch (ev) {
        case 'straw': if (p.size >= 3) knock(g, p, 2, out, 'straw'); break;
        case 'sunny': // 紫外線：生活區、河川 −1；海洋 −1（沙灘、海面 −2）
          if ((z === 1 && p.pos > 0) || z === 2 || z === 5) shrink(g, p, 1, out, 'sunny');
          else if (z === 3 && !shaded(g, p.pos)) shrink(g, p, NODES[p.pos].sunny ? 2 : 1, out, 'sunny');
          break;
        case 'typhoon': // 生活區被沖進河川；河川前進 2；海上大浪打碎 −1
          if (z === 1) jump(g, p, RIVER, out, 'typhoon');
          else if (z === 2) move(g, p, 2, out);
          else if (z === 3) shrink(g, p, 1, out, 'wave');
          break;
        case 'rain': if (z === 1) move(g, p, 2, out); else if (z === 2) move(g, p, 1, out); break;
        case 'skyrain': if (p.size === 1 && (p.pos < SURFACE || p.pos >= SKY)) jump(g, p, SURFACE, out, 'sky'); break;
        case 'recycle': if (z === 1 && p.size >= 4 && p.pos > 0) knock(g, p, 0, out, 'recycle'); break;
        case 'cleanup': // 掃街、淨溪撿大的；淨灘連碎片也撿
          if ((z === 1 || z === 2) && p.size >= 3) knock(g, p, 2, out, 'cleanup');
          else if ((p.pos === BEACH || p.pos === SURFACE) && p.size >= 2) knock(g, p, 2, out, 'cleanup');
          break;
        case 'onshore': if (sea) jump(g, p, BEACH, out, 'onshore'); break; // 向岸風：海面、洋流的被吹回沙灘
        case 'biofoul': if (z === 3 && p.pos !== BEACH && p.size <= 2) grow(g, p, 1, out, 'biofoul'); break; // 長滿藻類：變重 +1
      }
    }
    if (!g.evDeck.length) refillEvents(g);
    g.nextEvent = g.evDeck.shift();
    return { k: 'event', ev, round: g.round, early: !!early, out, next: g.nextEvent };
  }
  // 名次：離餐桌越近越前面；一樣近，體積小的在前
  function ranking(g) {
    const w = id => (g.winners && g.winners.includes(id)) || g.winner === id;
    return g.players.slice().sort((x, y) => (w(x.id) ? -1 : 0) - (w(y.id) ? -1 : 0) ||
      dist(g, x) - dist(g, y) || x.stuck - y.stuck || x.size - y.size || x.caught - y.caught || x.id - y.id).map(p => p.id);
  }
  // 時間到（評審版最多 6 輪，或主持人按 E）：離餐桌最近的贏
  function finishNow(g) {
    if (g.phase === 'over') return g.winner;
    g.capped = true; g.winner = null;
    const r = ranking(g); g.winner = r[0]; g.winners = [r[0]]; g.rank = r; g.phase = 'over';
    return g.winner;
  }

  // 看一張牌出下去會怎樣（不改到真的遊戲）
  function preview(g, a) {
    const h = clone(g); const out = play(h, a);
    if (!out) return null;
    return { out, me: h.players[g.turn], players: h.players, over: h.phase === 'over', game: h };
  }
  // 事件發生後會怎樣（給電腦預先算）
  function afterEvent(g) { const h = clone(g); if (h.R.spot) spotCheck(h); resolveEvent(h, false); return h; }

  return {
    CONFIG, NODES, GOAL, ROAD, PLANT, RIVER, MOUTH, BEACH, SURFACE, DEEP, PLANKTON, SKY, SKYEND, SHRINK,
    clone, rng, createGame, plays, play, take, next, preview, afterEvent, finishNow, ranking,
    canPlay, needsTarget, targetsFor, stickTargets, newsTargets, sameHandDup, rideUp,
    zoneOf, wet, cur, dist, distFrom, threats, route, stepFrom, catchMin, backFrom, bumpMode, shaded, charOf,
    spotWho, leaksLeft
  };
});
