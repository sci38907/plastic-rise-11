/* 《塑界崛起》畫面。規則在 engine.js，字在 text.js，電腦對手在 bots.js。 */
(function () {
  'use strict';
  const N = E.NODES, GOAL = E.GOAL;
  const fmt = (s, o) => String(s).replace(/\{(\w+)\}/g, (_, k) => (o && o[k] != null ? o[k] : ''));
  const $ = s => document.querySelector(s);
  const CHARS = ['bottle', 'straw', 'tire', 'fleece'];
  const COL = { bottle: '#2F7DD1', straw: '#F0892B', tire: '#E2483D', fleece: '#8C5BD6' };
  const SCALE = [0, 0.62, 0.74, 0.8, 0.92, 1.05];
  const VW = 1589, VH = 600; // v2.1：新地圖（3 張拼成 4068×1536）
  // 棋盤上的位置：0–15 水路，16–18 天空捷徑；v2.1 照新底圖的地標重排
  const P = [[78, 372], [280, 200], [200, 322], [165, 445], [525, 322], [405, 470], [615, 462], [785, 285],
    [840, 455], [930, 235], [1000, 330], [1030, 455], [1230, 525], [1225, 385], [1440, 395], [1475, 245],
    [420, 150], [620, 80], [870, 150]];
  const FARM = [80, 525];
  const OFF = [[-22, -58], [22, -58], [-50, -32], [50, -32]];
  const JUDGE_OFF = [0, 1, 2, 3, 4]; // 快速一局畫淡的格子（v3.3 起天空打開）
  // v1.3：4 區各一個很淡的底色；牌分 3 種（移動、變小、對別人）
  const ZT = { 1: '#E2C48E', 2: '#A7C4B2', 3: '#97B7CE', 4: '#DCAE9E', 5: '#C9D2D9' };
  const ZONE_NODES = { 1: [0, 1, 2, 3], 2: [4, 5, 6, 7], 3: [8, 9, 10, 11], 4: [12, 13, 14, 15], 5: [16, 17, 18] };
  const CAT = { sun: 'shrink', wave: 'shrink', grind: 'shrink', flow: 'move', wash: 'move', storm: 'move', ride: 'move', plankton: 'move', feast: 'move', stick: 'hit', news: 'hit' };
  const FXI = {
    sh: 'M-6,-6 L0,0 L6,-6 M-6,0 L0,6 L6,0',
    mv: 'M-7,0 H6 M2,-4 L6,0 L2,4',
    go: 'M-7,6 Q-3,-8 6,-3 M1,-6 L6,-3 L3,2',
    op: 'M-5,0 a5,5 0 1,0 10,0 a5,5 0 1,0 -10,0 M-1,0 h2'
  };

  // 可以換的美術：同名檔案放進 img/，重新整理就會換上（見 美術提示詞.md）
  const PROBE = { tok_bottle: 'tok_bottle.png', tok_straw: 'tok_straw.png', tok_tire: 'tok_tire.png', tok_fleece: 'tok_fleece.png', board_bg: 'board_bg.webp', fx_net: 'fx_net.png', tok_bottle_3: 'tok_bottle_3.png', tok_straw_3: 'tok_straw_3.png', tok_tire_3: 'tok_tire_3.png', tok_fleece_3: 'tok_fleece_3.png' };
  const HAS = {};
  // 地圖底圖的位置微調：[往右, 往下, 放大倍數]，讓圖上的河、污水廠、餐桌對到格子
  const BG_FIT = [0, 0, 1];
  for (const k in PROBE) {
    const im = new Image();
    im.onload = () => { HAS[k] = true; if ((S.screen === 'game' && !S.anim) || S.screen === 'title') render(); };
    im.src = 'img/' + PROBE[k];
  }

  const S = {
    screen: 'title', mode: 'judge', g: null, sel: null, anim: false, fast: false, speed: 1, cap: '', modal: null,
    coach: 0, demo: false, gen: 0, last: Date.now(), evDone: null, trail: {},
    setup: { n: 4, tips: true, seats: [{ char: 'bottle', bot: false }, { char: 'straw', bot: true }, { char: 'tire', bot: true }, { char: 'fleece', bot: true }] }
  };
  try { S.pref = JSON.parse(localStorage.getItem('shujie_set_v1') || '{}'); } catch (e) { S.pref = {}; }
  S.pref.speed = 1; // v3.11：每次打開遊戲，動畫速度都從「標準」開始（上一個人調過也一樣）
  const savePref = () => { try { localStorage.setItem('shujie_set_v1', JSON.stringify(S.pref)); } catch (e) { /* 不能存就算了 */ } };
  window.S = S;
  window.__render = () => render(); // 測試、截圖用、標本館重畫
  // 測試用：直接開一局、重播結局演出（展場不會用到）
  window.__dbg = { newGame: (m, ps, o) => newGame(m, ps, o), redraw: () => { buildTokens(); update(); }, replayEnd: () => { S.endShow = true; S.endCool = false; S.screen = 'end'; render(); scrollTo(0, 0); runEndShow(S.gen); } };
  const SLOW = 1.35; // v3.3 整體動畫放慢
  const wait = ms => new Promise(r => setTimeout(r, S.fast ? Math.min(ms, 30) : ms * S.speed));
  // v3.8 看得完：一段字要停多久，照字數算（約一秒 8～9 個字），最少 1.6 秒、最多 3.8 秒
  // v3.9 兩個括號接在一起時合成一個：「（停 1 回合）（大小 5…）」→「（停 1 回合；大小 5…）」
  const joinWhy = (a, w) => (w && /）$/.test(a) && /^（/.test(w) ? a.slice(0, -1) + '；' + w.slice(1) : a + (w || ''));
  const readMs = html => { const n = String(html || '').replace(/<[^>]*>/g, '').length; return Math.max(1600, Math.min(3800, 700 + n * 115)); };

  const humans = () => (S.g ? S.g.players.filter(p => !p.bot) : []);
  const pname = p => T.chars[p.char].name + (p.bot ? `（${T.game.bot}）` : (humans().length > 1 ? `（${T.game.human} ${p.id + 1}）` : `（${T.game.me}）`));
  const short = p => T.chars[p.char].name;
  const spaceName = i => T.space[N[i].id].name;
  const setHTML = (sel, html) => { const el = $(sel); if (el) el.innerHTML = html; };

  // ---------- 小圖示（鉛筆線條） ----------
  const ICON = {
    clock: 'M-13,0 a13,13 0 1,0 26,0 a13,13 0 1,0 -26,0 M0,-8 V0 L6,5', // v3.10 速度鈕
    home: 'M-14,2 L0,-12 L14,2 M-10,0 V14 H10 V0 M-3,14 V6 H3 V14',
    truck: 'M-16,6 V-8 H4 V6 M4,-4 H11 L16,2 V6 H-16 M-13,10 a3,3 0 1,0 6,0 a3,3 0 1,0 -6,0 M7,10 a3,3 0 1,0 6,0 a3,3 0 1,0 -6,0',
    gear: 'M-6,0 a6,6 0 1,0 12,0 a6,6 0 1,0 -12,0 M0,-14 V-9 M0,9 V14 M-14,0 H-9 M9,0 H14 M-10,-10 L-6.5,-6.5 M6.5,6.5 L10,10 M10,-10 L6.5,-6.5 M-6.5,6.5 L-10,10',
    road: 'M-14,-12 L-7,13 M14,-12 L7,13 M0,-12 V-6 M0,-1 V4 M0,9 V13',
    drain: 'M-14,-8 H14 V8 H-14 Z M-7,-8 V8 M0,-8 V8 M7,-8 V8',
    plant: 'M-15,12 V-2 L-7,-8 V-2 L1,-8 V-2 L9,-8 V12 Z M9,-6 V-15 H14 V12',
    river: 'M-16,-5 q4,-5 8,0 t8,0 t8,0 t8,0 M-16,5 q4,-5 8,0 t8,0 t8,0 t8,0',
    net: 'M-13,-11 V11 M-4,-13 V13 M5,-13 V13 M14,-11 V11 M-16,-4 H16 M-16,4 H16',
    mouth: 'M-16,-8 q6,6 12,0 M-16,2 q8,8 20,0 M-2,11 H15 M11,7 L15,11 L11,15',
    beach: 'M-14,-1 Q0,-18 14,-1 Z M0,-1 V13 M-16,13 H16',
    surface: 'M-16,9 q4,-5 8,0 t8,0 t8,0 t8,0 M3,-7 a5,5 0 1,0 10,0 a5,5 0 1,0 -10,0 M8,-17 V-14 M-1,-7 H-4',
    current: 'M-12,6 a8,8 0 1,1 10,8 M-2,14 a14,14 0 1,0 -12,-18 M-14,-4 L-15,-11 L-8,-8',
    deep: 'M0,-14 V9 M-6,3 L0,9 L6,3 M-12,-8 a2,2 0 1,0 4,0 a2,2 0 1,0 -4,0 M10,-3 a2,2 0 1,0 4,0 a2,2 0 1,0 -4,0',
    plankton: 'M-13,0 a13,7 0 1,0 26,0 a13,7 0 1,0 -26,0 M-6,-1 h0.5 M0,2 h0.5 M6,-1 h0.5 M-13,0 l-4,-5 M13,0 l4,-5',
    fish: 'M-13,0 Q-2,-9 9,0 Q-2,9 -13,0 Z M9,0 L15,-6 V6 Z M-6,-2 h0.5',
    bigfish: 'M-16,0 Q-2,-13 10,0 Q-2,13 -16,0 Z M10,0 L17,-8 V8 Z M-8,-3 h0.5 M-3,4 q3,2 6,0',
    table: 'M-16,2 a16,7 0 1,0 32,0 a16,7 0 1,0 -32,0 M-7,1 a7,3 0 1,0 14,0 a7,3 0 1,0 -14,0 M20,-12 V10 M17,-12 V-5 M23,-12 V-5',
    farm: 'M-16,10 H16 M-12,10 V2 M-6,10 V-2 M0,10 V0 M6,10 V-3 M12,10 V2 M-12,2 l-3,-3 M-6,-2 l3,-3 M6,-3 l-3,-3',
    dust: 'M-14,8 q6,-10 12,-2 t12,-4 M-10,-4 h0.5 M-2,-10 h0.5 M6,-6 h0.5 M12,-12 h0.5 M2,-1 h0.5',
    cloud: 'M-14,6 a7,7 0 0,1 2,-13 a9,9 0 0,1 17,-1 a7,7 0 0,1 8,14 Z',
    rain: 'M-14,0 a6,6 0 0,1 2,-11 a8,8 0 0,1 15,-1 a6,6 0 0,1 7,12 Z M-8,6 l-2,7 M0,6 l-2,7 M8,6 l-2,7',
    turtle: 'M-14,5 Q-13,-11 0,-11 Q13,-11 14,5 Z M-7,-6 L-4,0 H4 L7,-6 M-4,0 L-6,5 M4,0 L6,5 M14,1 Q19,0 19,-4 Q17,-7 13,-4 M-9,5 L-12,11 M8,5 L11,11 M-14,3 L-18,6',
    recycle: 'M-4,-12 L4,-12 L9,-3 M9,-3 l1,-5 M9,-3 l-5,-1 M12,4 L8,12 H-2 M-2,12 l4,-4 M-2,12 l4,3 M-12,6 L-16,0 L-11,-8 M-11,-8 l-1,5 M-11,-8 l5,1',
    lens: 'M-4,-4 m-9,0 a9,9 0 1,0 18,0 a9,9 0 1,0 -18,0 M3,3 L13,13',
    sun: 'M-6,0 a6,6 0 1,0 12,0 a6,6 0 1,0 -12,0 M0,-15 V-10 M0,10 V15 M-15,0 H-10 M10,0 H15 M-11,-11 l3,3 M8,8 l3,3 M-11,11 l3,-3 M8,-8 l3,-3',
    wave: 'M-16,6 q4,-12 10,-6 q2,3 -1,4 M-6,4 q4,-12 10,-6 q2,3 -1,4 M4,4 q4,-12 10,-6 M-16,12 H16',
    grind: 'M-16,12 H16 M-8,2 a8,8 0 1,0 16,0 a8,8 0 1,0 -16,0 M-2,2 a2,2 0 1,0 4,0 a2,2 0 1,0 -4,0 M-15,9 h0.5 M-11,9 h0.5 M11,9 h0.5 M14,8 h0.5',
    flow: 'M-16,-2 q6,-8 12,0 t12,0 M10,-6 l6,4 l-6,4 M-16,8 q6,-6 12,0 t12,0',
    wash: 'M-12,-14 H12 V14 H-12 Z M-12,-8 H12 M-7,4 a7,7 0 1,0 14,0 a7,7 0 1,0 -14,0 M6,-11 h0.5',
    storm: 'M-14,-8 H14 V4 H-14 Z M-7,-8 V4 M0,-8 V4 M7,-8 V4 M-8,8 l-2,6 M2,8 l-2,6 M12,8 l-2,6',
    ride: 'M-16,-6 H6 q6,0 6,-5 q0,-4 -4,-4 M-16,2 H12 q6,0 6,5 q0,4 -4,4 M-10,10 H0',
    stick: 'M-12,0 a7,7 0 1,0 12,0 a7,7 0 1,0 -12,0 M0,0 a7,7 0 1,0 12,0 a7,7 0 1,0 -12,0 M-4,-9 l-2,-4 M6,-9 l2,-4',
    news: 'M-14,-11 H10 V13 H-14 Z M10,-5 H15 V10 q0,3 -3,3 M-10,-6 H6 M-10,-1 H6 M-10,4 H0 M-10,8 H2',
    feast: 'M-16,6 a16,6 0 1,0 32,0 M-16,6 H16 M-9,1 Q-1,-7 7,1 Q-1,7 -9,1 Z M7,1 l5,-4 v8 Z'
  };
  const iconSVG = (k, sw) => `<path d="${ICON[k] || ICON.lens}" fill="none" stroke="currentColor" stroke-width="${sw || 2.2}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const iconHTML = (k, size) => `<svg class="ico" viewBox="-20 -20 40 40" width="${size || 28}" height="${size || 28}">${iconSVG(k)}</svg>`;

  // ---------- 塑膠棋子：大小 4–5 是完整的樣子，3 有裂痕，≤2 碎成三顆小點 ----------
  function shapeSVG(ch, size) {
    const c = COL[ch], ink = '#3D3B38';
    if (size === 3 && HAS['tok_' + ch + '_3']) return `<image href="img/${PROBE['tok_' + ch + '_3']}" x="-31" y="-33" width="62" height="62"/>`;
    if (HAS['tok_' + ch]) return `<image href="img/${PROBE['tok_' + ch]}" x="-31" y="-33" width="62" height="62"/>`;
    let body;
    if (ch === 'bottle') body = `<rect x="-6" y="-28" width="12" height="7" rx="2" fill="#1C4F8C" stroke="${ink}" stroke-width="2"/><path d="M-5,-21 H5 V-15 Q12,-12 12,-4 V18 Q12,24 6,24 H-6 Q-12,24 -12,18 V-4 Q-12,-12 -5,-15 Z" fill="${c}" stroke="${ink}" stroke-width="2.4"/><path d="M-12,4 H12" stroke="#fff" stroke-width="3" opacity=".6"/>`;
    else if (ch === 'straw') body = `<path d="M-5,24 V-14 L6,-27 L11,-23 L2,-12 V24 Z" fill="${c}" stroke="${ink}" stroke-width="2.4" stroke-linejoin="round"/><path d="M-5,12 L2,6 M-5,-2 L2,-8 M-5,20 L1,16" stroke="#fff" stroke-width="2.4" opacity=".8"/>`;
    else if (ch === 'tire') body = `<circle r="21" fill="${c}" stroke="${ink}" stroke-width="2.4"/><circle r="8" fill="#F4EFE3" stroke="${ink}" stroke-width="2"/><path d="M0,-21 V-15 M15,-15 L11,-11 M21,0 H15 M-15,-15 L-11,-11 M-21,0 H-15" stroke="${ink}" stroke-width="2"/>`;
    else body = `<path d="M-16,8 a8,8 0 0,1 0,-14 a10,10 0 0,1 16,-10 a10,10 0 0,1 16,6 a8,8 0 0,1 0,16 Q0,24 -16,8 Z" fill="${c}" stroke="${ink}" stroke-width="2.4"/><path d="M-10,0 q3,-3 6,0 M4,4 q3,-3 6,0 M-4,12 q3,-3 6,0" stroke="#fff" stroke-width="2" fill="none" opacity=".7"/>`;
    const ey = ch === 'tire' ? -13 : ch === 'straw' ? 0 : 2;
    const eyes = ch === 'tire'
      ? `<circle cx="-4" cy="${ey}" r="2" fill="${ink}"/><circle cx="4" cy="${ey}" r="2" fill="${ink}"/>`
      : ch === 'straw' ? `<circle cx="-2.4" cy="${ey}" r="1.9" fill="${ink}"/><circle cx="1.8" cy="${ey}" r="1.9" fill="${ink}"/><path d="M-2,5 q1.5,1.5 3,0" stroke="${ink}" stroke-width="1.6" fill="none"/>`
      : `<circle cx="-5" cy="${ey}" r="2.3" fill="${ink}"/><circle cx="5" cy="${ey}" r="2.3" fill="${ink}"/><path d="M-3,${ey + 6} q3,2.5 6,0" stroke="${ink}" stroke-width="1.8" fill="none"/>`;
    return body + eyes;
  }
  const CRACK = '<g class="crack"><path d="M-9,-16 L-2,-7 L-7,0 L1,7 L-3,15" /><path d="M8,-6 L3,-1 L7,4" /><path d="M12,16 l5,3 l-1,-6 z" class="chip"/><path d="M-17,-4 l-5,2 l3,4 z" class="chip"/></g>';
  // v3.1：大小 2 是一小撮細點，大小 1 是一片更細的點（v3.5：塊數改成量級，見 text.js 的 T.lv）
  const DOTS2 = [[-11, 6, 7], [9, 5, 6.5], [-1, -9, 6.5], [14, -8, 4.8], [-15, -7, 4.6], [2, 14, 5]];
  const DOTS1 = [[-16, 4, 3.6], [-9, -10, 3.2], [-2, 8, 3.8], [6, -4, 3.4], [14, 6, 3.2], [11, -14, 2.8], [-4, -19, 2.8], [19, -5, 2.8], [-19, -9, 2.6], [2, 19, 3], [-12, 16, 2.8], [16, 16, 2.6], [0, -3, 3], [8, 12, 2.6], [-20, 12, 2.2], [21, 8, 2.2]];
  function dotsSVG(ch, size) {
    const c = COL[ch], ink = '#3D3B38', one = size === 1;
    return (one ? DOTS1 : DOTS2).map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}" stroke="${ink}" stroke-width="${one ? 1.3 : 1.9}"/>${one ? '' : `<circle cx="${(x - r / 3).toFixed(1)}" cy="${(y - r / 3).toFixed(1)}" r="${(r / 4).toFixed(1)}" fill="#fff" opacity=".75"/>`}`).join('');
  }
  // 大小 → 有幾塊（大的數量少，小的上千萬）
  const cnt = (ch, n) => (T.lv[ch] || T.lv.bottle)[n] || '';
  const cntShort = (ch, n) => ((T.lv.short || {})[ch] || (T.lv.short || {}).bottle || {})[n] || '';
  const lvTip = (ch, n) => fmt(T.lv.tip, { n, size: T.lv.size[n], cnt: cnt(ch, n) });
  const tokBody = (ch, size) => size <= 2 ? dotsSVG(ch, size) : shapeSVG(ch, size) + (size === 3 && !HAS['tok_' + ch + '_3'] ? CRACK : '');
  const chipSVG = (ch, w, size) => `<svg class="chip-tok" viewBox="-30 -32 60 60" width="${w || 34}" height="${w || 34}">${tokBody(ch, size || 5)}</svg>`;
  window.UIH = { chipSVG, iconHTML, COL, netDrop }; // 給標本館（museum.js）用

  // ---------- 首頁、說明、選角 ----------
  function titleHTML() {
    const t = T.title;
    return `<div class="title-scr">
      <div class="title-bg"><picture><source media="(max-width: 820px)" srcset="img/title_key_tall.webp"><img src="img/title_key.webp" alt="" onerror="this.closest('.title-scr').classList.add('nokey')"></picture>${motesHTML()}</div>
      <div class="title-art"><img src="img/title_hero.webp" alt="">${motesHTML()}</div>
      <div class="title-card">
        <div class="logo"><img src="img/logo_emblem.png" alt="" onerror="this.remove()"><h1 class="wordmark"><img src="img/title_word.svg" alt="${t.name}" onerror="this.replaceWith(document.createTextNode(this.alt))"></h1></div><p class="sub">${t.sub}</p>
        <p class="lead">${t.lead}</p>
        <div class="tchips">${CHARS.map((c, i) => chipSVG(c, 52, [5, 4, 3, 3][i])).join('')}<span class="tdots">${chipSVG('bottle', 40, 2)}${chipSVG('fleece', 34, 1)}</span></div>
        <div class="modes">
          <button class="mode-btn main" data-a="judge"><b>${t.judge}</b><small>${t.judgeSub}</small></button>
          <button class="mode-btn" data-a="setup"><b>${t.full}</b><small>${t.fullSub}</small></button>
        </div>
        <div class="tmenu"><button class="btn ghost" data-a="how">${iconHTML('road', 20)}${t.how}</button>${window.MUS ? `<button class="btn ghost mus-lnk" data-a="musOpen">${iconHTML('lens', 20)}${T.mus.open}</button>` : ''}<button class="btn ghost" data-a="about">${iconHTML('gear', 20)}${t.about}</button></div>
        <p class="foot">${t.foot}</p>
      </div>
      <div class="title-trail">${['home', 'river', 'surface', 'plankton', 'table'].map((ic, i) => `${i ? '<span class="tta"></span>' : ''}<div class="tts" style="--d:${(0.4 + i * 0.35).toFixed(2)}s">${chipSVG('bottle', [64, 54, 46, 40, 34][i], 5 - i)}<span class="ttic"><img src="img/sp_${ic}.webp" alt="" onerror="this.remove()"></span><b>${T.titleTrail[i]}</b></div>`).join('')}<p class="ttm">${T.end.moral}</p></div></div>`;
  }
  // 首頁大圖上慢慢飄的彩色小點（只有塑膠是亮色）
  function motesHTML() {
    const cs = [COL.bottle, COL.straw, COL.tire, COL.fleece];
    let h = '';
    for (let i = 0; i < 16; i++) {
      const x = (i * 37 + 11) % 92 + 4, y = (i * 53 + 23) % 70 + 18, r = 3 + (i % 3) * 1.5;
      h += `<i style="left:${x}%;top:${y}%;width:${r}px;height:${r}px;background:${cs[i % 4]};animation-delay:${(-i * 0.9).toFixed(1)}s;animation-duration:${(7 + (i % 5)).toFixed(0)}s"></i>`;
    }
    return `<div class="motes">${h}</div>`;
  }
  const HOW_IMG = ['how_size', 'how_cards', 'how_evdeck', 'how_bump', 'st_sky', 'how_table'];
  const HOW_FULL_IMG = ['op_house', 'card_stick', 'catch_net', 'card_news', 'catch_plant', 'st_sky', 'how_event', 'how_finish'];
  const HOW_FULL_COVER = ['op_house', 'card_stick', 'catch_net', 'card_news', 'catch_plant'];
  const charImg = (c, cls) => `<img class="${cls}" src="img/char_${c}.webp" alt="" onerror="this.remove()">`;
  function aboutHTML() {
    const a = T.about, tab = S.aboutTab || 'set', sp = S.pref.speed || 1;
    const tabs = Object.entries(a.tabs).map(([k, v]) => `<button class="tg ${tab === k ? 'on' : ''}" data-a="about" data-t="${k}">${v}</button>`).join('');
    let body = '';
    if (tab === 'set') body = `<div class="setrow"><b>${a.speed}</b>${a.speeds.map(([l, v]) => `<button class="tg ${sp === v ? 'on' : ''}" data-a="setSpeed" data-v="${v}">${l}</button>`).join('')}</div>
      <div class="setrow"><b>${a.intro}</b>${[[a.introOn, 1], [a.introOff, 0]].map(([l, v]) => `<button class="tg ${(S.pref.intro !== false) === !!v ? 'on' : ''}" data-a="setIntro" data-v="${v}">${l}</button>`).join('')}</div>
      ${window.MUS ? `<div class="setrow"><b>${T.mus.open}</b><button class="btn" data-a="clearMus">${a.clearMus}</button></div>` : ''}`;
    else if (tab === 'credits') {
      const f = a.feedback;
      const fb = f ? `<dt>${f.label}</dt><dd class="fb"><a href="${f.url}" target="_blank" rel="noopener">${f.link}</a><span class="fbqr"><img src="img/qr_feedback.svg" alt="${f.link}" width="163" height="163"><small>${f.scan}</small></span></dd>` : '';
      body = `<dl class="credits">${a.credits.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}${fb}</dl>`;
    }
    else body = `<p class="srclead">${a.srcLead}</p><ol class="srcs">${a.src.map(([k, v]) => `<li><b>${k}</b><span>${v}</span></li>`).join('')}</ol>`;
    return `<div class="about-scr paper"><h2>${a.head}</h2><div class="row">${tabs}</div><div class="about-body">${body}</div>
      <div class="btns"><button class="btn ink" data-a="home">${a.back}</button></div></div>`;
  }
  function howHTML() {
    const h = T.how;
    const cards = Object.keys(T.cards).map(k => cardHTML(k, { mini: true, sci: true })).join('');
    return `<div class="how-scr paper">
      <h2>${h.head}</h2>
      <div class="how-steps s${h.steps.length}">${h.steps.map((s, i) => `<div class="hstep"><b>${i + 1}</b>${HOW_IMG[i] ? `<img class="himg" src="img/${HOW_IMG[i]}.webp" alt="" onerror="this.remove()">` : ''}<h3>${s.h}</h3><p>${s.p}</p></div>`).join('')}</div>
      <h3 class="hh">${T.title.full}</h3>
      <div class="how-steps">${h.full.map((s, i) => `<div class="hstep"><b>${i + h.steps.length + 1}</b>${HOW_FULL_IMG[i] ? `<img class="himg ${HOW_FULL_COVER.includes(HOW_FULL_IMG[i]) ? 'cov' : ''}" src="img/${HOW_FULL_IMG[i]}.webp" alt="" onerror="this.remove()">` : ''}<h3>${s.h}</h3><p>${s.p}</p></div>`).join('')}</div>
      <h3 class="hh">${h.cards}</h3><div class="how-cards">${cards}</div>
      <h3 class="hh">${h.chars}</h3><div class="how-chars">${CHARS.map((c, i) => `<div class="hc">${charImg(c, 'hcimg')}<span class="hct">${chipSVG(c, 40, [5, 4, 3, 3][i])}<b>${T.chars[c].name}・大小 ${[5, 4, 3, 3][i]}</b></span><em>${T.chars[c].kind}</em><span>${fullSkill(c)}</span><span class="sci2">${iconHTML('lens', 14)}${T.chars[c].sci}</span></div>`).join('')}</div>
      <p class="note real">${h.note.replace('{lens}', iconHTML('lens', 16))}</p>
      <div class="btns"><button class="btn ink big" data-a="judge">${h.judge}</button><button class="btn" data-a="setup">${h.fullGo}</button><button class="btn" data-a="home">${h.back}</button></div>
    </div>`;
  }
  // v3.0 完整一局的選角頁：「選你的塑膠」。4 張大卡＝4 個出生地；下面是幾個人玩、每一位是人還是電腦
  function setupHTML() {
    const st = S.setup, t = T.setup, I = T.intro;
    const sizes = { bottle: 5, straw: 4, tire: 3, fleece: 3 };
    const seats = st.seats.slice(0, st.n), hs = seats.filter(s => !s.bot).length;
    const cards = CHARS.map(c => {
      const k = seats.findIndex(s => s.char === c), s = seats[k];
      const [img, fx, fy] = originOf(c);
      const badge = k < 0 ? t.out : fmt(I.full.tag, { k: k + 1, who: seatWho(s, k + 1, hs) });
      return `<button class="pk ${k === 0 ? 'on' : ''} ${k < 0 ? 'out' : ''}" data-a="pickMain" data-c="${c}" style="--c:${COL[c]}">
        <span class="pkimg"><img class="pkbg" src="${img}" alt="" style="object-position:${pc(fx)} ${pc(fy)};transform-origin:${pc(fx)} ${pc(fy)}" onerror="this.remove()">${charImg(c, 'pkch')}</span>
        <span class="pkt"><b>${T.chars[c].name}</b><span class="pks" title="${lvTip(c, sizes[c])}">${chipSVG(c, 26, sizes[c])}${fmt(t.start, { n: sizes[c] })}・${cnt(c, sizes[c])}</span></span>
        <em class="pkk">${T.chars[c].kind.replace(/（.*）/, '')}</em>
        <span class="pko">${I.origin[c]}</span>
        <span class="pkskill">${fullSkill(c)}</span>
        <span class="pkb">${badge}</span></button>`;
    }).join('');
    const rows = seats.map((s, i) => `<div class="srow"><span class="sn">${fmt(t.seat, { n: i + 1 })}</span>
      <span class="srch">${CHARS.map(c => `<button class="cpm ${s.char === c ? 'on' : ''}" data-a="pickChar" data-s="${i}" data-c="${c}" title="${fullSkill(c)}" style="--c:${COL[c]}">${chipSVG(c, 30, sizes[c])}<small>${T.chars[c].name}</small></button>`).join('')}</span>
      <span class="hb"><button class="tg ${!s.bot ? 'on' : ''}" data-a="seatBot" data-s="${i}" data-v="0">${t.human}</button><button class="tg ${s.bot ? 'on' : ''}" data-a="seatBot" data-s="${i}" data-v="1">${t.bot}</button></span></div>`).join('');
    return `<div class="setup-scr paper pick">
      <h2>${t.head}</h2><p class="psub">${t.sub}</p>
      <div class="pkg">${cards}</div>
      <div class="setbox">
        <div class="row"><span>${t.count}</span>${[2, 3, 4].map(n => `<button class="tg ${st.n === n ? 'on' : ''}" data-a="count" data-n="${n}">${n}</button>`).join('')}</div>
        ${st.n === 2 && t.two ? `<p class="twohint">${t.two}</p>` : ''}
        <div class="srows">${rows}</div>
        <div class="row"><span>${t.tips}</span><button class="tg ${st.tips ? 'on' : ''}" data-a="tips" data-v="1">${t.tipsOn}</button><button class="tg ${!st.tips ? 'on' : ''}" data-a="tips" data-v="0">${t.tipsOff}</button></div>
      </div>
      <div class="btns"><button class="btn ink big" data-a="start">${t.go}</button><button class="btn" data-a="how">${T.title.how}</button><button class="btn" data-a="home">${t.back}</button></div>
    </div>`;
  }

  // ---------- 棋盤 ----------
  function arrow(i, j, cls) {
    const [x1, y1] = i === 'farm' ? FARM : P[i], [x2, y2] = j === 'farm' ? FARM : P[j];
    const dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L, r = 36;
    return `<path d="M${(x1 + ux * r).toFixed(0)},${(y1 + uy * r).toFixed(0)} L${(x2 - ux * (r + 4)).toFixed(0)},${(y2 - uy * (r + 4)).toFixed(0)}" class="dash ${cls || ''}" marker-end="url(#ar)"/>`;
  }
  const SPK = 1.14; // v1.7：格子放大一點
  function boardSVG() {
    const judge = S.mode === 'judge';
    let s = `<svg id="board" viewBox="0 0 ${VW} ${VH}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <filter id="pencil" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="4" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="2.6"/></filter>
        <filter id="wc" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency="0.012" numOctaves="3" seed="9" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="22"/><feGaussianBlur stdDeviation="1.4"/></filter>
        <linearGradient id="seaG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#B4C6CF"/><stop offset=".55" stop-color="#8FA4AF"/><stop offset="1" stop-color="#5F7783"/></linearGradient>
        <marker id="ar" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M1,1 L8,5 L1,9" fill="none" stroke="#4A4743" stroke-width="1.6" stroke-linecap="round"/></marker>
        <marker id="arG" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M1,1 L8,5 L1,9" fill="none" stroke="#3D3B38" stroke-width="2" stroke-linecap="round"/></marker>
      </defs>`;
    if (HAS.board_bg) { // 底圖往右下移，左邊和上邊淡出，免得看到接縫
      const [bx, by, bk] = BG_FIT, bw = VW * bk, bh = VH * bk;
      s += `<defs><linearGradient id="bgfx" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".07" stop-color="#fff"/></linearGradient>
        <linearGradient id="bgfy" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".12" stop-color="#fff"/></linearGradient>
        <mask id="bgmx" maskUnits="userSpaceOnUse"><rect x="${bx}" y="${by}" width="${bw}" height="${bh}" fill="url(#bgfx)"/></mask>
        <mask id="bgmy" maskUnits="userSpaceOnUse"><rect x="${bx}" y="${by}" width="${bw}" height="${bh}" fill="url(#bgfy)"/></mask></defs>
        ${bx || by ? `<g mask="url(#bgmy)"><g mask="url(#bgmx)">` : '<g><g>'}<image href="img/${PROBE.board_bg}" x="${bx}" y="${by}" width="${bw}" height="${bh}" preserveAspectRatio="xMidYMid slice"/></g></g>`;
    }
    else s += `<g class="wash">
        <path filter="url(#wc)" d="M10,110 Q120,80 250,100 Q350,110 390,190 Q420,280 360,340 Q280,370 190,330 Q60,320 20,260 Z" fill="#E6D7B6" opacity=".75"/>
        <path filter="url(#wc)" d="M320,290 C410,350 470,390 560,330 C640,290 690,370 770,420" stroke="#B9C9D1" stroke-width="80" fill="none" stroke-linecap="round" opacity=".85"/>
        <path filter="url(#wc)" d="M790,330 Q850,290 920,330 Q1010,370 1110,360 Q1240,340 1340,370 Q1460,390 1610,370 L1610,615 L780,615 Z" fill="url(#seaG)" opacity=".85"/>
        <path filter="url(#wc)" d="M800,300 Q850,282 905,310 Q875,350 810,350 Z" fill="#E3CFA2" opacity=".9"/>
        <g filter="url(#wc)" fill="#DCDCD6" opacity=".9"><ellipse cx="560" cy="110" rx="90" ry="30"/><ellipse cx="660" cy="80" rx="80" ry="34"/><ellipse cx="780" cy="112" rx="90" ry="30"/><ellipse cx="880" cy="130" rx="60" ry="24"/></g>
        <path filter="url(#wc)" d="M1395,210 Q1500,195 1605,205 L1605,325 Q1500,335 1400,318 Z" fill="#E9DCC0" opacity=".9"/>
        <path filter="url(#wc)" d="M440,505 Q500,480 570,500 Q560,545 450,545 Z" fill="#D9D2A8" opacity=".8"/>
      </g>`;
    // 4 區的淡底色：沿著格子刷一筆很寬的水彩
    s += `<g class="zt" filter="url(#wc)">${Object.keys(ZONE_NODES).map(z => `<polyline class="${judge && z === '1' ? 'off' : ''}" points="${ZONE_NODES[z].map(i => P[i].join(',')).join(' ')}" stroke="${ZT[z]}"/>`).join('')}${`<circle class="${judge ? 'off' : ''}" cx="${FARM[0]}" cy="${FARM[1]}" r="1" stroke="${ZT[2]}"/>`}</g>`;
    // 區名
    s += `<g class="zl"><text x="120" y="150">${T.zone[1]}</text><text x="450" y="585">${T.zone[2]}</text><text x="960" y="585">${T.zone[3]}</text><text x="1140" y="150">${T.zone[4]}</text><text x="290" y="70" class="sky">${judge ? T.zoneSkyJudge : T.zone[5]}</text></g>`;
    // 路線箭頭
    let paths = '';
    const offp = judge ? ' offp' : '';
    for (let i = 0; i < GOAL; i++) paths += arrow(i, i + 1, judge && JUDGE_OFF.includes(i) ? 'offp' : '');
    paths += arrow(2, 16, 'skyp' + offp) + arrow(16, 17, 'skyp') + arrow(17, 18, 'skyp') + arrow(18, 9, 'skyp rainp');
    if (judge) paths += arrow(5, 16, 'skyp'); // 快速一局：河川區搭便車，被風捲上天
    paths += `<path d="M${P[4][0] + 12},${P[4][1] + 36} Q${FARM[0] - 40},${FARM[1] - 30} ${FARM[0] - 34},${FARM[1] - 6}" class="dash faint${offp}" marker-end="url(#ar)"/>`;
    paths += `<path d="M${FARM[0] + 34},${FARM[1] - 10} Q${P[5][0] + 30},${P[5][1] + 90} ${P[5][0] + 8},${P[5][1] + 38}" class="dash faint${offp}" marker-end="url(#ar)"/>`;
    s += `<g class="paths" filter="url(#pencil)">${paths}</g>`;
    // 馬路的分岔牌子
    s += judge ? `<g class="fork" transform="translate(${P[16][0] + 105},${P[16][1] + 72})"><rect x="-62" y="-15" width="124" height="27" rx="5"/><text y="5">${T.skyRideSign}</text></g>`
      : `<g class="fork" transform="translate(${P[2][0] + 2},${P[2][1] - 62})"><rect x="-44" y="-15" width="88" height="27" rx="5"/><text y="5">≤2 ↗ 天空</text></g>`;
    // 格子
    let sp = '';
    const spaceG = (i, id, x, y, extra) => {
      const t = i >= 0 ? N[i] : {};
      let badge = '';
      const ck = t.catch ? { min: t.catch.min, act: t.catch.act } : t.gate ? { min: t.gate.min, act: 'gate' } : null;
      if (ck) {
        const txt = !judge && t.id === 'truck' && T.full ? fmt(T.full.catchTruck, { n: ck.min }) : fmt(T.catchMark[ck.act], { n: ck.min });
        const w = txt.length * 17 + 18;
        badge = `<g class="badge" transform="translate(0,48)"><rect x="${-w / 2}" y="-14" width="${w}" height="28" rx="14"/><text y="6">${txt}</text></g>`;
      }
      const lens = t.lens && !judge ? `<g class="lensb" transform="translate(27,-27)"><circle r="14"/><g transform="scale(.6)">${iconSVG('news', 3)}</g></g>` : '';
      const off = judge && (JUDGE_OFF.includes(i) || id === 'farm');
      const z = i >= 0 ? t.zone : 2;
      return `<g class="sp z${z} ${ck ? 'ck' : ''} ${t.goal ? 'goal' : ''} ${i >= 16 ? 'skysp' : ''} ${off ? 'off' : ''} ${extra || ''}" id="sp-${id}" data-a="space" data-id="${id}" transform="translate(${x},${y}) scale(${SPK})">
        ${ck ? '<circle r="40" class="netring"/><circle r="40" class="netpulse"/>' : ''}<circle r="${t.goal ? 40 : 32}" class="disc" filter="url(#pencil)"/>${ck ? '<g class="nethatch"><path d="M-22,-22 L22,22 M-11,-29 L29,11 M-29,-11 L11,29 M22,-22 L-22,22 M11,-29 L-29,11 M29,-11 L-11,29"/></g>' : ''}
        <g class="ic" transform="scale(${t.goal ? 1.2 : 1})">${iconSVG(id, 2.2)}</g>${(() => { const r = t.goal ? 40 : 32; return `<image class="spimg" href="img/sp_${id}.webp" x="${-r}" y="${-r}" width="${2 * r}" height="${2 * r}" onerror="this.nextElementSibling.remove();this.remove()"/><circle r="${r}" class="rim"/>`; })()}
        <text class="lbl" y="${ck ? 84 : 56}">${T.space[id].name}</text>${badge}${lens}${off ? '<g class="lock"><circle r="15"/><rect x="-7" y="-2" width="14" height="11" rx="2"/><path d="M-4,-2 v-3 a4,4 0 0 1 8,0 v3"/></g>' : ''}</g>`;
    };
    N.forEach((t, i) => { sp += spaceG(i, t.id, P[i][0], P[i][1]); });
    sp += spaceG(-1, 'farm', FARM[0], FARM[1], 'side');
    s += `<g class="spaces">${sp}</g>`;
    if (judge) s += `<g class="lockmark"><rect x="20" y="70" width="330" height="40" rx="20"/><text x="185" y="97">${T.locked}：生活區</text></g>`;
    s += `<g id="lyGhost"></g><g id="lyPrev"></g><g id="lyTok"></g><g id="lyFx"></g></svg>`;
    return s;
  }
  function tokPos(i, pos, farm) {
    const [x, y] = farm ? FARM : P[pos];
    return [x + OFF[i][0], y + OFF[i][1]];
  }
  // v3.5「看得見才撿得到」：棋子上方的小眼睛（現在輪到號外的話，會被看見的那一塊）
  const EYE = '<g class="spoteye" transform="translate(-22,-30)"><circle r="13"/><path d="M-8,0 Q0,-7 8,0 Q0,7 -8,0 Z"/><circle class="pupil" r="2.6"/></g>';
  function buildTokens() {
    const ly = $('#lyTok'); if (!ly) return;
    ly.innerHTML = S.g.players.map(p => `<g class="tok ${!p.bot && !S.demo ? 'me' : ''}" id="tok-${p.id}" data-a="tokclick" data-p="${p.id}">${!p.bot && !S.demo ? `<circle class="halo" r="31" style="--c:${COL[p.char]}"/>` : ''}<g class="sc"><g class="body"></g></g><g class="szb" transform="translate(20,-24)"><circle r="12"/><text y="5">${p.size}</text></g>${EYE}</g>`).join('');
    for (const p of S.g.players) setTok(p.id, p.pos, p.size, p.farm, true);
  }
  function setTok(i, pos, size, farm, instant) {
    const el = $('#tok-' + i); if (!el) return;
    const [x, y] = tokPos(i, pos, farm);
    if (instant) el.style.transition = 'none';
    el.style.transform = `translate(${x}px,${y}px)`;
    el.querySelector('.sc').style.transform = `scale(${SCALE[size]})`;
    const body = el.querySelector('.body'), ch = S.g.players[i].char, key = ch + ':' + (size <= 2 ? 'd' + size : size === 3 ? 'c' : 'f');
    if (body.dataset.k !== key) { body.innerHTML = tokBody(ch, size); body.dataset.k = key; }
    el.querySelector('.szb text').textContent = size;
    el.classList.toggle('home', pos === GOAL);
    const tr = S.trail[i] || (S.trail[i] = []), lt = tr[tr.length - 1];
    if (!lt || lt.pos !== pos || lt.size !== size || lt.farm !== !!farm) tr.push({ pos, size, farm: !!farm });
    if (instant) { el.getBoundingClientRect(); el.style.transition = ''; }
    ghostFor(i, pos, size, farm, instant);
  }
  // v3.3 影子隊伍：每種塑膠後面跟著兩個淡淡的同種塑膠，站在「被抓時下一個從哪裡接上」的位置（退 2 格、退 4 格）。
  // 只是畫面，規則照舊：被抓時棋子退到第一個影子的位置，看起來就像後面那一個接手。
  function ghostFor(i, pos, size, farm, instant) {
    const ly = $('#lyGhost'), g = S.g; if (!ly || !g) return;
    let el = $('#gh-' + i);
    if (!el) {
      el = svgG('ghosts', '', [1, 2].map(k => `<g class="ghost" data-k="${k}" style="--c:${COL[g.players[i].char]}"><circle class="gring" r="17"/><g class="gsc"></g></g>`).join(''));
      el.id = 'gh-' + i; ly.appendChild(el);
    }
    const off = farm || pos === GOAL, ch = g.players[i].char;
    el.querySelectorAll('.ghost').forEach(gh => {
      const k = +gh.dataset.k;
      let at = off ? pos : E.backFrom(g, pos, 2 * k), stack = 0;
      if (!off) { if (at === pos) stack = k; else if (k === 2 && at === E.backFrom(g, pos, 2)) stack = 1; }
      const [x, y] = tokPos(i, at, false), d = OFF[i][0] < 0 ? -1 : 1;
      if (instant) gh.style.transition = 'none';
      gh.style.transform = `translate(${x + d * stack * 30 - (stack ? 12 : 0)}px,${y + 14 + stack * 8}px)`;
      gh.classList.toggle('hide', off);
      const sc = gh.querySelector('.gsc'), key = ch + ':' + size;
      if (sc.dataset.k !== key) { sc.innerHTML = tokBody(ch, size); sc.dataset.k = key; sc.style.transform = `scale(${Math.max(0.5, SCALE[size] * 0.55)})`; }
      if (instant) { gh.getBoundingClientRect(); gh.style.transition = ''; }
    });
  }
  function tokXY(i) {
    const el = $('#tok-' + i); if (!el) return null;
    const m = /translate\(([-\d.]+)px,\s*([-\d.]+)px\)/.exec(el.style.transform);
    return m ? [+m[1], +m[2]] : null;
  }
  function fxBurst(i, n) { // 碎掉時噴出的彩色小點
    const ly = $('#lyFx'), xy = tokXY(i); if (!ly || !xy) return;
    const [x, y] = xy, col = COL[S.g.players[i].char];
    let s = '';
    for (let k = 0; k < 6 + n * 4; k++) {
      const a = Math.random() * Math.PI * 2, d = 18 + Math.random() * 28;
      s += `<circle class="bit" cx="${x}" cy="${y}" r="${2 + Math.random() * 2.5}" fill="${col}" style="--dx:${(Math.cos(a) * d).toFixed(0)}px;--dy:${(Math.sin(a) * d).toFixed(0)}px"/>`;
    }
    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g'); g.innerHTML = s; ly.appendChild(g);
    setTimeout(() => g.remove(), 1200);
  }
  function stamp(pos, txt) {
    const ly = $('#lyFx'); if (!ly) return;
    const [x, y] = pos === 'farm' ? FARM : P[pos];
    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    g.setAttribute('class', 'stamp'); g.setAttribute('transform', `translate(${x},${y - 4}) rotate(-8)`);
    const w = Math.max(128, txt.length * 28 + 30);
    g.innerHTML = `<rect x="${-w / 2}" y="-20" width="${w}" height="40" rx="6"/><text y="8">${txt}</text>`;
    ly.appendChild(g); setTimeout(() => g.remove(), 2300); peekFx(g);
  }
  // v3.1：地圖上的演出（變小、蓋章）剛好在報導卡底下時，報導卡先讓開一下
  function peekFx(el) {
    const st = $('#story .stc'); if (!st || !el) return;
    const a = el.getBoundingClientRect(), b = st.getBoundingClientRect();
    if (a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top) { clearTimeout(S.peekT); st.classList.add('peek'); S.peekT = setTimeout(() => st.classList.remove('peek'), 1600); }
  }
  // v1.3 的演出：變小、被攔、互撞、一格一格跳
  const svgG = (cls, tr, html) => { const g = document.createElementNS('http://www.w3.org/2000/svg', 'g'); g.setAttribute('class', cls); if (tr) g.setAttribute('transform', tr); g.innerHTML = html; return g; };
  function retrigger(el, cls, ms) { if (!el) return; el.classList.remove(cls); el.getBoundingClientRect(); el.classList.add(cls); if (ms) setTimeout(() => el.classList.remove(cls), ms); }
  let sciTimer = 0;
  function sciToast(txt) {
    const el = $('#scit'); if (!el || !txt) return;
    el.innerHTML = `<div class="scitb">${iconHTML('lens', 20)}<span>${txt}</span></div>`;
    clearTimeout(sciTimer); sciTimer = setTimeout(() => { const e2 = $('#scit'); if (e2) e2.innerHTML = ''; }, S.fast ? 50 : 4500);
  }
  function shrinkFx(o) {
    const ly = $('#lyFx'), xy = tokXY(o.who); if (!ly || !xy) return;
    const [x, y] = xy, col = COL[S.g.players[o.who].char];
    retrigger($('#tok-' + o.who + ' .sc'), 'hit', 700);
    fxBurst(o.who, (o.from - o.to) + 2);
    const g = svgG('szpop', `translate(${x},${y - 46})`, `<text class="szt" style="fill:${col}">${o.from} → ${o.to}</text><text class="szt szc" y="-36">${fmt(T.lv.pop, { cnt: cnt(S.g.players[o.who].char, o.to) })}</text>`);
    ly.appendChild(g); setTimeout(() => g.remove(), 2300); peekFx(g);
    if (!S.story) sciToast(T.whySci[o.why]);
  }
  // v3.3 變大（長滿藻類、被黏住）：碎屑黏成一團，塊數變少，但塑膠沒有變少
  function growFx(o) {
    const ly = $('#lyFx'), xy = tokXY(o.who); if (!ly || !xy) return;
    const [x, y] = xy, col = COL[S.g.players[o.who].char];
    const g = svgG('szpop grow', `translate(${x},${y - 46})`, `<text class="szt" style="fill:${col}">${o.from} → ${o.to}</text><text class="szt szc" y="-36">${fmt(T.lv.popGrow, { cnt: cnt(S.g.players[o.who].char, o.to) })}</text>`);
    ly.appendChild(g); setTimeout(() => g.remove(), 1800); peekFx(g);
    if (!S.story && o.why === 'clump') sciToast(T.whySci.clump);
  }
  function netDrop(i, turtle) {
    const ly = $('#lyFx'), xy = tokXY(i); if (!ly || !xy) return;
    const [x, y] = xy;
    const html = turtle ? `<g class="tin"><circle r="42" class="tbg"/><g transform="scale(2.4)">${iconSVG('turtle', 1.7)}</g></g>`
      : HAS.fx_net ? `<g class="nin img"><image href="img/${PROBE.fx_net}" x="-46" y="-66" width="92" height="93"/></g>`
      : `<g class="nin"><rect x="-36" y="-42" width="72" height="74" rx="12"/><path d="M-24,-42 V32 M-12,-42 V32 M0,-42 V32 M12,-42 V32 M24,-42 V32 M-36,-30 H36 M-36,-18 H36 M-36,-6 H36 M-36,6 H36 M-36,18 H36"/></g>`;
    const g = svgG(turtle ? 'turtlefx' : 'netfx', `translate(${x},${y})`, html);
    ly.appendChild(g); setTimeout(() => g.remove(), 1700);
    retrigger($('#tok-' + i + ' .sc'), 'caught', 900);
  }
  const hop = i => retrigger($('#tok-' + i + ' .body'), 'hop');
  const litSpace = pos => { const id = pos === 'farm' ? 'farm' : N[pos] && N[pos].id; if (id) retrigger($('#sp-' + id), 'lit', 650); };

  // v3.4 完整一局專用的字（T.full），快速一局照用原本的
  const isFull = () => S.mode === 'full';
  const FT = () => (isFull() && T.full) || {};
  const cardT = k => Object.assign({}, T.cards[k], (FT().cards || {})[k]);
  const symT = k => Object.assign({}, T.sym[k], (FT().sym || {})[k]);
  const fullSkill = c => ((T.full && T.full.chars && T.full.chars[c]) || T.chars[c]).skill; // 選角頁、怎麼玩：都是完整一局的角色
  const skillOf = c => (isFull() ? fullSkill(c) : T.chars[c].skill);
  const bumpTxt = (o, wear, clump) => (o.mode === 'clump' && T.full ? T.full[clump] : wear);

  // ---------- 牌 ----------
  function fxHTML(k) {
    const y = T.sym[k]; if (!y) return '';
    return `<span class="fx">${y.fx.map(([t, v]) => `<i class="f-${t}"><svg viewBox="-8 -8 16 16" width="12" height="12"><path d="${FXI[t]}"/></svg>${v}</i>`).join('')}</span>`;
  }
  function cardHTML(k, o) {
    o = o || {};
    const c = o.mini ? T.cards[k] : cardT(k), cat = CAT[k] || 'move', y0 = (o.mini ? T.sym[k] : symT(k)) || {}, y = S.mode === 'judge' && y0.noteJudge ? Object.assign({}, y0, { note: y0.noteJudge }) : y0;
    const body = o.mini ? `<small>${c.eff}</small>` : `${fxHTML(k)}${y.note && !o.why ? `<small class="nt">${y.note}</small>` : ''}`;
    return `<button class="card c-${cat} ${o.mini ? 'mini' : ''} ${o.on ? 'on' : ''} ${o.off ? 'off' : ''}" data-k="${k}" title="${c.name}：${c.eff}" ${o.a ? `data-a="${o.a}" data-i="${o.i}"` : ''} ${o.dis ? 'disabled' : ''}>
      <span class="art">${iconHTML(k, 40)}<img src="img/card_${k}.webp" alt="" onerror="this.remove()"><span class="ctag">${T.cat[cat]}</span></span><b>${c.name}</b>${body}${o.why ? `<em>${o.why}</em>` : ''}${o.sci ? `<i class="csci">${iconHTML('lens', 12)}${c.sci}</i>` : ''}</button>`;
  }
  function evCardHTML(ev, big) {
    const e = T.events[ev];
    const ic = ev === 'straw' ? 'turtle' : ev === 'recycle' ? 'recycle' : ev === 'skyrain' ? 'rain' : ev === 'sunny' ? 'sun' : ev === 'typhoon' ? 'current' : ev === 'rain' ? 'rain' : ev === 'cleanup' ? 'beach' : ev === 'onshore' ? 'wave' : ev === 'biofoul' ? 'stick' : 'surface';
    return `<div class="evcard ${big ? 'big' : ''}" title="${e.name}：${e.eff}"><div class="evart"><span class="evicon">${iconHTML(ic, big ? 96 : 34)}</span><img src="img/ev_${ev}.webp" alt="" onerror="this.remove()"></div><div class="evtxt"><span class="kick">號外</span><b>${e.name}</b>${big ? `<p class="head">${e.head}</p>` : ''}<p class="eff">${e.eff}</p></div></div>`;
  }

  // ---------- 遊戲畫面 ----------
  function gameHTML() {
    return `<div class="game ${S.mode} ${S.fcShown ? 'endgame' : ''}">
      <header class="top" id="top"></header>
      <div class="bwrap" id="bw"><div class="board-frame" id="bf">${boardSVG()}<div class="cap" id="cap"></div><div class="scit" id="scit"></div><div class="story" id="story"></div><div class="clr" id="clr">${clrHTML()}</div></div><div class="story-side" id="storyS" data-empty="${T.story.empty}"></div></div><div class="optip" id="optip"></div><div class="story2" id="story2" data-empty="${T.story.empty}"></div>
      <section class="pan" id="pan"></section>
      <div id="modal"></div><div id="logm"></div><div id="coach"></div><div id="askm"></div><div id="turnc"></div>${S.demo ? `<div class="demo-bar">${T.title.demo}</div>` : ''}
    </div>`;
  }
  function topHTML() {
    const g = S.g;
    const r = g.R.cap ? fmt(T.game.roundOf, { n: g.round, m: g.R.cap }) : fmt(T.game.round, { n: g.round });
    return `<button class="btn ghost homeb" data-a="askHome" title="${T.game.homeAsk}">${iconHTML('home', 18)}<span>${T.game.homeBtn}</span></button>
      <span class="round">${r}</span>
      <div class="nextev"><span class="lab">${T.game.next}</span>${evCardHTML(g.nextEvent)}</div>
      ${progHTML()}
      <span class="hint">${iconHTML('lens', 20)}${T.game.magnify}</span>`;
  }
  // 進度條：4 區，每個角色在自己的位置；旁邊是「你」的大小 5→1
  const PROG_AT = { 16: 2.6, 17: 5.2, 18: 7.8 };
  const progAt = p => p.farm ? 4.6 : PROG_AT[p.pos] != null ? PROG_AT[p.pos] : p.pos;
  const meOf = () => { const g = S.g; if (!g || S.demo) return null; const c = E.cur(g); return !c.bot ? c : humans()[0] || null; };
  // v3.10 動畫速度鈕（頂列「碎成幾塊」旁邊）：點一下換 慢 → 標準 → 快，跟設定頁同一個設定，馬上生效
  function spdHTML() {
    const sp = S.pref.speed || 1, cur = T.about.speeds.find(x => x[1] === sp) || T.about.speeds[1];
    return `<button class="spdb" data-a="spdCycle" title="${T.game.speedTip}">${iconHTML('clock', 16)}<span>${T.game.speedLab}</span><b>${cur[0]}</b></button>`;
  }
  function progHTML() {
    const g = S.g, judge = S.mode === 'judge', me = meOf();
    const segs = [[1, 0, 3.5], [2, 3.5, 7.5], [3, 7.5, 11.5], [4, 11.5, 15]];
    const pct = v => (v / 15 * 100).toFixed(1);
    const seen = {};
    const marks = g.players.slice().sort((a, b) => (a === me) - (b === me)).map(p => {
      const v = progAt(p), k = Math.round(v * 2), n = seen[k] = (seen[k] || 0) + 1;
      return `<span class="pm ${p === me ? 'me' : ''}" style="left:${pct(v)}%;--n:${n - 1}" title="${pname(p)}">${chipSVG(p.char, p === me ? 26 : 20, p.size)}</span>`;
    }).join('');
    const bar = `<div class="prog"><span class="lab">${T.prog.head}</span><div class="ptrack">${segs.map(([z, a, b]) => `<i class="pz ${judge && z === 1 ? 'off' : ''}" style="left:${pct(a)}%;width:${pct(b - a)}%;background:${ZT[z]}"></i>`).join('')}${marks}<span class="pgoal">${iconHTML('table', 22)}</span></div></div>`;
    if (!me) return bar;
    const lab = humans().length > 1 ? fmt(T.prog.sizeOf, { name: short(me) }) : T.prog.size;
    return bar + `<div class="mysz"><span class="lab">${lab}</span>${[5, 4, 3, 2, 1].map(n => `<span class="ms ${n === me.size ? 'on' : ''} ${n > me.size ? 'gone' : ''}" style="--k:${(SCALE[n] / 1.05).toFixed(2)}" title="${lvTip(me.char, n)}">${chipSVG(me.char, 28, n)}<b>${cntShort(me.char, n)}</b></span>`).join('')}</div>` + spdHTML();
  }
  // 你的大小還太大、前面 6 格內會被攔的格子：紅圈微微閃
  function markDanger() {
    const g = S.g, me = meOf(), hot = new Set();
    if (me && !me.farm && me.pos !== GOAL) for (const t of E.threats(g, me)) if (t.d <= 6 && me.size >= t.min) hot.add(t.at);
    N.forEach((t, i) => { const el = $('#sp-' + t.id); if (el && el.classList.contains('ck')) el.classList.toggle('warn', hot.has(i)); });
  }
  const avatar = (p, w) => `<span class="pav" style="--c:${COL[p.char]};width:${w}px;height:${w}px"><img src="img/char_${p.char}.webp" alt="" onerror="this.remove()"><span class="pavs">${chipSVG(p.char, Math.round(w * 0.5), p.size)}</span></span>`;
  function playerChip(p) {
    const g = S.g, on = g.turn === p.id && g.phase !== 'over';
    const dots = Array.from({ length: 5 }, (_, i) => `<i class="${i < p.size ? 'on' : ''}" style="${i < p.size ? 'background:' + COL[p.char] : ''}"></i>`).join('');
    const tgt = S.sel && S.sel.needT && S.sel.targets.includes(p.id);
    const st = p.pos === GOAL ? T.game.done : p.farm ? T.game.farm : p.stuck ? T.game.stuck : '';
    const seen = spotNow().includes(p.id) ? `<em class="spottag">${T.full.spotTag}</em>` : '';
    const lk = g.R.leak && p.pos !== GOAL ? `・${fmt(T.full.leakLeft, { n: E.leaksLeft(g, p) })}` : '';
    return `<div class="pchip ${on ? 'on' : ''} ${tgt ? 'tgt' : ''}" ${tgt ? `data-a="target" data-p="${p.id}"` : ''}>
      ${avatar(p, 44)}<div class="pc"><div class="pn"><b>${pname(p)}</b><span class="sz" title="${lvTip(p.char, p.size)}">${dots}</span>${seen}</div><span class="where">${T.game.at}「${p.farm ? T.space.farm.name : spaceName(p.pos)}」${st ? `・<em>${st}</em>` : ''}・${p.hand.length}${T.game.cards}${lk}</span></div></div>`;
  }
  function panHTML() {
    const g = S.g, p = E.cur(g);
    const chips = g.players.map(playerChip).join('');
    const myTurn = !p.bot && !S.anim && g.phase !== 'over' && !S.demo;
    let hand = '', act = '';
    if (myTurn && g.phase === 'play') {
      hand = p.hand.map((k, i) => {
        const ok = E.canPlay(g, p, k);
        return cardHTML(k, { a: 'card', i, on: S.sel && S.sel.i === i, off: !ok, why: ok ? '' : T.game.cant[k] });
      }).join('');
      if (S.sel) {
        const pv = S.sel.pv;
        let line = '';
        if (S.sel.needT && S.sel.target == null) line = T.game.chooseTarget;
        else if (pv) line = previewText(pv);
        act = `<div class="act"><p class="pv">${line}</p>
          ${S.sel.canPlay ? `<button class="btn ink" id="btnPlay" data-a="doPlay" ${S.sel.needT && S.sel.target == null ? 'disabled' : ''}>${T.game.play}</button>` : ''}
          <button class="btn" data-a="doDrift">${T.game.drift}</button>
          <button class="lnk" data-a="cancel">${T.game.cancel}</button></div>`;
      }
    } else if ((p.bot || S.demo) && S.botPlay && S.botPlay.who === p.id) {
      const bp = S.botPlay, mv = bp.out.filter(o => (o.k === 'move' || o.k === 'jump') && o.who === p.id).pop();
      const go = mv ? (mv.caught ? fmt(T.game.botCaught, { place: spaceName(mv.caught.at) }) : fmt(T.game.botTo, { place: mv.farm ? T.space.farm.name : spaceName(mv.k === 'move' ? mv.path[mv.path.length - 1] : mv.land) })) : '';
      const d = [go, describe(bp.out, p).replace(/^：/, '')].filter(Boolean).join('，');
      hand = `<div class="bplay" style="--c:${COL[p.char]}">${bp.drift ? `<div class="card bdrift"><b>${T.drift.name}</b><small>${T.game.botDriftEff}</small></div>` : cardHTML(bp.card, { dis: true })}
        <div class="bpx"><b>${fmt(bp.drift ? T.game.botDrift : T.game.botPlayed, { name: pname(p) })}</b>${d ? `<p>${d}</p>` : ''}</div></div>`;
    } else if (p.bot || S.demo) {
      const me = humans().length === 1 ? humans()[0] : null;
      hand = me && !S.demo ? `<p class="wait">${fmt(T.game.yourHand, { name: short(p) })}</p>` + me.hand.map(k => cardHTML(k, { dis: true })).join('')
        : p.hand.map(() => '<div class="card back"></div>').join('');
    } else {
      hand = p.hand.map(k => cardHTML(k, { dis: true })).join('');
    }
    const taking = myTurn && g.phase === 'take';
    const mkt = g.market.map((k, i) => cardHTML(k, { a: taking ? 'take' : '', i, dis: !taking })).join('');
    return `<div class="plist">${chips}</div>
      <div class="turn ${myTurn ? 'mine' : ''}">
        <div class="tw">${avatar(p, 34)}<b>${T.game.you}：${pname(p)}</b><span class="sk">${skillOf(p.char)}</span></div>
        <div class="hand">${hand}</div>${act}
      </div>
      <div class="mkt ${taking ? 'taking' : ''}"><div class="mh">${taking ? T.game.pickHint : T.game.market}</div><div class="mc"><div class="deckp" title="${T.game.deck}：${g.deck.length}"><img src="img/card_back.webp" alt="" onerror="this.parentNode.remove()"><span>${g.deck.length}</span></div>${mkt}</div></div>`;
  }
  // v3.7「號外之後」：這張牌出完、這輪號外發生以後，自己會在哪、多大。
  // 這輪最後一個出牌：用引擎把這輪走完（含「看得見才撿得到」），結果是確定的；
  // 後面還有人沒出：只算號外本身（誰會被看見要等大家走完，照舊用文字提醒）。跟一般預覽一樣就不顯示。
  function afterOf(pv) {
    if (pv.after !== undefined) return pv.after;
    let a = null;
    try {
      const g0 = pv.game, m = pv.me;
      if (g0 && g0.nextEvent && !pv.over && m.pos !== GOAL && !m.farm && !m.stuck && !pv.out.some(o => o.k === 'event')) {
        const h = E.clone(g0), steps = E.next(h);
        let res = null, exact = false;
        if (!steps.some(st => st.k === 'final' || st.k === 'cap')) {
          if (steps.some(st => st.k === 'event' && !st.early)) { res = h; exact = true; }
          else { const h2 = E.clone(g0); h2.R = Object.assign({}, h2.R, { spot: null }); res = E.afterEvent(h2); }
        }
        const q = res && res.players[m.id];
        if (q && !q.stuck && (q.pos !== m.pos || q.size !== m.size || !!q.farm !== !!m.farm)) a = { pos: q.pos, size: q.size, farm: !!q.farm, ev: g0.nextEvent, exact };
      }
    } catch (e) { a = null; }
    return (pv.after = a);
  }
  function previewText(pv) {
    const me = pv.me, out = pv.out, g = S.g;
    const mv = out.filter(o => (o.k === 'move' || o.k === 'jump') && o.who === me.id).pop();
    if (me.pos === GOAL) return g.R.finishRound && !pv.over ? T.game.arriveRound : T.game.win;
    const afterTxt = () => { const af = afterOf(pv); return af && T.events[af.ev] ? fmt(T.game.previewAfter, { ev: T.events[af.ev].name, to: af.farm ? T.space.farm.name : spaceName(af.pos), size: af.size, cnt: cnt(me.char, af.size) }) : ''; };
    if (mv && mv.caught) {
      const cid = mv.caught.act === 'turtle' ? 'turtle' : mv.caught.id; let sz = E.cur(g).size; // v3.9：寫出「你多大、這裡攔多大」
      for (const o of out) { if (o === mv) break; if (o.k === 'size' && o.who === me.id) sz = o.to; }
      const why = mv.caught.act === 'turtle' ? fmt(T.rule.turtle, { size: sz, min: (E.NODES[mv.caught.at].gate || {}).min || 3 }) : fmt(T.rule.caught, { size: sz, min: E.catchMin(g, E.cur(g), mv.caught.at) });
      return joinWhy(fmt(T.game.previewCaught, { at: spaceName(mv.caught.at), what: (FT().caughtPv || {})[cid] || (T.caughtPv || T.caught)[cid] }), why) + afterTxt();
    }
    let s = fmt(T.game.preview, { to: spaceName(me.pos), size: me.size, cnt: cnt(me.char, me.size) });
    if (isFull() && S.sel && S.sel.card === 'sun' && E.shaded(g, E.cur(g).pos)) s += T.full.previewShade;
    const bump = out.find(o => o.k === 'bump');
    if (bump) s += fmt(bumpTxt(bump, T.game.previewBump, 'previewClump'), { who: bump.with.map(i => short(g.players[i])).join('、') });
    if (out.some(o => o.k === 'event' && o.early)) s += T.game.previewLens;
    if (mv && mv.leak) s += fmt(T.full.previewLeak, { size: E.catchMin(g, E.cur(g), mv.leak[mv.leak.length - 1]), at: spaceName(mv.leak[mv.leak.length - 1]), n: E.leaksLeft(pv.game, me) });
    if (pv.game && pv.game.R.spot && !pv.over && E.spotWho(pv.game).includes(me.id)) s += T.full.previewSpot;
    return s + afterTxt();
  }
  function drawPreview() {
    const ly = $('#lyPrev'); if (!ly) return;
    if (!S.sel || !S.sel.pv) { ly.innerHTML = ''; return; }
    const g = S.g, me = E.cur(g), pv = S.sel.pv;
    let s = '';
    const mv = pv.out.filter(o => (o.k === 'move' || o.k === 'jump') && o.who === me.id)[0];
    const path = mv ? (mv.k === 'move' ? mv.path : [mv.from, mv.land]) : [me.pos];
    if (path.length > 1) s += `<polyline points="${path.map(i => P[i].join(',')).join(' ')}" class="pvline" marker-end="url(#arG)"/>`;
    const [x, y] = tokPos(me.id, pv.me.pos, pv.me.farm);
    s += `<g class="ghost" transform="translate(${x},${y}) scale(${SCALE[pv.me.size]})">${tokBody(me.char, pv.me.size)}</g>`;
    const af = afterOf(pv);
    if (af) {
      let [ax, ay] = tokPos(me.id, af.pos, af.farm);
      const same = af.pos === pv.me.pos && af.farm === !!pv.me.farm;
      if (same) { ax += 30; ay -= 22; } else s += `<line x1="${x}" y1="${y}" x2="${ax}" y2="${ay}" class="pvafl"/>`;
      s += `<g class="ghost after" transform="translate(${ax},${ay}) scale(${SCALE[af.size]})">${tokBody(me.char, af.size)}</g>`;
      s += `<g class="pvaft" transform="translate(${ax},${ay - 40})"><rect x="-38" y="-15" width="76" height="26" rx="8"/><text y="5">${T.game.afterTag}・${af.size}</text></g>`;
    }
    if (pv.game && pv.game.R.spot && !pv.over && E.spotWho(pv.game).includes(me.id)) s += `<g class="tok spot pvspot" transform="translate(${x},${y})">${EYE}</g>`;
    if (mv && mv.caught) { const [cx, cy] = P[mv.caught.at]; s += `<g class="pvx" transform="translate(${cx},${cy})"><circle r="40"/><path d="M-16,-16 L16,16 M16,-16 L-16,16"/></g>`; }
    const moved = new Set();
    for (const o of pv.out) if (o.who !== me.id && (o.k === 'back' || o.k === 'size' || o.k === 'move' || o.k === 'jump')) moved.add(o.who);
    for (const id of moved) {
      const q = pv.players[id]; const [qx, qy] = tokPos(id, q.pos, q.farm);
      s += `<g class="ghost other" transform="translate(${qx},${qy}) scale(${SCALE[q.size]})">${tokBody(q.char, q.size)}</g>`;
    }
    ly.innerHTML = s;
  }
  function fitBoard() {
    const bw = $('#bw'), bf = $('#bf'); if (!bw || !bf) return;
    const narrow = isNarrow();
    const aw = bw.clientWidth - 20, ah = bw.clientHeight - 6, tabp = isTabP();
    let w = narrow ? Math.max(aw + 20, 900) : tabp ? aw + 4 : Math.max(280, Math.min(aw, ah * VW / VH)), side = 0, pad = '';
    // v3.6 舞台：報導卡永遠在左邊一欄，寬度跟著舞台寬度連續變化（272～360），地圖在右邊剩下的空間置中。沒有門檻、不會跳。
    if (STG.on) {
      side = Math.round(Math.min(360, Math.max(272, STG.w * 0.165)));
      w = Math.max(280, Math.min(aw - side - 14, ah * VW / VH)); pad = (side + 24) + 'px';
    } else
    // v3.3 報導卡放在地圖旁邊的空白（寬螢幕兩邊常常空著）；空白不夠，就把地圖縮小最多 20%（大螢幕地圖還有 1150px 以上就照縮）讓出一欄
    if (!narrow && !tabp) {
      const room = (aw - w) / 2, w1 = Math.min(aw - SIDE_W - 12, ah * VW / VH);
      if (room >= 250) side = Math.min(400, room - 12);
      else if (w1 >= w * 0.8 || w1 >= 1150) { side = SIDE_W + (w1 >= 1150 ? 28 : 0); w = Math.min(aw - side - 12, ah * VW / VH); pad = (side + 22) + 'px'; }
    }
    // 旁邊放不下、又是快速一局：報導卡疊在地圖最左邊那一條（生活區，快速一局沒開放，蓋住也沒關係），地圖維持最大
    const strip = !side && !narrow && !tabp && S.mode === 'judge';
    S.sideStory = !!side; S.stripStory = strip;
    bw.classList.toggle('sidest', !!side); bw.classList.toggle('stripst', strip); bw.style.paddingLeft = pad;
    bf.style.width = w + 'px'; bf.style.height = (w * VH / VW) + 'px';
    const ss = $('#storyS');
    if (ss) {
      if (side && STG.on) { // v3.6：報導卡跟地圖上緣對齊；地圖上下有空的話，報導卡可以往下長
        const top = Math.max(6, Math.round(bf.offsetTop)); ss.style.width = side + 'px'; ss.style.left = ''; ss.style.top = top + 'px'; ss.style.maxHeight = (bw.clientHeight - top - 6) + 'px'; }
      else if (side) { ss.style.width = side + 'px'; ss.style.left = ss.style.top = ss.style.maxHeight = ''; }
      else if (strip) { const sw = Math.round(w * 0.19); ss.style.width = sw + 'px'; ss.style.left = (bf.offsetLeft + 6) + 'px'; ss.style.top = (bf.offsetTop + 6) + 'px'; ss.style.maxHeight = (w * VH / VW - 12) + 'px'; }
      else ss.style.width = ss.style.left = ss.style.top = ss.style.maxHeight = '';
    }
    const cp = $('#cap'); if (cp) cp.style.left = strip ? Math.round(w * 0.19 + 14) + 'px' : '';
    storyMore();
  }
  const SIDE_W = 262; // 報導卡側欄的寬度（地圖要讓出來的時候）
  // v3.3 平板直放：地圖整張縮到螢幕寬（不用左右滑），報導卡在地圖下面，手牌、桌上的牌在最下面（html.tabp，CSS 照這個排）
  // v3.6：寬度上限 1100 → 1200、高度下限 800 → 700（直放的視窗都走這一版，不會掉進橫放的舞台）
  const isTabP = () => innerHeight > innerWidth && innerWidth >= 600 && innerWidth <= 1200 && innerHeight >= 700;
  // v3.6 舞台縮放：電腦、平板橫放（寬 > 820、高 ≥ 480）的遊戲畫面，一律先用固定的「設計尺寸」排好，
  // 再整個等比例縮放到螢幕大小。設計尺寸至少 1320×900：比例越寬，邏輯寬度越大（地圖兩邊留白）；越方，邏輯高度越大。
  // 排版只跟螢幕「比例」有關、跟大小無關，所以拉視窗、換電腦、Windows 125%／150% 縮放，都不會在某個寬度突然換版。
  // CSS 裡看螢幕寬高的 @media 規則都加了 :where(html:not(.stage))，舞台上一律不生效。
  const STAGE_W = 1320, STAGE_H = 900;
  const STG = { on: false, s: 1, w: 0, h: 0 };
  const isStage = () => !isTabP() && innerWidth > 820 && innerHeight >= 480;
  function layoutClass() {
    const r = document.documentElement;
    r.classList.toggle('tabp', isTabP());
    r.classList.toggle('touch', !!(window.matchMedia && matchMedia('(pointer: coarse)').matches));
    STG.on = S.screen === 'game' && isStage();
    r.classList.toggle('stage', STG.on);
    if (STG.on) {
      const W = innerWidth, H = innerHeight, s = Math.min(W / STAGE_W, H / STAGE_H);
      STG.s = s; STG.w = W / s; STG.h = H / s;
      r.style.setProperty('--s', s.toFixed(5)); r.style.setProperty('--lw', STG.w.toFixed(2) + 'px'); r.style.setProperty('--lh', STG.h.toFixed(2) + 'px');
    } else { STG.s = 1; STG.w = innerWidth; STG.h = innerHeight; }
  }
  // 螢幕座標（getBoundingClientRect、innerWidth）換成舞台裡的座標：舞台從左上角開始縮放，除以縮放倍率就好
  const stageRect = el => { const r = el.getBoundingClientRect(), k = STG.on ? STG.s : 1; return { left: r.left / k, top: r.top / k, right: r.right / k, bottom: r.bottom / k, width: r.width / k, height: r.height / k }; };
  layoutClass();
  // 手機上棋盤比螢幕寬：捲到某個位置
  const isNarrow = () => !isTabP() && !isStage(); // v3.6：手機（寬 ≤ 820 或高 < 480）；CSS 的窄螢幕條件（寬 ≤ 820 或高 ≤ 560）在舞台上不生效
  function follow(pos, farm, now) {
    const bw = $('#bw'), bf = $('#bf'); if (!bw || !bf || !isNarrow()) return;
    const x = (farm ? FARM : P[pos])[0] * bf.clientWidth / VW;
    bw.scrollTo({ left: Math.max(0, x - bw.clientWidth / 2), behavior: S.fast || now ? 'auto' : 'smooth' });
  }
  // 現在如果輪到號外，誰會被看見（只有完整一局；動畫中、結束後不標）
  const spotNow = () => (S.g && S.g.R.spot && !S.anim && S.g.phase !== 'over' && !S.modal ? E.spotWho(S.g) : []);
  function update() {
    if (S.screen !== 'game') return;
    setHTML('#top', topHTML());
    setHTML('#pan', panHTML());
    setHTML('#cap', S.cap ? `<div class="capbox">${S.cap}</div>` : '');
    for (const id of ['#story', '#story2', '#storyS']) { const el = $(id); if (el && S.story && !el.firstElementChild) el.innerHTML = storyHTML(S.story); }
    storySide();
    drawPreview(); markDanger();
    for (const q of S.g.players) { const el = $('#tok-' + q.id); if (el) el.classList.toggle('tgt', !!(S.sel && S.sel.needT && S.sel.targets.includes(q.id))); }
    { const seen = spotNow(); for (const q of S.g.players) { const el = $('#tok-' + q.id); if (el) el.classList.toggle('spot', seen.includes(q.id)); } }
    fitBoard();
    if (!S.anim) { const c = E.cur(S.g); follow(S.sel && S.sel.pv ? S.sel.pv.me.pos : c.pos, c.farm); }
    { const gm = $('.game'); if (gm) gm.classList.toggle('cfocus', S.coach >= 1 && S.coach <= 5); }
    placeCoach();
  }
  function render() {
    layoutClass();
    const app = $('#app');
    app.className = 'scr-' + S.screen;
    if (S.screen === 'title') app.innerHTML = titleHTML();
    else if (S.screen === 'how') app.innerHTML = howHTML();
    else if (S.screen === 'about') app.innerHTML = aboutHTML();
    else if (S.screen === 'setup') app.innerHTML = setupHTML();
    else if (S.screen === 'end') app.innerHTML = endHTML();
    else if (S.screen === 'museum' && window.MUS) app.innerHTML = MUS.html();
    else if (S.screen === 'intro') { if (S.intro) app.innerHTML = introHTML(); }
    else { app.innerHTML = gameHTML(); buildTokens(); update(); }
  }
  addEventListener('resize', () => { layoutClass(); if (S.screen === 'game') { fitBoard(); placeCoach(); } else if (S.screen === 'intro' && S.intro && S.intro.relayout) S.intro.relayout(); });
  addEventListener('scroll', e => { if (S.screen !== 'game') return; if (e.target && e.target.id === 'storyS') storyMore(); if (S.coach) placeCoach(); }, { capture: true, passive: true });
  // v3.6 報導卡側欄放不下：底下淡出、標「往下還有」（捲到底就拿掉），不再像被切掉一半
  function storyMore() { const ss = $('#storyS'); if (!ss) return; ss.classList.toggle('more', S.sideStory && ss.scrollHeight - ss.clientHeight - ss.scrollTop > 6); }
  const setCap = txt => { S.cap = txt; const c = $('#cap'); if (c) c.innerHTML = txt ? `<div class="capbox">${txt}</div>` : ''; };

  // ---------- v1.5 現場報導：每一步發生了什麼、為什麼 ----------
  const TS = () => T.story;
  const imgTag = (src, fb) => src ? `<img src="${src}" alt=""${fb ? ` data-fb="${fb}"` : ''} onerror="if(this.dataset.fb){this.src=this.dataset.fb;this.dataset.fb=''}else this.remove()">` : '';
  const placeImg = id => 'img/sp_' + id + '.webp';
  const placeFb = id => (window.MUS && MUS.stationImg) ? MUS.stationImg(id) : '';
  // 一串結果 → 每個人一行：「寶特瓶：大小 5→3・前進到「海面」」
  function fxLines(out, opt) {
    const g = S.g, rows = new Map(), add = (i, t) => { if (!rows.has(i)) rows.set(i, []); rows.get(i).push(t); };
    const sy = TS().ev; let bump = null;
    const sz = g.players.map((q, i) => curSize[i] != null ? curSize[i] : q.size), R = T.rule;
    const why = (o, place) => { // 被攔、漏網的原因：大小 vs 門檻
      const q = g.players[o.who], at = o.caught ? o.caught.at : place;
      if (o.caught && o.caught.act === 'turtle') return fmt(R.turtle, { size: sz[o.who], min: (E.NODES[at].gate || {}).min || 3 });
      return fmt(R.caught, { size: sz[o.who], min: E.catchMin(g, q, at) });
    };
    for (const o of out) {
      if (o.k === 'event') break;
      if (o.k === 'size') sz[o.who] = o.to;
      if (o.k === 'size') add(o.who, fmt(sy.size, { ca: cnt(g.players[o.who].char, o.from), cb: cnt(g.players[o.who].char, o.to) }) + (o.why && T.why[o.why] && !(opt && opt.self === o.who && o.why === opt.card) ? `（${T.why[o.why]}）` : ''));
      else if (o.k === 'move' && o.path.length > 1) { if (o.leak) for (const at of o.leak) add(o.who, fmt(sy.leak, { place: spaceName(at) }) + fmt(R.leak, { size: sz[o.who], min: E.catchMin(g, g.players[o.who], at), n: E.leaksLeft(g, g.players[o.who]) })); add(o.who, o.caught ? fmt(sy.caught, { place: spaceName(o.caught.at) }) + why(o) : fmt(sy.move, { place: spaceName(o.to) })); }
      else if (o.k === 'jump') add(o.who, o.caught ? fmt(sy.caught, { place: spaceName(o.caught.at) }) + why(o) : o.leak ? fmt(sy.leak, { place: spaceName(o.land) }) + fmt(R.leak, { size: sz[o.who], min: E.catchMin(g, g.players[o.who], o.land), n: E.leaksLeft(g, g.players[o.who]) }) : fmt(sy.jump, { place: o.farm ? T.space.farm.name : spaceName(o.land) }));
      else if (o.k === 'back') add(o.who, (o.why === 'recycle' ? sy.backRecycle : fmt(sy.back, { place: spaceName(o.to) })) + (R.back[o.why] ? fmt(R.back[o.why], { size: sz[o.who] }) : T.why[o.why] && o.why !== 'recycle' ? `（${T.why[o.why]}）` : ''));
      else if (o.k === 'bump') bump = fmt(bumpTxt(o, TS().bump, 'storyClump'), { a: short(g.players[o.who]), b: o.with.map(i => short(g.players[i])).join('、') });
    }
    const lines = [...rows].map(([i, t]) => ({ who: i, txt: t.join('・') }));
    return { lines, bump };
  }
  function storyHTML(o, inLog) {
    const g = S.g;
    const all = o.lines || [], cut = inLog ? all.length : 3;
    const lines = all.slice(0, cut).map(l => `<li>${chipSVG(g.players[l.who].char, 20, g.players[l.who].size)}<b>${short(g.players[l.who])}</b>${l.txt}</li>`).join('')
      + (all.length > cut ? `<li class="smore">${fmt(T.game.storyMoreFx, { n: all.length - cut })}</li>` : '');
    return `<div class="stc ${inLog ? 'inlog' : ''} ${o.kind || ''}"${inLog ? '' : ' data-a="storyT"'}>
      ${o.img ? `<div class="sim ${/\/sp_/.test(o.img) ? 'round' : ''}">${imgTag(o.img, o.fb)}</div>` : ''}
      <div class="stx"><b class="stt">${o.t}</b>
        ${o.d ? `<p class="sd sdtop">${iconHTML('lens', 16)}${o.d}</p>` : ''}
        ${lines ? `<ul class="sfx">${lines}</ul>` : o.none ? `<p class="snone">${o.none}</p>` : ''}
        ${o.bump ? `<p class="sbump">${o.bump}</p>` : ''}
        ${o.place ? `<p class="splace">${iconHTML(o.placeIcon || 'home', 16)}<b>${o.place.name}</b>${o.place.txt}</p>` : ''}
</div>${inLog ? '' : `<button class="loglink" data-a="log">${TS().log}（${S.log.length}）›</button>`}</div>`;
  }
  // 報導卡放在沒人用的那一邊：生活區、天空有人 → 右上；沒有 → 左上（評審版一直在左上）
  function storySide() {
    const el = $('#story'); if (!el || !S.g) return;
    const skyPv = !!(S.sel && S.sel.pv && S.sel.pv.out.some(o => o.k === 'move' && o.path.some(i => i >= E.SKY))); // 選的牌會飛上天：報導卡讓開
    el.classList.toggle('left', !skyPv && !S.g.players.some(p => [1, 5].includes(E.zoneOf(p.pos)) && !p.farm && p.pos !== E.GOAL));
  }
  function setStory(o) {
    if (!S.g) return;
    storySide();
    o.round = o.round || S.g.round; S.story = o; S.log.push(o);
    for (const id of ['#story', '#story2', '#storyS']) { const el = $(id); if (el) { el.innerHTML = storyHTML(o); retrigger(el.firstElementChild, 'stin'); el.scrollTop = 0; } }
    requestAnimationFrame(storyMore);
    // 中小螢幕：報導卡 5 秒後縮成一行，不擋住地圖；點一下再展開
    clearTimeout(S.storyT);
    if (!S.sideStory && !S.stripStory && !isNarrow() && !isTabP())
      S.storyT = setTimeout(() => { const c = $('#story .stc'); if (c) c.classList.add('mini'); }, S.fast ? 50 : 5000);
  }
  // 出一張牌 → 一則報導
  function playStory(p, card, a, from, out) {
    const k = a.drift ? 'drift' : card, c = k === 'sun' && isFull() && E.shaded(S.g, from) ? T.full.sunShade : TS().card[k];
    const tgt = a.target != null ? S.g.players[a.target] : null;
    const t = fmt(c.t, { name: pname(p), place: spaceName(from), target: tgt ? short(tgt) : '' });
    const { lines, bump } = fxLines(out, { self: p.id, card: k });
    let place = null, placeIcon = null;
    const mine = out.filter(o => o.who === p.id && (o.k === 'move' || o.k === 'jump') && o.k !== 'event');
    const last = mine[mine.length - 1];
    if (last && !last.caught && p.pos !== from) { const id = N[p.pos].id; place = { name: fmt(TS().arrive, { place: spaceName(p.pos) }), txt: TS().place[id] || '' }; placeIcon = id; }
    const img = a.drift ? placeImg(N[p.pos].id) : `img/card_${k}.webp`;
    return { kind: 'play', t, d: c.d, lines, bump, place, placeIcon, img, fb: a.drift ? placeFb(N[p.pos].id) : '' };
  }

  // ---------- 播放一串結果 ----------
  let curPos = [], curSize = [], curFarm = [];
  function snap() { curPos = S.g.players.map(p => p.pos); curSize = S.g.players.map(p => p.size); curFarm = S.g.players.map(p => p.farm); }
  async function playOut(out, my) {
    const g = S.g;
    for (const o of out) {
      if (my !== S.gen) return;
      const p = g.players[o.who];
      if (o.k === 'size') {
        setTok(o.who, curPos[o.who], o.to, curFarm[o.who]); curSize[o.who] = o.to;
        if (o.to < o.from) { shrinkFx(o); await wait(p === meOf() ? 1000 : 720); }
        else { growFx(o); await wait(p === meOf() ? 1000 : 720); }
      } else if (o.k === 'move') {
        follow(o.path[o.path.length - 1], false);
        for (const i of o.path.slice(1)) {
          const prev = curPos[o.who], lift = i === E.SKY && prev < E.SKY;
          if (lift) { setCap(fmt(T.game.sky, { name: pname(p) })); skyLift(o.who, prev); await wait(380); }
          curPos[o.who] = i; setTok(o.who, i, curSize[o.who], false);
          if (lift) retrigger($('#tok-' + o.who + ' .body'), 'lift'); else hop(o.who);
          litSpace(i); await wait(lift ? 560 : 260);
          if (o.leak && o.leak.includes(i)) await leakFx(i, p);
          else { const pid = passOf(o, p, i, prev); if (pid) await passFx(pid, pid === 'deep' ? E.DEEP : i, p); }
          if (enteredChain(i)) await foodChain(p);
        }
        if (o.caught) await showCaught(o, p);
        else if (o.win && g.R.finishRound && g.phase !== 'over') { setCap(fmt(T.game.arrive, { name: pname(p) })); stamp(GOAL, '上桌'); await wait(1300); }
      } else if (o.k === 'jump') {
        curPos[o.who] = o.land; setTok(o.who, o.land, curSize[o.who], false); hop(o.who); litSpace(o.land);
        if (o.why === 'fall') setCap(fmt(T.game.fall, { name: pname(p) }));
        await wait(650);
        if (enteredChain(o.land)) await foodChain(p);
        if (o.caught) await showCaught(o, p);
        else if (o.leak) await leakFx(o.land, p);
        else { const pid = passOf(o, p, o.land, o.from); if (pid) await passFx(pid, pid === 'deep' ? E.DEEP : o.land, p); }
      } else if (o.k === 'back') { // v3.0：被清走 → 下一個接上（回收：回到家裡重新做）
        const rc = o.why === 'recycle';
        liftOut(o.who); if (!rc) bumpCleared();
        await wait(480);
        curPos[o.who] = o.to; setTok(o.who, o.to, curSize[o.who], false, true);
        nextOne(o.who, rc ? T.intro.recycleTag : '');
        await wait(700);
      } else if (o.k === 'bump') {
        stamp(curPos[o.who], o.mode === 'clump' ? T.full.stampClump : '摩擦');
        for (const id of [o.who].concat(o.with)) retrigger($('#tok-' + id + ' .sc'), id === o.who ? 'bumpL' : 'bumpR', 700);
        setCap(fmt(bumpTxt(o, T.game.bump, 'clump'), { a: short(p), b: o.with.map(i => short(g.players[i])).join('、') }));
        await wait(700);
      } else if (o.k === 'event') {
        await showEvent(o, my);
      }
    }
  }
  // v3.5 漏網之魚：蓋章＋一句科學
  async function leakFx(at, p) {
    stamp(at, T.full.leakStamp);
    setCap(fmt(T.full.leakCap, { name: pname(p), at: spaceName(at), size: E.catchMin(S.g, p, at) }));
    sciToast(T.full.leakSci);
    await wait(1100);
  }
  // v3.5 看得見才撿得到：號外之前，跑最前面又看得見的那一塊被發現
  async function showSpot(st, my) {
    const g = S.g;
    for (const id of st.who) {
      const p = g.players[id];
      follow(curPos[id], false);
      retrigger($('#tok-' + id + ' .sc'), 'hit', 700);
      stamp(curPos[id], T.full.spotStamp);
      setCap(fmt(T.full.spotCap, { name: pname(p), size: curSize[id], cnt: cnt(p.char, curSize[id]) }));
      { const f = fxLines(st.out.filter(o => o.who === id)); setStory({ kind: 'spot', t: fmt(T.full.spotStory.t, { name: pname(p), size: curSize[id] }), d: T.full.spotStory.d, lines: f.lines, img: 'img/card_news.webp' }); }
      update();
      await wait(1000);
      if (my !== S.gen) return;
    }
    await playOut(st.out, my);
  }
  async function showCaught(o, p) {
    const turtle = o.caught.act === 'turtle', relay = o.caught.act === 'back';
    netDrop(o.who, turtle);
    await wait(420);
    stamp(o.caught.at, turtle ? '海龜吞了' : o.caught.act === 'farm' ? '攔下' : (T.intro.relayStamp[o.caught.id] || '抓到'));
    if (relay) { liftOut(o.who); bumpCleared(); }
    const cwhy = turtle ? fmt(T.rule.turtle, { size: curSize[o.who], min: (E.NODES[o.caught.at].gate || {}).min || 3 }) : fmt(T.rule.caught, { size: curSize[o.who], min: E.catchMin(S.g, p, o.caught.at) });
    setCap(`${pname(p)}：${joinWhy(T.caught[turtle ? 'turtle' : o.caught.id], cwhy)}`);
    { const cid = turtle ? 'turtle' : o.caught.id, c = TS().caught[cid];
      if (c) setStory({ kind: 'caught', t: fmt(c.t, { name: pname(p) }), d: c.d, lines: [{ who: p.id, txt: joinWhy(T.caught[cid], cwhy) }], img: 'img/catch_' + cid + '.webp', fb: cid === 'turtle' ? 'img/ev_straw.webp' : placeFb(cid === 'plant' ? 'plant' : cid) }); }
    await wait(900);
    curPos[o.who] = o.to; curFarm[o.who] = !!o.farm;
    setTok(o.who, o.to, curSize[o.who], !!o.farm, relay);
    if (relay) nextOne(o.who);
    await wait(relay ? 800 : 650);
  }
  // v2.4 被風捲上天：馬路上一圈旋風，一道虛線風把揚塵和塑膠點一路帶上去（只是演出，規則照舊）
  function skyLift(i, from) {
    const ly = $('#lyFx'); if (!ly || S.fast) return;
    const [x1, y1] = P[from == null ? E.ROAD : from], [x2, y2] = P[E.SKY], cx = x1 - 70, cy = (y1 + y2) / 2 - 40;
    const col = COL[S.g.players[i].char];
    const swirl = [[16, 22], [24, 2], [32, -20]].map(([rx, dy], k) => `<ellipse class="swl" cx="${x1 + k * 4}" cy="${y1 + dy}" rx="${rx}" ry="${rx * 0.32}" style="animation-delay:${k * 0.08}s"/>`).join('');
    const dots = Array.from({ length: 14 }, (_, k) => `<circle class="lfd" r="${k % 4 ? 2.6 : 4}" fill="${k % 4 ? '#B8A98A' : col}" stroke="${k % 4 ? 'none' : '#3D3B38'}" stroke-width="1.2"/>`).join('');
    const g = svgG('liftfx', '', `${swirl}<path class="wind" d="M${x1},${y1} Q${cx},${cy} ${x2},${y2}"/>${dots}`);
    ly.appendChild(g);
    const ds = [...g.querySelectorAll('.lfd')], t0 = performance.now(), dur = 1250 * S.speed;
    const qb = (t, a, b, c) => (1 - t) * (1 - t) * a + 2 * (1 - t) * t * b + t * t * c;
    (function tick(now) {
      if (!g.isConnected) return;
      const T0 = (now - t0) / dur;
      ds.forEach((d, k) => {
        const t = Math.min(1, Math.max(0, T0 * 1.25 - k * 0.045)), wob = Math.sin((t * 6 + k) * 1.7) * 9 * (1 - t);
        d.setAttribute('cx', (qb(t, x1, cx, x2) + wob).toFixed(1)); d.setAttribute('cy', (qb(t, y1, cy, y2) - wob * 0.4).toFixed(1));
        d.style.opacity = t <= 0 ? 0 : t >= 1 ? 0 : 1;
      });
      if (T0 < 1.4) requestAnimationFrame(tick); else g.remove();
    })(t0);
    setTimeout(() => g.remove(), 2400);
  }
  // v2.4 第一塊塑膠進入食物鏈：號外橫幅＋整局換成「最後衝刺」的氣氛（只出現一次）
  function enteredChain(i) { return !!S.g && !S.fcShown && i >= E.PLANKTON && i <= GOAL; }
  async function foodChain(p) {
    S.fcShown = true;
    const gm = $('.game'); if (gm) gm.classList.add('endgame');
    if (S.fast || !gm) return;
    const t = T.game, el = document.createElement('div');
    el.className = 'fcban';
    el.innerHTML = `<div class="fcimg"><img src="img/ev_boats.webp" alt="" onerror="this.parentNode.remove()"></div><div class="fctx"><span class="kick">${t.fcKick}</span><b>${t.fcHead}</b><p>${fmt(t.fcSub, { name: pname(p) })}</p></div>`;
    gm.appendChild(el);
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 600); }, 5200 * S.speed);
    await wait(1200);
  }

  // ---------- 回合流程 ----------
  async function doPlay(a) {
    const g = S.g, p = E.cur(g), my = S.gen;
    snap();
    const card = p.hand[a.i], from = p.pos;
    const out = E.play(g, a);
    if (!out) return;
    showTip(null);
    setStory(playStory(p, card, a, from, out));
    S.botPlay = (p.bot || S.demo) ? { who: p.id, card, drift: !!a.drift, out } : null;
    S.sel = null; S.anim = true;
    S.cap = a.drift ? fmt(T.game.drifted, { name: pname(p) }) : fmt(T.game.played, { name: pname(p), card: T.cards[card].name }) + describe(out, p);
    if (S.coach >= 1 && S.coach <= 5) S.coach = 6;
    update();
    await playOut(out, my);
    if (my !== S.gen) return;
    for (const q of g.players) setTok(q.id, q.pos, q.size, q.farm);
    S.anim = false;
    if (g.phase === 'over') return finish();
    update();
    if (p.bot || S.demo) {
      S.anim = true; update();
      await wait(readMs(S.cap)); // v3.8：電腦出完牌，停到字看得完再換下一個（以前 0.45 秒）
      if (my !== S.gen) return;
      E.take(g, directed(p) ? SCRIPTS.chooseTake(g) : BOT.bestTake(g, p.level || 'smart'));
      await wait(250);
      return advance();
    }
  }
  function describe(out, p) {
    const bits = [];
    for (const o of out) {
      if (o.k === 'event') break;
      const q = S.g.players[o.who];
      if (o.k === 'size') bits.push(`${o.who === p.id ? '' : short(q)}${cnt(q.char, o.from)}→${cnt(q.char, o.to)}`);
      if (o.k === 'back' && o.who !== p.id) bits.push(o.why === 'recycle' ? fmt(T.intro.dRecycle, { name: short(q) }) : fmt(T.intro.dBack, { name: short(q), place: spaceName(o.to) }));
      if (o.k === 'jump' && o.who === p.id) bits.push(`到「${spaceName(o.land)}」`);
    }
    return bits.length ? '：' + bits.join('，') : '';
  }
  async function advance() {
    const g = S.g, my = S.gen;
    snap();
    const steps = E.next(g);
    for (const st of steps) {
      if (my !== S.gen) return;
      if (st.k === 'event') await showEvent(st, my);
      else if (st.k === 'spot') await showSpot(st, my);
      else if (st.k === 'skip') {
        const p = g.players[st.who];
        S.cap = st.farm ? fmt(T.game.farmBack, { name: pname(p) }) : fmt(T.game.skip, { name: pname(p) });
        if (st.farm) setStory({ kind: 'skip', t: fmt(TS().farm, { name: pname(p) }), d: TS().farmD, lines: [{ who: p.id, txt: fmt(TS().ev.jump, { place: spaceName(st.to) }) }], img: placeImg('farm'), fb: placeFb('farm') });
        update();
        if (st.farm) { curPos[st.who] = st.to; curFarm[st.who] = false; setTok(st.who, st.to, curSize[st.who], false); }
        await wait(1100);
      }
      if (g.phase === 'over') return finish();
    }
    if (my !== S.gen) return;
    for (const q of g.players) setTok(q.id, q.pos, q.size, q.farm);
    S.cap = g.R.rotate && steps.some(x => x.k === 'event') ? fmt(T.full.roundFirst, { n: g.round, name: pname(E.cur(g)) }) : ''; S.anim = false;
    update();
    if (E.cur(g).bot || S.demo) botTurn();
    else { S.botPlay = null; update(); if (wantTurn()) showTurn(E.cur(g)); }
  }
  async function botTurn() {
    const g = S.g, p = E.cur(g), my = S.gen;
    S.anim = true; S.botPlay = null;
    S.cap = fmt(T.game.thinking, { name: pname(p) }); update();
    await wait(700);
    if (my !== S.gen) return;
    const a = directed(p) ? SCRIPTS.choosePlay(g, S.script) : BOT.bestPlay(g, p.level || 'smart');
    S.anim = false;
    await doPlay(a);
  }
  async function showEvent(st, my) {
    const g = S.g;
    S.modal = st; S.anim = true;
    const affected = st.out.map(o => g.players[o.who]).filter((v, i, a) => a.indexOf(v) === i);
    const auto = S.mode === 'judge' || S.demo || humans().length === 0;
    const evTip = S.evTip && !S.demo; S.evTip = false;
    const sec = S.demo ? 4 : Math.round((evTip ? 14 : 10) * (S.pref.speed || 1)); // v3.8：6 → 10 秒；滑鼠停在報紙上會暫停；v3.10 跟著動畫速度
    setHTML('#modal', `<div class="modal-bg"><div class="news ${st.early ? 'early' : ''}"><div class="evflip" aria-hidden="true"></div>
      ${st.early ? `<div class="earlytag">${iconHTML('lens', 22)}${T.game.evEarly}</div>` : ''}
      ${evCardHTML(st.ev, true)}
      ${(() => { const f = fxLines(st.out), hit = new Set(f.lines.map(l => l.who)), R = T.rule;
        const where = i => curFarm[i] ? T.space.farm.name : spaceName(curPos[i] != null ? curPos[i] : g.players[i].pos);
        const rest = g.players.filter(q => !hit.has(q.id) && q.pos !== GOAL).map(q => fmt(R.noneItem, { name: short(q), place: where(q.id) }));
        return (f.lines.length ? `<ul class="who wl">${f.lines.map(l => `<li>${chipSVG(g.players[l.who].char, 24, g.players[l.who].size)}<b>${short(g.players[l.who])}</b><span class="wat">${fmt(R.at, { place: where(l.who) })}</span>${l.txt}</li>`).join('')}</ul>` : `<p class="who">${T.game.nobody}</p>`)
          + (f.lines.length && rest.length ? `<p class="wnone">${fmt(R.none, { list: rest.join('、') })}</p>` : ''); })()}
      <p class="sci">${iconHTML('lens', 22)}${T.events[st.ev].sci}</p>
      ${evTip ? `<p class="evtip">${iconHTML('lens', 20)}${T.intro.evTip}</p>` : ''}
      <div class="nb"><button class="btn ink" data-a="evOk">${T.game.evOk}</button>${auto ? `<span class="auto" id="evAuto">${fmt(T.game.evAuto, { n: sec })}</span>` : ''}</div></div></div>`);
    if (st.early) {
      const p = g.players[g.turn];
      setCap(fmt(T.game.early, { name: pname(p), space: spaceName(p.pos) }));
    }
    await new Promise(res => {
      S.evDone = res;
      if (auto) {
        let n = sec, hold = false;
        const nw = $('#modal .news');
        if (nw) {
          const show = () => { const el = $('#evAuto'); if (el) el.textContent = hold ? T.game.evPaused : fmt(T.game.evAuto, { n }); };
          nw.addEventListener('pointerenter', () => { hold = true; show(); });
          nw.addEventListener('pointerleave', () => { hold = false; show(); });
        }
        const tick = () => {
          if (S.evDone !== res) return;
          if (hold) { S.last = Date.now(); setTimeout(tick, 400); return; } // 停著看號外，不算閒置（不會被送回首頁）
          n -= 1; const el = $('#evAuto'); if (el) el.textContent = fmt(T.game.evAuto, { n });
          if (n <= 0) { S.evDone = null; res(); } else setTimeout(tick, S.fast ? 10 : 1000);
        };
        setTimeout(tick, S.fast ? 10 : 1000);
      }
    });
    if (my !== S.gen) return;
    setHTML('#modal', '');
    S.cap = `${T.events[st.ev].name}：${T.events[st.ev].eff}`;
    { const f = fxLines(st.out), e = T.events[st.ev];
      setStory({ kind: 'event', round: st.round, t: `${T.game.news || '號外'}・${e.name}：${e.head}`, d: e.sci, lines: f.lines, none: TS().nobody, img: `img/ev_${st.ev}.webp` }); }
    update();
    await playOut(st.out, my);
    S.modal = null;
    if (st.early) update();
  }
  function finish() {
    S.anim = false;
    const my = S.gen, g = S.g;
    if (window.MUS && !S.demo) MUS.record(humans());
    // v2.4：正常結束才播兩段式結局；測試快轉、系統設定「減少動態效果」就直接攤開
    S.endShow = !S.fast && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    const go = () => {
      if (my !== S.gen) return;
      S.screen = 'end'; render(); scrollTo(0, 0);
      if (S.endShow) runEndShow(my);
      if (S.demo) setTimeout(() => { if (my === S.gen && S.demo) startDemo(); }, S.endShow ? 13000 : 9000);
    };
    const tb = $('#sp-table');
    if (S.fast || !tb || !g.arrived || !g.arrived.length) { setTimeout(go, S.fast ? 30 : 900); return; }
    // 有人上桌：從餐桌那一格放大鏡般地打開，接到結局
    const r = tb.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    setTimeout(() => {
      if (my !== S.gen) return;
      const iris = document.createElement('div');
      iris.className = 'iris'; iris.style.setProperty('--x', x + 'px'); iris.style.setProperty('--y', y + 'px');
      iris.innerHTML = `<i style="left:${x}px;top:${y}px"></i>`;
      document.body.appendChild(iris);
      setTimeout(() => { go(); iris.classList.add('out'); setTimeout(() => iris.remove(), 600); }, 950);
    }, 500);
  }

  // ---------- 第 1 回合的提示泡泡（評審版） ----------
  const COACH = [null,
    { key: 'size', el: () => $('#tok-0'), btn: 'next' },
    { key: 'net', el: () => $('#sp-net'), btn: 'next' },
    { key: 'hand', el: () => $('.hand'), btn: 'next' },
    { key: 'sun', el: () => $('.hand .card[data-k="sun"]') || $('.hand .card'), btn: null },
    { key: 'play', el: () => $('#btnPlay'), btn: null },
    { key: 'take', el: () => $('.mkt'), btn: null },
    { key: 'event', el: () => $('.nextev'), btn: 'ok' }];
  // 公開的牌在手牌右邊（寬螢幕）還是下面（手機直放）
  const mktSide = () => { const h = $('.hand'), m = $('.mkt'); if (!h || !m) return T.coach.side.right; const a = h.getBoundingClientRect(), b = m.getBoundingClientRect(); return b.left >= a.right - 4 ? T.coach.side.right : T.coach.side.below; };
  function placeCoach() {
    const box = $('#coach'); if (!box) return;
    const c = COACH[S.coach];
    if (!c || S.screen !== 'game' || S.modal || S.anim || S.zoom) { box.innerHTML = ''; box.dataset.step = ''; return; }
    const el = c.el(); if (!el) { box.innerHTML = ''; box.dataset.step = ''; return; }
    if (S.coachSeen !== S.coach) { // 換到新的一步：手機上先把目標捲進畫面
      S.coachSeen = S.coach;
      if (c.key === 'size' || c.key === 'net') follow(c.key === 'size' ? E.RIVER : 6, false, true);
      const r0 = stageRect(el);
      if (r0.bottom > STG.h - 8 || r0.top < 0) el.scrollIntoView({ block: 'center' });
    }
    const r = stageRect(el);
    const below = r.top < 210; // 預設放在上面，上面放不下才放下面
    const w = Math.min(320, STG.w - 24);
    const x = Math.max(12, Math.min(STG.w - w - 12, r.left + r.width / 2 - w / 2));
    const y = below ? r.bottom + 14 : r.top - 14;
    const ax = Math.max(18, Math.min(w - 18, r.left + r.width / 2 - x));
    const bStyle = `left:${x}px;${below ? 'top' : 'bottom'}:${below ? y : STG.h - y}px;width:${w}px;--ax:${ax}px`;
    const rStyle = `left:${r.left - 6}px;top:${r.top - 6}px;width:${r.width + 12}px;height:${r.height + 12}px`;
    // v3.0：上下都放不下（橫向手機）就放到目標旁邊
    const fit = () => {
      const bb = box.querySelector('.cbub'); if (!bb) return;
      const q = stageRect(bb);
      if (q.bottom <= STG.h - 6 && q.top >= 6) return;
      const side = r.right + 14 + w <= STG.w - 8 ? r.right + 14 : r.left - 14 - w >= 8 ? r.left - 14 - w : null;
      bb.style.top = Math.max(8, Math.min(STG.h - q.height - 8, r.top + r.height / 2 - q.height / 2)) + 'px'; bb.style.bottom = 'auto';
      if (side != null) bb.style.left = side + 'px';
      bb.classList.add('side');
    };
    const bub = box.querySelector('.cbub'), ring = box.querySelector('.cring');
    if (bub && ring && box.dataset.step === String(S.coach)) { // 同一步只是移位置（捲動時），不重畫，免得閃
      bub.className = 'cbub ' + (below ? 'below' : 'above') + ' still'; bub.style.cssText = bStyle; ring.style.cssText = rStyle; fit(); return;
    }
    box.dataset.step = S.coach;
    box.innerHTML = `<div class="cbub ${below ? 'below' : 'above'}" style="${bStyle}">
      <span class="cn">${S.coach - (S.coachFrom || 1) + 1}/${7 - (S.coachFrom || 1)}</span><p>${c.key === 'hand' ? fmt(T.coach.hand, { side: mktSide() }) : T.coach[c.key]}</p>
      <div class="cb">${c.btn ? `<button class="btn ink" data-a="coachNext">${c.btn === 'ok' ? T.coach.ok : T.coach.next}</button>` : ''}<button class="lnk" data-a="coachSkip">${T.coach.skip}</button></div></div>
      <div class="cring" style="${rStyle}"></div>`;
    fit();
  }
  function coachNext() {
    if (S.coach === 7) { S.coach = 0; placeCoach(); return advanceAfterTake(); }
    S.coach += 1; placeCoach();
  }
  function advanceAfterTake() { S.anim = true; update(); setTimeout(advance, S.fast ? 10 : 250); }

  // ---------- 結局 ----------
  function endHTML() {
    const g = S.g, E2 = T.end, ws = g.winners.map(i => g.players[i]), w = ws[0];
    const shared = ws.length > 1;
    const harms = ['turtle', 'plankton', 'fish', 'bigfish'].filter(h => w.harms.includes(h));
    const youWin = !w.bot && humans().length === 1;
    const head = g.capped ? fmt(E2.winCap, { name: pname(w) }) : shared ? fmt(E2.winShared, { names: ws.map(pname).join('、') }) : fmt(E2.win, { name: pname(w) });
    const dark = g.capped ? E2.darkCap : youWin ? E2.darkYou : E2.darkIt;
    const others = g.rank.map(i => g.players[i]).filter(p => !ws.includes(p)).map(p => `<li>${chipSVG(p.char, 26, p.size)}${fmt(E2.otherLine, { name: pname(p), place: p.farm ? T.space.farm.name : spaceName(p.pos), cnt: cnt(p.char, p.size) })}</li>`).join('');
    // v2.4 兩段式結局：有真人贏（或展場示範）才慶祝；電腦搶先、時間到就不撒紙花
    const show = !!S.endShow, cel = !g.capped && (ws.some(p => !p.bot) || humans().length === 0);
    const kick = g.capped ? E2.kickCap : !cel ? E2.kickLose : shared ? E2.kickShared : E2.kickWin;
    const musGuide = !!window.MUS && S.mode === 'judge' && !S.demo; // 快速一局：結局把人帶去標本館
    const kickHTML = cel ? [...kick].map((c, i) => `<span style="color:${COL[CHARS[i % 4]]}">${c}</span>`).join('') : kick;
    return `<div class="end-scr paper ${show ? 'show' : ''} ${S.endCool ? 'cooled' : ''}" id="endScr" data-cel="${cel ? 1 : 0}">
      <div class="end-art" id="endArt"><img id="endImg" src="img/${g.capped ? 'end_ocean' : 'end_table'}.webp" alt="" onerror="this.src='img/end_table.webp'"><div class="mag" id="endMag"><div class="glass">${ws.map(p => chipSVG(p.char, ws.length > 1 ? 44 : 70, p.size)).join('')}</div><i></i></div>${show ? '<i class="plop" id="endPlop"></i><p class="endhint" id="endHint"></p>' : ''}</div>
      <div class="end-txt">
        ${show ? `<p class="ekick ${cel ? 'cel' : ''}" id="endKick">${kickHTML}</p>` : ''}
        <h1>${head}</h1>
        <p class="dark">${dark}</p>
        ${trailHTML(youWin || humans().length === 0 ? w : (humans().length === 1 ? humans()[0] : w))}
        <h3>${E2.harmHead}</h3>
        <ol class="harms">${harms.map(h => `<li>${iconHTML(h, 30)}${E2.harm[h]}</li>`).join('')}<li>${iconHTML('table', 30)}${g.capped ? E2.lastCap : E2.last}</li></ol>
        <p class="moral">${E2.moral}</p>
        <p class="clrend a4">${iconHTML('net', 22)}<span>${S.cleared ? fmt(T.intro.clrEnd, { n: S.cleared }) : T.intro.clrEndNone}</span></p>
        <p class="clrend act a4">${iconHTML('home', 22)}<span>${E2.act}</span></p>
        <p class="sci a4">${iconHTML('lens', 22)}${E2.sci}</p>
        ${others ? `<h4 class="a4">${E2.others}</h4><ul class="others a4">${others}</ul>` : ''}
        <p class="note a4">${E2.note}</p>
        ${musGuide ? `<div class="musguide a4"><span class="mgk">${T.mus.guideKick}</span><b>${T.mus.guideHead}</b><p>${T.mus.guideP}</p><button class="btn ink big" data-a="musEnd">${iconHTML('lens', 20)}${T.mus.guideGo}</button></div>` : ''}
        <div class="btns a4"><button class="btn ${musGuide ? '' : 'ink big'}" data-a="again">${E2.again}</button>${window.MUS && !musGuide ? `<button class="btn mus-btn" data-a="musEnd">${iconHTML('lens', 20)}${T.mus.openEnd}</button>` : ''}<button class="btn" data-a="journey">${E2.journey}</button><button class="btn" data-a="home">${E2.home}</button></div>
      </div></div>${show ? `<p class="endskip" id="endSkip">${E2.skip}</p>` : ''}<div id="modal"></div>`;
  }
  // v2.4 兩段式結局的演出：①慶祝（塑膠色的紙花）②紙花停住、落進盤子，畫面轉冷 ③放大鏡找到它 ④定格
  // 全程自動約 8 秒；點任何地方、按任何鍵（E、R 除外）就直接攤開。
  function runEndShow(my) {
    const scr = $('#endScr'); if (!scr || !scr.classList.contains('show')) return;
    const E2 = T.end, g = S.g, cel = scr.dataset.cel === '1', k = S.demo ? 0.85 : (S.pref.speed || 1);
    const art = $('#endArt'), mag = $('#endMag'), glass = mag.querySelector('.glass'), img = $('#endImg');
    const kick = $('#endKick'), hint = $('#endHint'), plop = $('#endPlop');
    const HOT = [0.6, 0.76]; // 放大鏡落點（盤子上的魚），跟 CSS .mag 一樣
    const echo = S.introPlate && !g.capped && g.winners.length === 1 && !g.players[g.winners[0]].bot && humans().length === 1; // v3.0：開場看過那盤魚
    const alive = () => my === S.gen && S.screen === 'end' && S.endShow && scr.isConnected;
    const timers = [];
    const at = (ms, fn) => timers.push(setTimeout(() => { if (alive()) fn(); }, ms * k));
    let fx = null, found = false, dragging = false, autoT = 0, cur = [0.86, 0.94], tween = 0;
    // 放大鏡：位置用圖的比例；鏡片裡放大顯示底下的圖
    const lensAt = (fx_, fy_) => {
      cur = [fx_, fy_]; mag.style.left = (fx_ * 100).toFixed(2) + '%'; mag.style.top = (fy_ * 100).toFixed(2) + '%';
      const W = img.clientWidth, H = img.clientHeight, K = 2.4, gw = glass.clientWidth;
      glass.style.backgroundImage = `linear-gradient(rgba(255,255,255,.22),rgba(255,255,255,.22)), url("${img.getAttribute('src')}")`;
      glass.style.backgroundSize = `100% 100%, ${(W * K).toFixed(0)}px ${(H * K).toFixed(0)}px`;
      glass.style.backgroundPosition = `0 0, ${(-(fx_ * W * K - gw / 2)).toFixed(0)}px ${(-(fy_ * H * K - gw / 2)).toFixed(0)}px`;
    };
    const glideTo = (tx, ty, ms, done) => {
      cancelAnimationFrame(tween);
      const [sx, sy] = cur, t0 = performance.now(), dur = ms * k;
      const step = now => {
        if (!scr.isConnected) return;
        const t = Math.min(1, (now - t0) / dur), e = t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
        lensAt(sx + (tx - sx) * e, sy + (ty - sy) * e);
        if (t < 1) tween = requestAnimationFrame(step); else if (done) done();
      };
      tween = requestAnimationFrame(step);
    };
    const foundIt = () => {
      if (found) return; found = true; dragging = false; clearTimeout(autoT);
      glideTo(HOT[0], HOT[1], 260, () => {
        if (!alive()) return;
        mag.classList.add('found'); scr.classList.add('act3');
        if (hint) hint.textContent = echo ? T.intro.found : E2.found;
        at(3600, () => finalize(false));
      });
    };
    const autoGlide = ms => { clearTimeout(autoT); autoT = setTimeout(() => { if (alive() && !found && !dragging) glideTo(HOT[0], HOT[1], 850, foundIt); }, ms * k); };
    // 收尾：直接攤開全部（點一下跳過，或演完）
    function finalize(skipped) {
      timers.forEach(clearTimeout); clearTimeout(autoT); cancelAnimationFrame(tween);
      if (fx) fx.stop();
      found = true; S.endShow = false; S.endCool = true;
      if (skipped) S.swallow = Date.now(); // 點一下跳過時，這一下不要剛好按到剛出現的按鈕
      scr.classList.add('act1', 'act2', 'act3a', 'act3', 'act4'); if (skipped) scr.classList.add('skip');
      mag.classList.add('found'); lensAt(HOT[0], HOT[1]);
      if (hint) hint.classList.remove('on');
      document.removeEventListener('keydown', onKey, true);
    }
    const onKey = e => {
      if (!alive()) { document.removeEventListener('keydown', onKey, true); return; }
      const key = (e.key || '').toLowerCase(); if (key === 'e' || key === 'r') return;
      finalize(true);
    };
    document.addEventListener('keydown', onKey, true);
    scr.addEventListener('pointerdown', e => {
      if (!alive()) return;
      if (e.target.closest('#endMag') && scr.classList.contains('act3a') && !found) return; // 正在拖放大鏡
      finalize(true);
    });
    // 拖放大鏡：靠近盤子上的魚就「找到」
    mag.addEventListener('pointerdown', e => {
      if (!alive() || found || !scr.classList.contains('act3a')) return;
      dragging = true; clearTimeout(autoT); cancelAnimationFrame(tween); mag.setPointerCapture(e.pointerId); e.preventDefault();
    });
    mag.addEventListener('pointermove', e => {
      if (!dragging || found) return;
      const r = img.getBoundingClientRect();
      const fx_ = Math.min(.95, Math.max(.05, (e.clientX - r.left) / r.width)), fy_ = Math.min(.96, Math.max(.06, (e.clientY - r.top) / r.height));
      lensAt(fx_, fy_);
      if (Math.hypot((fx_ - HOT[0]) * r.width, (fy_ - HOT[1]) * r.height) < r.width * 0.11) foundIt();
    });
    const up = () => { if (dragging && !found) { dragging = false; autoGlide(2200); } };
    mag.addEventListener('pointerup', up); mag.addEventListener('pointercancel', up);
    // ① 慶祝
    scr.classList.add('act1');
    if (cel) fx = confetti([COL.bottle, COL.straw, COL.tire, COL.fleece], () => my === S.gen && S.screen === 'end');
    // ② 冷卻：紙花停住，再一顆一顆落進盤子
    const t2 = cel ? 1600 : 800;
    at(t2, () => {
      scr.classList.add('act2');
      if (kick) { kick.textContent = g.capped ? E2.turnCap : E2.turn; kick.classList.remove('cel'); kick.classList.add('turn'); }
      if (fx) {
        const r = img.getBoundingClientRect();
        fx.sink(r.left + r.width * HOT[0], r.top + r.height * HOT[1], () => { if (alive() && plop) retrigger(plop, 'on'); });
      }
    });
    // ③ 放大鏡從右下角進來；1.3 秒沒人拖就自己滑過去
    at(t2 + (cel ? 1300 : 800), () => {
      lensAt(cur[0], cur[1]); scr.classList.add('act3a');
      if (hint) { hint.textContent = E2.drag; hint.classList.add('on'); }
      autoGlide(1300);
    });
  }
  // 塑膠色的紙花：先噴上去、飄下來；sink() 讓它們停住，再縮小落到某一點
  function confetti(cols, keep) {
    const cv = document.createElement('canvas'); cv.className = 'confetti'; document.body.appendChild(cv);
    const dpr = Math.min(2, devicePixelRatio || 1), W = innerWidth, H = innerHeight, ctx = cv.getContext('2d');
    cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + 'px'; cv.style.height = H + 'px';
    const N = W < 700 ? 70 : 130, ps = [];
    for (let i = 0; i < N; i++) {
      const L = i % 2 === 0, a = -Math.PI / 2 + (L ? 0.5 : -0.5) + (Math.random() - 0.5) * 0.9, sp = (W < 700 ? 9 : 12) + Math.random() * 8;
      ps.push({ x: L ? W * 0.12 : W * 0.88, y: H * 0.75, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: Math.random() * 6.3, vr: (Math.random() - 0.5) * 0.35,
        c: cols[i % cols.length], kind: i % 3, s: 6 + Math.random() * 6, d: Math.random() * 0.25, k: 1, al: 1 });
    }
    let mode = 'fly', sk = null, raf = 0, dead = false;
    const stop = () => { if (dead) return; dead = true; cancelAnimationFrame(raf); cv.remove(); };
    const draw = p => {
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.globalAlpha = p.al; ctx.fillStyle = p.c; ctx.strokeStyle = '#3D3B38'; ctx.lineWidth = 1.2;
      const s = p.s * p.k;
      if (p.kind === 0) { ctx.fillRect(-s / 2, -s / 4, s, s / 2); ctx.strokeRect(-s / 2, -s / 4, s, s / 2); }
      else if (p.kind === 1) { ctx.beginPath(); ctx.arc(0, 0, s / 2.4, 0, 6.3); ctx.fill(); ctx.stroke(); }
      else { ctx.lineCap = 'round'; ctx.lineWidth = Math.max(1.5, s / 3.2); ctx.strokeStyle = p.c; ctx.beginPath(); ctx.moveTo(-s / 1.6, 0); ctx.quadraticCurveTo(0, -s / 3, s / 1.6, 0); ctx.stroke(); }
      ctx.restore();
    };
    const frame = now => {
      if (dead) return;
      if (!keep()) return stop();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
      let n = 0;
      for (const p of ps) {
        if (mode === 'fly') { p.vy += 0.3; p.vx *= 0.986; p.vy *= 0.986; p.x += p.vx + Math.sin(now / 260 + p.r) * 0.6; p.y += p.vy; p.r += p.vr; }
        else if (mode === 'sink') {
          const t = Math.min(1, Math.max(0, (now - sk.t0 - p.d * 1000) / sk.dur));
          if (p.sx == null) { p.sx = p.x; p.sy = p.y; }
          const e = t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
          p.x = p.sx + (sk.x - p.sx) * e; p.y = p.sy + (sk.y - p.sy) * e - Math.sin(t * Math.PI) * 30;
          p.k = 1 - 0.78 * e; p.al = t < 0.82 ? 1 : Math.max(0, (1 - t) / 0.18); p.r += p.vr * 0.4;
          if (t >= 1) continue;
        }
        draw(p); n++;
      }
      if (mode === 'sink' && n === 0) { if (sk.done) sk.done(); return stop(); }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return {
      sink(x, y, done) { mode = 'freeze'; setTimeout(() => { if (!dead) { mode = 'sink'; sk = { x, y, t0: performance.now(), dur: 950, done }; } }, 300); },
      stop
    };
  }
  // 結局的旅程：走過的每一格，畫出當時的大小
  function trailHTML(p) {
    let tr = (S.trail[p.id] || []).slice();
    const stops = [];
    for (const t of tr) {
      const key = t.farm ? 'farm' : t.pos, last = stops[stops.length - 1];
      if (last && last.key === key) last.size = t.size; else stops.push({ key, size: t.size, pos: t.pos, farm: t.farm });
    }
    if (stops.length < 2) return '';
    const show = stops.length > 14 ? stops.slice(0, 2).concat([{ gap: true }], stops.slice(-11)) : stops;
    const mine = !p.bot && humans().length === 1;
    let grew = false;
    show.forEach((st, i) => { const pv = show[i - 1]; st.grew = !st.gap && pv && !pv.gap && st.size > pv.size; if (st.grew) grew = true; });
    const items = show.map((st, i) => st.gap ? '<li class="gap">…</li>' : `<li class="${st.grew ? 'grew' : ''}" style="--d:${(0.6 + i * 0.12).toFixed(2)}s">${st.grew ? `<b class="tgrow">${T.trail.grewTag}</b>` : ''}<span class="tsp"><img src="img/sp_${st.farm ? 'farm' : N[st.pos].id}.webp" alt="" onerror="this.remove()"></span>${chipSVG(p.char, 18 + st.size * 6, st.size)}<em>${st.farm ? T.space.farm.name : spaceName(st.pos)}</em><small class="tcnt">${cnt(p.char, st.size)}</small></li>`).join('');
    return `<div class="trailbox"><h3>${T.trail.head}<small>${mine ? T.trail.sub : T.trail.subIt}</small></h3><ol class="trail">${items}</ol>${grew ? `<p class="tgnote">${iconHTML('lens', 16)}<span>${T.trail.grewNote}</span></p>` : ''}</div>`;
  }
  function openJourney() {
    const g = S.g, me = humans().length === 1 ? humans()[0] : g.players[g.winner];
    const items = me.seen.map(i => `<li>${iconHTML(N[i].id, 30)}<div><b>${spaceName(i)}</b><span>${T.space[N[i].id].sci}</span></div></li>`).join('');
    const sh = Object.entries(me.shrunk).sort((a, b) => b[1] - a[1]).map(([k]) => `<span class="tagc">${T.why[k] || k}</span>`).join('');
    setHTML('#modal', `<div class="modal-bg" data-a="lensClose"><div class="journey" data-stop="1">
      <h3>${chipSVG(me.char, 34, me.size)}${fmt(T.end.journeyHead, { name: pname(me) })}</h3>
      ${sh ? `<p class="shr"><b>${T.end.shrunkHead}</b>${sh}</p>` : ''}
      <ol>${items}</ol>
      <button class="btn" data-a="lensClose">${T.end.close}</button></div></div>`);
  }

  // ---------- 放大鏡 ----------
  function openLog() {
    const L = (S.log || []).slice().reverse(); let html = '', r = null;
    for (const o of L) { if (o.round !== r) { r = o.round; html += `<h4>${fmt(TS().logRound, { n: r })}</h4>`; } html += storyHTML(o, true); }
    setHTML('#logm', `<div class="modal-bg" data-a="logClose"><div class="logbox" data-stop="1"><h3>${iconHTML('lens', 22)}${TS().log}</h3><div class="logl">${html || `<p>${TS().logEmpty}</p>`}</div><div class="btns"><button class="btn" data-a="logClose">${TS().close}</button></div></div></div>`);
  }
  function openLens(id) {
    const t = T.space[id];
    const pic = window.MUS ? `<div class="lpic"><img src="${MUS.stationImg(id)}" alt=""><span class="lglass sm">${iconHTML(id, 34)}</span></div>` : `<div class="lglass">${iconHTML(id, 64)}</div>`;
    setHTML('#modal', `<div class="modal-bg" data-a="lensClose"><div class="lensbox ${window.MUS ? 'wide' : ''}" data-stop="1">${pic}<h3>${t.name}</h3><p class="sci">${iconHTML('lens', 20)}<span>${t.sci}</span></p><div class="btns">${window.MUS ? `<button class="btn ink" data-a="musLens" data-id="${id}">${iconHTML('lens', 18)}${T.mus.more}</button>` : ''}<button class="btn" data-a="lensClose">${T.end.close}</button></div></div></div>`);
  }

  // ---------- v3.0 開場 ----------
  // 新圖 op_plate（一盤魚）、op_toss（路邊的瓶子）、op_house（同一個早上的家）放進 img/ 就會換上；沒有就用現有的圖。
  const OPI = {};
  for (const k of ['op_plate', 'op_toss', 'op_house']) { // 先找 .webp，沒有再找 .png
    const im = new Image();
    im.onload = () => { OPI[k] = im.src.replace(/^.*\/img\//, 'img/'); };
    im.onerror = () => { if (/\.webp$/.test(im.src)) im.src = 'img/' + k + '.png'; };
    im.src = 'img/' + k + '.webp';
  }
  // 每個角色的出生地：[圖, 橫向位置, 直向位置]（圖的比例）。op_house 的位置照提示詞；沒有新圖就用現有的圖
  const ORIGIN_HOUSE = { bottle: [.165, .72], straw: [.285, .6], fleece: [.585, .7], tire: [.85, .8] };
  const ORIGIN_FB = { bottle: ['img/ev_recycle.webp', .36, .6], straw: ['img/st_home.webp', .8, .86], tire: ['img/st_home.webp', .84, .56], fleece: ['img/st_home.webp', .18, .45] };
  const originOf = c => OPI.op_house ? [OPI.op_house].concat(ORIGIN_HOUSE[c]) : ORIGIN_FB[c];
  const pc = v => (v * 100).toFixed(1) + '%';
  const seatWho = (s, k, hs) => { const f = T.intro.full; return s.bot ? f.bot : hs > 1 ? fmt(f.player, { k }) : f.you; };

  function opFrames(kind) {
    const I = T.intro, Q = I.quick, F = I.full, fr = [];
    if (kind !== 'full') {
      fr.push({ id: 'plate', img: OPI.op_plate || 'img/end_table.webp', pos: OPI.op_plate ? '50% 50%' : '50% 93%', focal: OPI.op_plate ? [.67, .653] : [.6, .76],
        caps: Q.plate, beats: [2900, 2600], html: '<div class="op-mag"><div class="op-glass"><i class="op-dot"></i></div><i class="op-hdl"></i></div>' });
      if (OPI.op_toss) fr.push({ id: 'toss', img: OPI.op_toss, cls: 'kb kbtoss', caps: Q.toss, beats: [2600, 2700],
        on: '<span class="op-ring r1 tossr" style="left:33%;top:77%"></span>' });
      fr.push({ id: 'rain', img: 'img/card_storm.webp', cls: 'kb', caps: OPI.op_toss ? Q.rain : Q.rainNoToss, beats: OPI.op_toss ? [3200] : [2900, 3000],
        on: '<i class="op-flow f1"></i><i class="op-flow f2"></i><i class="op-flow f3"></i>' });
      fr.push({ id: 'net', img: 'img/catch_net.webp', caps: Q.net, red: 1, beats: [2700, 3000],
        on: `<span class="op-ring r1" style="left:31%;top:55%"><em>${Q.netBig}</em></span><span class="op-ring r2" style="left:74%;top:75%"><em>${Q.netSmall}</em></span>` +
          ['bottle', 'straw', 'fleece', 'tire'].map((c, k) => `<i class="op-pass" style="--c:${COL[c]};--d:${(k * 0.7).toFixed(1)}s;--y:${70 + (k % 2) * 6}%"></i>`).join('') });
      if (kind === 'judge') fr.push({ id: 'you', img: 'img/st_river.webp', cls: 'dim', caps: Q.you, beats: [3200, 3200], last: true,
        html: `<div class="op-you"><div class="opc me">${charImg('bottle', 'opcimg')}<b>${Q.youTag}・${T.chars.bottle.name}</b></div>
          <div class="op-size"><span>${chipSVG('bottle', 74, 5)}<small>${Q.big}</small></span><i class="opar"></i><span>${chipSVG('bottle', 56, 3)}<small>${Q.mid}</small></span><i class="opar"></i><span>${chipSVG('bottle', 44, 1)}<small>${Q.small}</small></span></div>
          <div class="opc riv r1">${charImg('straw', 'opcimg')}<b>${Q.botTag}・${T.chars.straw.name}</b></div><div class="opc riv r2">${charImg('tire', 'opcimg')}<b>${Q.botTag}・${T.chars.tire.name}</b></div></div>` });
      return fr;
    }
    const st = S.setup, seats = st.seats.slice(0, st.n), hs = seats.filter(s => !s.bot).length;
    fr.push({ id: 'house', img: OPI.op_house || 'img/st_home.webp', cls: 'kb slow', caps: F.house.map(c => fmt(c, { n: I.nums[st.n] })), beats: [2500, 2600] });
    seats.forEach((s, i) => {
      const [img, fx, fy] = originOf(s.char), left = fx > .55;
      const cx = Math.min(.86, Math.max(.14, fx + (left ? -.2 : .2))), cy = Math.min(.62, Math.max(.36, fy - .12));
      fr.push({ id: 'spot', img, caps: [`${T.chars[s.char].name}：${I.origin[s.char]}`], beats: [2900],
        on: `<div class="op-spot" style="--x:${pc(fx)};--y:${pc(fy)}"></div>`,
        html: `<div class="opc pop" style="left:${pc(cx)};top:${pc(cy)};--c:${COL[s.char]}">${charImg(s.char, 'opcimg')}<b>${fmt(F.tag, { k: i + 1, who: seatWho(s, i + 1, hs) })}</b></div>` });
    });
    const kc = (c, sz) => `<span class="opk" style="--c:${COL[c]};--s:${sz}">${chipSVG(c, 30 + sz * 10, sz)}<b>${T.chars[c].name}</b></span>`;
    fr.push({ id: 'kinds', cls: 'paperbg', caps: F.kinds, beats: [3000, 3200],
      html: `<div class="op-kinds"><div class="opkb a"><h4>${F.kindA}<small>${F.kindASub}</small></h4><div class="opkr">${kc('bottle', 5)}${kc('straw', 4)}<i class="opar"></i><span class="opk dots" style="--s:1.6">${chipSVG('bottle', 40, 2)}${chipSVG('straw', 34, 1)}</span></div></div>
        <div class="opkb b"><h4>${F.kindB}<small>${F.kindBSub}</small></h4><div class="opkr">${kc('tire', 3)}${kc('fleece', 3)}</div></div></div>` });
    fr.push({ id: 'roads', cls: 'paperbg', caps: F.roads, beats: [3000, 3200], last: true, html: roadsHTML(), capx: `<ol class="oprl oprl2">${F.road.map((t, k) => `<li class="l${k + 1}"><i></i>${t}</li>`).join('')}</ol>` });
    return fr;
  }
  // 完整一局開場最後一格：只看生活區那一角，三條路一條一條畫出來
  function roadsHTML() {
    const m = S.mode; S.mode = 'full';
    let svg = boardSVG(); S.mode = m;
    const at = i => P[i].join(','), F = T.intro.full;
    const routes = `<g class="oproutes">
      <polyline class="opr r1" points="${[0, 1, 2, 3, 4].map(at).join(' ')}"/>
      <path class="opr r2" d="M${at(0)} Q300,430 ${at(4)}"/><path class="opr r2" d="M${at(0)} Q190,540 ${at(5)}"/>
      <path class="opr r3" d="M${at(2)} Q250,200 ${at(16)}"/></g>`;
    svg = svg.replace(`viewBox="0 0 ${VW} ${VH}"`, 'viewBox="0 60 860 484"').replace('id="board"', 'id="board" class="opboard"').replace('<g id="lyGhost"></g><g id="lyPrev"></g><g id="lyTok"></g><g id="lyFx"></g>', routes);
    return `<div class="op-roads">${svg}<ol class="oprl">${F.road.map((t, k) => `<li class="l${k + 1}"><i></i>${t}</li>`).join('')}</ol></div>`;
  }
  function introHTML() {
    const it = S.intro, I = T.intro;
    const layers = it.frames.map((f, i) => `<div class="op-layer op-${f.id} ${f.cls || ''}" data-i="${i}"><div class="op-kb">${f.img ? `<img class="op-bg" src="${f.img}" alt="" style="object-position:${f.pos || '50% 50%'}">` : ''}${f.on || ''}</div>${f.html || ''}</div>`).join('');
    return `<div class="op ${it.kind}" data-a="opNext">
      <div class="op-dots">${it.frames.map((f, i) => `<i data-i="${i}"></i>`).join('')}</div>
      <div class="op-box"><div class="op-stage" id="opStage">${layers}</div><div class="op-cap" id="opCap"></div>
        ${it.kind === 'demo' ? '' : `<button class="btn ink big op-go" id="opGo" data-a="opGo">${I.go}</button>`}</div>
      ${it.kind === 'demo' ? `<div class="demo-bar">${T.title.demo}</div>` : `<button class="btn ghost op-skip" data-a="opSkip">${I.skip}</button><p class="op-hint" id="opHint">${I.hint}</p>`}
    </div>`;
  }
  function startIntro(kind) {
    S.gen += 1;
    S.demo = kind === 'demo'; S.coach = 0; S.g = null; S.speed = (S.demo ? 0.75 : (S.pref.speed || 1)) * SLOW;
    S.intro = { kind, i: -1, b: -1, frames: opFrames(kind), sawNet: false, sawPlate: false, my: S.gen, t: 0, relayout: null };
    S.screen = 'intro'; render(); scrollTo(0, 0);
    opShow(0);
  }
  const opAlive = it => it && S.intro === it && it.my === S.gen && S.screen === 'intro';
  function opShow(i) {
    const it = S.intro; if (!opAlive(it)) return;
    it.i = i; it.b = -1; it.relayout = null;
    document.querySelectorAll('.op-layer').forEach(l => { const on = +l.dataset.i === i; l.classList.toggle('on', on); if (on) l.dataset.b = '-1'; });
    document.querySelectorAll('.op-dots i').forEach(d => { d.className = +d.dataset.i < i ? 'done' : +d.dataset.i === i ? 'on' : ''; });
    const f = it.frames[i];
    setHTML('#opCap', f.caps.map((c, k) => `<p class="${f.red === k ? 'red' : ''}">${c}</p>`).join('') + (f.capx || ''));
    retrigger($('#opCap'), 'in');
    if (f.id === 'plate') opPlate(it, f);
    opBeat();
  }
  function opBeat() {
    const it = S.intro; if (!opAlive(it)) return;
    const f = it.frames[it.i];
    it.b += 1;
    const lay = $(`.op-layer[data-i="${it.i}"]`); if (lay) lay.dataset.b = it.b;
    document.querySelectorAll('#opCap p').forEach((p, k) => p.classList.toggle('on', k <= it.b));
    if (f.id === 'plate') it.sawPlate = true;
    if (f.id === 'net') it.sawNet = true;
    clearTimeout(it.t);
    const lastBeat = it.b >= f.caps.length - 1;
    if (lastBeat && f.last) { const g = $('#opGo'); if (g) g.classList.add('on'); const h = $('#opHint'); if (h) h.classList.add('off'); return; }
    const ms = (f.beats[it.b] || 2800) * S.speed;
    it.t = setTimeout(() => { if (opAlive(it)) opNext(); }, ms);
  }
  function opNext() {
    const it = S.intro; if (!opAlive(it)) return;
    const f = it.frames[it.i];
    if (it.b < f.caps.length - 1) opBeat();
    else if (it.i < it.frames.length - 1) opShow(it.i + 1);
    else opDone();
  }
  function opDone() {
    const it = S.intro; if (!it) return;
    clearTimeout(it.t);
    S.intro = null;
    if (it.sawNet) S.sawNet = true;
    if (it.kind === 'judge') startJudge({ zoom: true, plate: it.sawPlate });
    else if (it.kind === 'full') startFull({ zoom: true });
    else newGame('judge', DEMO_PLAYERS(), { demo: true, zoom: true });
  }
  // 第 1 格：放大鏡從右下角滑到盤子上，鏡片裡亮起一顆藍點
  function opPlate(it, f) {
    const lay = $(`.op-layer[data-i="${it.i}"]`), img = lay && lay.querySelector('.op-bg'), mag = lay && lay.querySelector('.op-mag');
    if (!img || !mag) return;
    const glass = mag.querySelector('.op-glass');
    let cur = null, geo = null;
    const measure = () => {
      const st = $('#opStage'); if (!st || !img.naturalWidth) return false;
      const SW = st.clientWidth, SH = st.clientHeight, iw = img.naturalWidth, ih = img.naturalHeight;
      const s = Math.max(SW / iw, SH / ih), dw = iw * s, dh = ih * s;
      const [px, py] = (f.pos || '50% 50%').split(' ').map(v => parseFloat(v) / 100);
      geo = { SW, SH, dw, dh, ox: (SW - dw) * px, oy: (SH - dh) * py };
      return true;
    };
    const place = (fx, fy) => {
      if (!geo) return;
      cur = [fx, fy];
      const K = 2.4, gw = glass.clientWidth;
      mag.style.left = (geo.ox + fx * geo.dw).toFixed(1) + 'px'; mag.style.top = (geo.oy + fy * geo.dh).toFixed(1) + 'px';
      glass.style.backgroundImage = `url("${img.getAttribute('src')}")`;
      glass.style.backgroundSize = `${(geo.dw * K).toFixed(0)}px ${(geo.dh * K).toFixed(0)}px`;
      glass.style.backgroundPosition = `${(-(fx * geo.dw * K - gw / 2)).toFixed(0)}px ${(-(fy * geo.dh * K - gw / 2)).toFixed(0)}px`;
    };
    const run = () => {
      if (!opAlive(it) || !measure()) return;
      const [tx, ty] = f.focal;
      const sx = (geo.SW * .9 - geo.ox) / geo.dw, sy = (geo.SH * 1.02 - geo.oy) / geo.dh;
      place(sx, sy); mag.classList.add('in');
      const t0 = performance.now(), dur = 1500 * S.speed;
      const step = now => {
        if (!opAlive(it) || !mag.isConnected) return;
        const t = Math.min(1, (now - t0) / dur), e = t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
        place(sx + (tx - sx) * e, sy + (ty - sy) * e);
        if (t < 1) requestAnimationFrame(step); else mag.classList.add('found');
      };
      setTimeout(() => requestAnimationFrame(step), 350 * S.speed);
      it.relayout = () => { if (measure() && cur) place(cur[0], cur[1]); };
    };
    if (img.complete && img.naturalWidth) run(); else img.addEventListener('load', run, { once: true });
  }
  // 遊戲一開始：從開場的畫面「拉遠」到整張地圖
  function zoomIn(at) {
    const bf = $('#bf'); if (!bf || S.fast || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const [x, y] = P[at];
    bf.style.transformOrigin = `${pc(x / VW)} ${pc(y / VH)}`;
    S.zoom = true; retrigger(bf, 'zoomin');
    const my = S.gen;
    setTimeout(() => { if (my !== S.gen) return; S.zoom = false; bf.classList.remove('zoomin'); placeCoach(); }, 1250);
  }

  // ---------- v3.0 被抓：這一個被清走，下一個接上 ----------
  function clrHTML() { return S.cleared ? `<div class="clrb">${iconHTML('net', 20)}<span>${T.intro.cleared}</span><b>× ${S.cleared}</b></div>` : ''; }
  function bumpCleared() { S.cleared = (S.cleared || 0) + 1; const el = $('#clr'); if (el) { el.innerHTML = clrHTML(); retrigger(el.firstElementChild, 'bump'); } }
  const liftOut = i => { const b = $('#tok-' + i + ' .body'); if (b) { b.classList.remove('newone'); retrigger(b, 'lifted'); } };
  function nextOne(i, label) {
    const b = $('#tok-' + i + ' .body'); if (b) { b.classList.remove('lifted'); retrigger(b, 'newone', 900); }
    const ly = $('#lyFx'), xy = tokXY(i); if (!ly || !xy) return;
    const txt = label || T.intro.next, w = txt.length * 20 + 26;
    const g = svgG('nextfx', `translate(${xy[0]},${xy[1] - 50})`, `<rect x="${-w / 2}" y="-17" width="${w}" height="30" rx="15"/><text y="5">${txt}</text>`);
    ly.appendChild(g); setTimeout(() => g.remove(), 1700); peekFx(g);
  }
  // 經過攔截點沒被抓：蓋一個「過網了！」（每一局每個點只演一次，只演真人）
  function passOf(o, p, i, prev) {
    if (p.bot || S.demo || !S.passed) return null;
    const nd = N[i];
    if (nd.catch && !(o.caught && o.caught.at === i)) return nd.id;
    if (prev === E.DEEP && i !== E.DEEP) return 'deep';
    return null;
  }
  async function passFx(id, at, p) {
    if (!id || S.passed.has(id)) return;
    S.passed.add(id);
    stamp(at, T.intro.pass[id]);
    const s = $('#lyFx .stamp:last-child'); if (s) { s.classList.add('good'); s.style.setProperty('--sc', COL[p.char]); }
    sciToast(fmt(T.intro.passSci, { who: T.intro.passWho[id] }));
    await wait(760);
  }

  // ---------- v3.0 完整一局：換人卡、第一次遇到的小提示 ----------
  function showTurn(p) {
    const el = $('#turnc'); if (!el || S.fast) return;
    el.innerHTML = `<div class="turnc" data-a="turnOff"><div class="tcb" style="--c:${COL[p.char]}">${avatar(p, 76)}<span class="tck">${T.intro.turn}</span><b>${fmt(T.intro.turnOf, { name: pname(p) })}</b><small>${T.intro.turnTap}</small></div></div>`;
    clearTimeout(S.turnT); const my = S.gen;
    S.turnT = setTimeout(() => { if (my === S.gen) setHTML('#turnc', ''); }, 1900 * S.speed);
  }
  const wantTurn = () => S.mode === 'full' && !S.demo && humans().length >= 2 && S.g && !E.cur(S.g).bot && S.g.phase !== 'over';
  function tipFor(pv) {
    if (S.demo || !pv) return null;
    const me = E.cur(S.g), seen = S.tipSeen || (S.tipSeen = {});
    const mv = pv.out.filter(o => o.k === 'move' && o.who === me.id)[0];
    if (!seen.sky && mv && mv.path.includes(E.SKY)) return 'sky';
    if (S.mode !== 'full' || !S.setup.tips) return null;
    const bp = pv.out.find(o => o.k === 'bump');
    if (bp) { const k = bp.mode === 'clump' ? 'clump' : bp.mode === 'wear' && S.g.R.bump === 'sci' ? 'wear' : 'bump'; if (!seen[k]) return k; }
    if (!seen.shade && S.sel && S.sel.card === 'sun' && E.shaded(S.g, me.pos)) return 'shade';
    { const mv2 = pv.out.filter(o => (o.k === 'move' || o.k === 'jump') && o.who === me.id).pop(); if (!seen.leak && mv2 && mv2.leak) return 'leak'; }
    if (!seen.spot && pv.game && pv.game.R.spot && !pv.over && E.spotWho(pv.game).includes(me.id)) return 'spot';
    if (!seen.lens && pv.out.some(o => o.k === 'event' && o.early)) return 'lens';
    return null;
  }
  function showTip(k) {
    const el = $('#optip'); if (!el) return;
    if (!k) { el.innerHTML = ''; return; }
    S.tipSeen[k] = true;
    el.innerHTML = `<div class="optipb">${iconHTML('lens', 22)}<span>${(T.full && T.full.tips[k]) || T.intro.tips[k]}</span><button class="lnk" data-a="tipOff">${T.intro.tipOk}</button></div>`;
  }

  // ---------- 開始 ----------
  // v3.3 快速一局的劇本：每局隨機抽一個；網址加 ?script=typhoon（或 wind、cleanup、sticky、skyrain）可以指定，加 &loose=1 一定是放手局
  function pickScript() {
    let q = null; try { q = new URLSearchParams(location.search); } catch (e) { }
    const sc = (q && q.get('script') && SCRIPTS.byId(q.get('script'))) || SCRIPTS.pick();
    const lo = q && q.get('loose'); // ?loose=1 一定是放手局、?loose=0 一定不是（排練用）
    return lo === '1' || lo === '0' ? Object.assign({}, sc, { loose: +lo }) : sc;
  }
  const directed = p => !!(S.script && S.g && S.g.script && p.bot && p.id !== SCRIPTS.HERO);
  function newGame(mode, players, opts) {
    S.gen += 1;
    S.mode = mode; S.demo = !!(opts && opts.demo); S.speed = (S.demo ? 0.75 : (S.pref.speed || 1)) * SLOW;
    S.script = mode === 'judge' && window.SCRIPTS ? pickScript() : null;
    S.g = E.createGame({ seed: (Date.now() % 1e9) | 0, mode, players, script: S.script }); S.trail = {};
    S.sel = null; S.cap = ''; S.anim = false; S.modal = null; S.evDone = null; S.story = null; S.log = []; S.screen = 'game';
    S.endShow = false; S.endCool = false; S.fcShown = false;
    S.coachFrom = (opts && opts.coachFrom) || 1; S.coach = opts && opts.coach ? S.coachFrom : 0; S.coachSeen = 0;
    S.cleared = 0; S.passed = new Set(); S.tipSeen = {}; S.evTip = false; S.introPlate = !!(opts && opts.plate); S.intro = null; S.zoom = false;
    render(); scrollTo(0, 0);
    if (opts && opts.zoom) zoomIn(mode === 'full' ? 0 : E.RIVER);
    if (wantTurn()) showTurn(E.cur(S.g));
    if (E.cur(S.g).bot || S.demo) botTurn();
  }
  // v3.0：開場看過攔河網，教學就從「出牌」那一步開始（3 步）；沒看過就 5 步
  const startJudge = o => newGame('judge', [{ char: 'bottle' }, { char: 'straw', bot: true, level: 'easy' }, { char: 'tire', bot: true, level: 'easy' }], Object.assign({ coach: true, coachFrom: S.sawNet ? 3 : 1 }, o));
  const startFull = o => newGame('full', S.setup.seats.slice(0, S.setup.n).map(s => ({ char: s.char, bot: s.bot, level: 'smart' })), o);
  const DEMO_PLAYERS = () => [{ char: 'bottle', bot: true, level: 'smart' }, { char: 'straw', bot: true, level: 'easy' }, { char: 'tire', bot: true, level: 'easy' }];
  const startDemo = () => S.pref.intro === false ? newGame('judge', DEMO_PLAYERS(), { demo: true }) : startIntro('demo');
  const goJudge = () => S.pref.intro === false ? startJudge() : startIntro('judge');
  const goFull = () => S.pref.intro === false ? startFull() : startIntro('full');
  function goHome() { S.gen += 1; S.demo = false; S.coach = 0; S.intro = null; S.zoom = false; S.screen = 'title'; render(); }
  // v2.9 遊戲中回首頁：先問一次，免得評審誤按就把這一局丟掉；這一局已經結束就直接回去
  function askHome() {
    if (S.demo || !S.g || S.g.phase === 'over' || S.screen !== 'game') { goHome(); return; }
    const t = T.game;
    setHTML('#askm', `<div class="modal-bg ask" data-a="homeNo"><div class="lensbox homeask" data-stop="1" role="dialog" aria-modal="true">
      <span class="hai">${iconHTML('home', 40)}</span><h3>${t.homeAsk}</h3><p>${t.homeAskP}</p>
      <div class="btns"><button class="btn ink" data-a="home">${t.homeYes}</button><button class="btn" data-a="homeNo">${t.homeNo}</button></div></div></div>`);
    const b = $('#askm [data-a="homeNo"].btn'); if (b) b.focus();
  }
  const closeAsk = () => setHTML('#askm', '');
  function select(i) {
    const g = S.g, p = E.cur(g), card = p.hand[i];
    if (S.sel && S.sel.i === i) { S.sel = null; update(); return; }
    const ok = E.canPlay(g, p, card);
    const needT = ok && E.needsTarget(card);
    const targets = needT ? E.targetsFor(g, p, card).map(q => q.id) : [];
    S.sel = { i, card, canPlay: ok, needT, targets, target: null, pv: null };
    if (ok && !needT) S.sel.pv = E.preview(g, { i, card });
    if (!ok) S.sel.pv = E.preview(g, { i, card, drift: true });
    if (needT && targets.length === 1) { S.sel.target = targets[0]; S.sel.pv = E.preview(g, { i, card, target: targets[0] }); }
    if (S.coach >= 1 && S.coach <= 4) S.coach = 5;
    update();
    { const tk = tipFor(S.sel.pv); if (tk) showTip(tk); }
  }

  document.addEventListener('click', e => {
    if (Date.now() - (S.swallow || 0) < 600) return; // 剛從自動示範回來，這一下不算
    const el = e.target.closest('[data-a]'); if (!el) return;
    if ((el.dataset.a === 'lensClose' || el.dataset.a === 'logClose' || el.dataset.a === 'homeNo') && e.target.closest('[data-stop]') && !e.target.closest('button')) return;
    const a = el.dataset.a, g = S.g, st = S.setup;
    if (window.MUS) {
      if (a === 'musOpen') { MUS.open({ from: 'title' }); return; }
      if (a === 'musEnd') { const me = humans().length === 1 ? humans()[0] : g.players[g.winner]; MUS.open(S.mode === 'judge' ? { from: 'end', ch: me.char, st: MUS.stateOfSize(me.size), tab: 'life', life: 0, guide: true } : { from: 'end', ch: me.char, st: MUS.stateOfSize(me.size) }); return; }
      if (a === 'musLens') { setHTML('#modal', ''); S.sel = null; MUS.openSpace(el.dataset.id, S.screen === 'game' ? 'game' : 'title'); return; }
      if (a.startsWith('mus') && S.screen === 'museum' && MUS.click(a, el)) return;
    }
    switch (a) {
      case 'home': closeAsk(); goHome(); break;
      case 'askHome': askHome(); break;
      case 'homeNo': closeAsk(); break;
      case 'how': S.screen = 'how'; render(); scrollTo(0, 0); break;
      case 'about': S.screen = 'about'; S.aboutTab = el.dataset.t || S.aboutTab || 'set'; render(); scrollTo(0, 0); break;
      case 'setSpeed': S.pref.speed = +el.dataset.v; savePref(); render(); break;
      case 'spdCycle': { const L = T.about.speeds, k = L.findIndex(x => x[1] === (S.pref.speed || 1)), nx = L[(k + 1) % L.length];
        S.pref.speed = nx[1]; savePref(); S.speed = nx[1] * SLOW;
        const tb = $('#top'); if (tb) tb.innerHTML = topHTML(); break; }
      case 'clearMus': try { localStorage.removeItem('shujie_mus_v1'); } catch (e) { /* 略過 */ } el.textContent = T.about.cleared; el.disabled = true; break;
      case 'setup': S.screen = 'setup'; render(); scrollTo(0, 0); break;
      case 'judge': goJudge(); break;
      case 'opNext': opNext(); break;
      case 'opSkip': case 'opGo': opDone(); break;
      case 'setIntro': S.pref.intro = el.dataset.v === '1'; savePref(); render(); break;
      case 'tips': st.tips = el.dataset.v === '1'; render(); break;
      case 'turnOff': clearTimeout(S.turnT); setHTML('#turnc', ''); break;
      case 'tipOff': showTip(null); break;
      case 'pickMain': {
        const c = el.dataset.c, j = st.seats.findIndex(s => s.char === c);
        if (j > 0) st.seats[j].char = st.seats[0].char;
        st.seats[0].char = c; st.seats[0].bot = false; render(); break;
      }
      case 'count': st.n = +el.dataset.n; render(); break;
      case 'pickChar': {
        const i = +el.dataset.s, c = el.dataset.c, j = st.seats.findIndex(s => s.char === c);
        if (j >= 0 && j !== i) st.seats[j].char = st.seats[i].char;
        st.seats[i].char = c; render(); break;
      }
      case 'seatBot': st.seats[+el.dataset.s].bot = el.dataset.v === '1'; render(); break;
      case 'start': goFull(); break;
      case 'again': if (S.mode === 'judge') startJudge(); else startFull(); break;
      case 'journey': openJourney(); break;
      case 'log': openLog(); break;
      case 'storyT': { const c = el.closest('.stc'); if (c) c.classList.toggle('mini'); break; }
      case 'logClose': setHTML('#logm', ''); break;
      case 'card': if (S.anim || S.demo || g.phase !== 'play' || E.cur(g).bot) return; select(+el.dataset.i); break;
      case 'target': {
        if (!S.sel || !S.sel.needT) return;
        S.sel.target = +el.dataset.p; S.sel.pv = E.preview(g, { i: S.sel.i, card: S.sel.card, target: S.sel.target }); update(); break;
      }
      case 'tokclick': {
        const pid = +el.dataset.p;
        if (S.sel && S.sel.needT && S.sel.targets.includes(pid)) { S.sel.target = pid; S.sel.pv = E.preview(g, { i: S.sel.i, card: S.sel.card, target: pid }); update(); }
        break;
      }
      case 'doPlay': if (!S.sel || S.anim) return; doPlay({ i: S.sel.i, card: S.sel.card, target: S.sel.target == null ? undefined : S.sel.target }); break;
      case 'doDrift': if (!S.sel || S.anim) return; if (S.coach === 5 || S.coach === 4) S.coach = 6; doPlay({ i: S.sel.i, card: S.sel.card, drift: true }); break;
      case 'cancel': S.sel = null; if (S.coach === 5) S.coach = 4; showTip(null); update(); break;
      case 'take':
        if (S.anim || g.phase !== 'take') return;
        if (E.take(g, +el.dataset.i)) {
          S.sel = null;
          if (S.coach === 6) { S.coach = 0; S.evTip = true; placeCoach(); }
          advanceAfterTake();
        }
        break;
      case 'coachNext': coachNext(); break;
      case 'coachSkip': { const wasTake = S.coach === 7; S.coach = 0; placeCoach(); if (wasTake) advanceAfterTake(); break; }
      case 'evOk': if (S.evDone) { const f = S.evDone; S.evDone = null; f(); } break;
      case 'space': if (S.anim || S.modal) return; openLens(el.dataset.id); break;
      case 'lensClose': setHTML('#modal', ''); break;
    }
  });
  addEventListener('keydown', e => {
    if (S.screen === 'intro') { // 開場：Esc 跳過；空白鍵、Enter、→ 下一句
      if (e.key === 'Escape') { opDone(); return; }
      if ((e.key === ' ' || e.key === 'Enter' || e.key === 'ArrowRight') && !(e.target && e.target.closest && e.target.closest('button'))) { e.preventDefault(); opNext(); }
      return;
    }
    if (e.key === 'Escape' && S.screen === 'museum' && window.MUS) { MUS.click('musBack', document.body); return; }
    if (e.key === 'Escape' && $('#askm .homeask')) { closeAsk(); return; }
    if (e.key === 'Escape') { if (S.screen === 'game' && !S.modal) { setHTML('#modal', ''); S.sel = null; if (S.coach === 5) S.coach = 4; update(); } }
    if (e.target && /input|textarea/i.test(e.target.tagName)) return;
    const k = e.key.toLowerCase();
    if (k === 'e' && S.screen === 'game' && S.g && S.g.phase !== 'over') { S.gen += 1; E.finishNow(S.g); S.modal = null; S.coach = 0; S.endShow = false; S.screen = 'end'; render(); scrollTo(0, 0); }
    if (k === 'r' && (S.screen === 'game' || S.screen === 'end')) { if (S.mode === 'judge' || S.demo) startJudge(); else startFull(); }
  });

  // ---------- 展場：閒置回首頁、首頁自動示範 ----------
  const poke = () => { S.last = Date.now(); };
  addEventListener('pointerdown', e => {
    if (S.demo) { e.preventDefault(); e.stopImmediatePropagation(); poke(); S.swallow = Date.now(); goHome(); return; }
    poke();
  }, true);
  addEventListener('keydown', e => { if (S.demo) { e.stopImmediatePropagation(); poke(); goHome(); return; } poke(); }, true);
  setInterval(() => {
    const idle = Date.now() - S.last;
    if (S.fast || S.noIdle) return;
    // v3.3：首頁不再自動示範（停在首頁就好）
    if (!S.demo && (S.screen === 'game' || S.screen === 'end') && idle > (S.mode === 'judge' ? 60000 : 180000)) { poke(); S.pref.speed = 1; savePref(); goHome(); } // v3.11：沒人玩、自己回首頁時，速度也回到標準（換下一位）
    else if (S.screen === 'museum' && idle > 180000) { poke(); goHome(); }
    else if (S.screen === 'intro' && !S.demo && idle > 60000) { poke(); goHome(); }
  }, 2000);

  render();
})();
