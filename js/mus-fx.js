/* 《塑界崛起》標本館的動畫（v2.5 起）：海水水槽——密度決定浮或沉，長滿藻類會讓浮著的變重沉下去。
   純 Canvas 畫，不用網路、不碰規則；離開畫面就停。字在 text-museum.js 的 T.mus.tank。 */
(function () {
  'use strict';
  const INK = '#3D3B38';
  const RHO_W = 1.025; // 海水的密度（公克／立方公分）
  // 材料：密度、顏色、密度尺上要不要寫數字
  const MAT = {
    air: { rho: 0.2, col: '#2F7DD1', num: '' },
    pet: { rho: 1.38, col: '#6FA8E0', num: '1.38' },
    pp: { rho: 0.90, col: '#1C4F8C', num: '0.90' },
    straw: { rho: 0.90, col: '#F0892B', num: '0.90' },
    rubber: { rho: 1.2, col: '#E2483D', num: '約 1.2' },
    crumb: { rho: 1.55, col: '#B8352C', num: '' },
    fleece: { rho: 1.10, col: '#8C5BD6', num: '' },
    fiber: { rho: 1.38, col: '#8C5BD6', num: '1.38' }
  };
  const ALGAE_D = 0.28; // 長滿藻類最多讓密度增加多少（示意）
  // 邏輯座標：水槽畫在 520×420 裡
  const LW = 520, LH = 420;
  // 沒有背景圖時：程式畫的玻璃缸
  const GEO_DRAW = { bg: false, X0: 24, X1: 496, WX0: 24, WX1: 496, Y0: 34, YB: 388, YBB: 388, S0: 108, WB: 396 };
  // v2.8 有 img/mus_tank_bg.webp：從圖裡裁出玻璃缸那一帶（圖的比例座標 x, y, 寬, 高；寬高比要跟 LW:LH 一樣）
  // 圖裡的缸子：前框 0.248–0.757 × 0.223–0.820，後框 0.272–0.733 × 0.262–0.757（換圖要重量）
  const BG_CROP = [0.21, 0.10, 0.585, 0.84];
  const bx = x => (x - BG_CROP[0]) / BG_CROP[2] * LW, by = y => (y - BG_CROP[1]) / BG_CROP[3] * LH;
  const GEO_BG = { bg: true, X0: bx(0.272) + 4, X1: bx(0.733) - 4, WX0: bx(0.248) + 4, WX1: bx(0.757) - 4, Y0: by(0.223), YB: by(0.820) - 6, YBB: by(0.757) + 3, S0: by(0.34), WB: by(0.820) - 3 };
  let G = GEO_DRAW;
  const BG = new Image();
  BG.onload = () => { G = GEO_BG; };
  BG.src = 'img/mus_tank_bg.webp';
  const rnd = (a, b) => a + Math.random() * (b - a);

  // 每件標本「完整」和「弄碎」以後放進水裡的東西（z：離玻璃多遠，沉底時後面的停得比較高、畫得比較小）
  function makeSet(ch, cut) {
    const P = (shape, mat, o) => Object.assign({ shape, mat, x: rnd(G.X0 + 70, G.X1 - 70), y: rnd(-30, 10), vx: rnd(-20, 20), vy: rnd(0, 40), rot: rnd(-.4, .4), vr: rnd(-1, 1), algae: 0, seed: Math.random() * 1000, w: 20, h: 12, drag: 3, z: Math.random() }, o || {});
    const many = (n, f) => Array.from({ length: n }, (_, i) => f(i));
    const mid = (G.X0 + G.X1) / 2;
    const shard = mat => { const r = rnd(9, 15), n = 5 + (Math.random() * 3 | 0); return P('shard', mat, { w: r * 2, h: r * 1.6, r, pts: many(n, i => { const a = i / n * 6.283 + rnd(-.3, .3); return [Math.cos(a) * r * rnd(.6, 1), Math.sin(a) * r * .8 * rnd(.6, 1)]; }) }); };
    if (ch === 'bottle') return cut ? many(7, () => shard('pet')).concat([P('cap', 'pp', { w: 20, h: 15 }), P('cap', 'pp', { w: 16, h: 9, shape: 'ring' })])
      : [P('bottle', 'air', { w: 128, h: 46, x: mid - 20, drag: 2.4, z: .4 })];
    if (ch === 'straw') return cut ? many(7, () => P('seg', 'straw', { w: rnd(16, 34), h: 9, drag: 3.2 })) : [P('straw', 'straw', { w: 160, h: 11, x: mid, drag: 2.6, z: .4 })];
    if (ch === 'tire') return cut ? many(12, () => P('crumb', 'crumb', { w: rnd(8, 15), h: rnd(5, 9), drag: 3.4 })) : [P('tread', 'rubber', { w: 92, h: 34, x: mid, drag: 2.2, z: .3 })];
    return cut ? many(16, () => P('fiber', 'fiber', { w: rnd(26, 42), h: 6, drag: 9, k: rnd(-1, 1) })) : [P('tuft', 'fleece', { w: 74, h: 60, x: mid, drag: 5.5, z: .4 })];
  }

  const tank = {
    ch: null, cut: false, algae: false, ps: [], col: [], cv: null, ctx: null, scale: null, raf: 0, t: 0, last: 0, dpr: 1, k: 1, lastScale: 0, msgEl: null,
    reset(ch, cut) { this.ch = ch; this.cut = !!cut; this.ps = makeSet(ch, this.cut); this.col = Array.from({ length: 48 }, () => ({ h: 0, v: 0 })); },
    setAlgae(on) { this.algae = !!on; },
    // 每次標本館重畫後呼叫：找到新的 canvas 接著跑
    mount() {
      const cv = document.getElementById('tankCv'); if (!cv) { this.stop(); return; }
      const m = window.S && window.S.mus; if (!m) return;
      if (this.ch !== m.ch || !this.ps.length) this.reset(m.ch, false);
      this.algae = !!m.algae;
      this.cv = cv; this.ctx = cv.getContext('2d'); this.scale = document.getElementById('dsMarks'); this.msgEl = document.getElementById('tankHint');
      this.fit();
      if (document.fonts && document.fonts.load) document.fonts.load('700 13px WenKai');
      const down = e => { this.poke(e); cv.setPointerCapture(e.pointerId); cv.dataset.drag = '1'; };
      cv.addEventListener('pointerdown', down);
      cv.addEventListener('pointermove', e => { if (cv.dataset.drag === '1') this.poke(e, .55); });
      const up = () => { cv.dataset.drag = ''; };
      cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
      if (!this.raf) { this.last = performance.now(); this.raf = requestAnimationFrame(t => this.frame(t)); }
    },
    stop() { cancelAnimationFrame(this.raf); this.raf = 0; this.cv = null; },
    fit() {
      const cv = this.cv, r = cv.getBoundingClientRect(); if (!r.width) return;
      this.dpr = Math.min(2, devicePixelRatio || 1); this.k = r.width / LW;
      cv.width = Math.round(r.width * this.dpr); cv.height = Math.round(r.width * LH / LW * this.dpr);
      cv.style.height = (r.width * LH / LW) + 'px';
    },
    colAt(x) { const n = this.col.length; return Math.max(0, Math.min(n - 1, Math.round((x - G.WX0) / (G.WX1 - G.WX0) * (n - 1)))); },
    // 撥水面：在那裡起一圈漣漪，旁邊的東西被推開
    poke(e, s) {
      const r = this.cv.getBoundingClientRect(), x = (e.clientX - r.left) / this.k, y = (e.clientY - r.top) / this.k;
      if (x < G.WX0 || x > G.WX1) return;
      this.col[this.colAt(x)].v += 260 * (s || 1);
      for (const p of this.ps) { const dx = p.x - x, dy = p.y - y, d = Math.hypot(dx, dy); if (d < 70) { p.vx += dx / (d + 8) * 90 * (s || 1); p.vy += dy / (d + 8) * 60 * (s || 1); } }
    },
    surf(x, t) {
      const n = this.col.length, f = Math.max(0, Math.min(n - 1, (x - G.WX0) / (G.WX1 - G.WX0) * (n - 1))), i = Math.min(n - 2, Math.floor(f)), u = f - i;
      const rip = n ? this.col[i].h * (1 - u) + this.col[i + 1].h * u : 0;
      return G.S0 + Math.sin(t * 1.3 + x * 0.021) * 2.2 + Math.sin(t * 0.7 - x * 0.013) * 1.6 + rip;
    },
    rhoOf(p) { return MAT[p.mat].rho + ALGAE_D * p.algae; },
    restY(p) { return G.YB - (G.YB - G.YBB) * p.z; },
    step(dt) {
      const t = this.t, c = this.col;
      // 水面的小漣漪（彈簧＋往兩邊傳）
      for (let i = 0; i < c.length; i++) { const l = c[i - 1] ? c[i - 1].h : c[i].h, r = c[i + 1] ? c[i + 1].h : c[i].h; c[i].v += (-28 * c[i].h + 160 * (l + r - 2 * c[i].h)) * dt; c[i].v *= Math.exp(-2.2 * dt); }
      for (const q of c) q.h += q.v * dt;
      for (const p of this.ps) {
        p.algae = this.algae ? Math.min(1, p.algae + 0.2 * dt) : Math.max(0, p.algae - 0.12 * dt);
        const rho = this.rhoOf(p), sy = this.surf(p.x, t), half = p.h / 2, floor = this.restY(p);
        if (p.y < sy - 2 && p.vy >= 0 && p.inAir !== false) { // 還在空中，往下掉
          p.vy += 900 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
          if (p.y >= sy - 2) { p.inAir = false; c[this.colAt(p.x)].v += Math.min(320, p.vy * .9) * (p.w > 60 ? 1.4 : .5); p.vy *= .3; }
          continue;
        }
        p.inAir = false;
        let a = 540 * (RHO_W - rho) / rho; a = Math.max(-420, Math.min(420, a)); // 浮力減重力（往上是正）
        p.vy -= a * dt; p.vy *= Math.exp(-p.drag * dt); p.vx *= Math.exp(-p.drag * .7 * dt);
        p.vx += Math.sin(t * .6 + p.seed) * 6 * dt;
        const onFloor = p.y + half >= floor - 1;
        if (rho < RHO_W) { // 浮在水面，跟著水面起伏
          const target = sy + p.h * (rho / RHO_W - .5) * .9;
          if (p.y <= target + 8) { p.vy += ((target - p.y) * 34 - p.vy * 7) * dt; const sl = (this.surf(p.x + 10, t) - this.surf(p.x - 10, t)) / 20; p.rot += (Math.atan(sl) * .9 - p.rot) * Math.min(1, 4 * dt); }
          else p.rot += Math.sin(t * 2 + p.seed) * .2 * dt;
        } else p.rot += (Math.sin(t * 1.4 + p.seed) * .5 * (onFloor ? 0 : 1) + (onFloor ? (p.rest || 0) - p.rot : 0) * 3) * dt;
        p.x += p.vx * dt; p.y += p.vy * dt;
        if (p.y + half > floor) { p.y = floor - half; p.vy = 0; p.vx *= .85; if (p.rest == null) p.rest = rnd(-.25, .25); }
        if (p.y - half < sy - p.h && rho >= RHO_W) p.y = sy - p.h + half; // 重的不會飛出水面
        const lo = G.X0 + p.w / 2 + 6, hi = G.X1 - p.w / 2 - 6;
        if (p.x < lo) { p.x = lo; p.vx = Math.abs(p.vx) * .3; } if (p.x > hi) { p.x = hi; p.vx = -Math.abs(p.vx) * .3; }
      }
    },
    frame(now) {
      if (!this.cv || !this.cv.isConnected) { this.stop(); return; }
      const dt = Math.min(1 / 30, (now - this.last) / 1000); this.last = now; this.t += dt;
      const r = this.cv.getBoundingClientRect(); if (Math.abs(r.width / LW - this.k) > .01) this.fit();
      this.step(dt); this.draw();
      if (now - this.lastScale > 160) { this.lastScale = now; this.updScale(); }
      this.raf = requestAnimationFrame(t => this.frame(t));
    },
    draw() {
      const g = this.ctx, k = this.k * this.dpr, t = this.t, bg = G.bg;
      g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, LW, LH);
      if (bg) { // 背景圖：教室裡的空玻璃缸（裁出缸子那一帶）
        const W = BG.naturalWidth, H = BG.naturalHeight;
        g.drawImage(BG, W * BG_CROP[0], H * BG_CROP[1], W * BG_CROP[2], H * BG_CROP[3], 0, 0, LW, LH);
      } else {
        // 桌面、水槽後面的玻璃
        g.fillStyle = '#D8C7A3'; g.fillRect(4, G.YB + 10, LW - 8, 16); g.strokeStyle = INK; g.lineWidth = 1.6; g.beginPath(); g.moveTo(4, G.YB + 10); g.lineTo(LW - 4, G.YB + 10); g.stroke();
        g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(G.X0, G.Y0, G.X1 - G.X0, G.YB - G.Y0 + 8);
      }
      // 海水
      const wg = g.createLinearGradient(0, G.S0, 0, G.WB);
      if (bg) { wg.addColorStop(0, 'rgba(160,192,206,.42)'); wg.addColorStop(1, 'rgba(104,138,153,.55)'); }
      else { wg.addColorStop(0, 'rgba(178,201,211,.78)'); wg.addColorStop(1, 'rgba(112,142,156,.85)'); }
      g.fillStyle = wg; g.beginPath(); g.moveTo(G.WX0, G.WB);
      for (let x = G.WX0; x <= G.WX1; x += 8) g.lineTo(x, this.surf(x, t));
      g.lineTo(G.WX1, this.surf(G.WX1, t)); g.lineTo(G.WX1, G.WB); g.closePath(); g.fill();
      if (!this.grain) { // 水彩紙的顆粒（只做一次）
        const n = document.createElement('canvas'); n.width = n.height = 96; const q = n.getContext('2d');
        for (let i = 0; i < 900; i++) { q.fillStyle = Math.random() < .5 ? 'rgba(255,255,255,.22)' : 'rgba(61,59,56,.10)'; q.fillRect(Math.random() * 96, Math.random() * 96, 1 + Math.random() * 1.5, 1 + Math.random() * 1.5); }
        for (let i = 0; i < 14; i++) { q.fillStyle = 'rgba(255,255,255,.05)'; q.beginPath(); q.ellipse(Math.random() * 96, Math.random() * 96, 6 + Math.random() * 14, 3 + Math.random() * 8, Math.random() * 3, 0, 6.283); q.fill(); }
        this.grain = g.createPattern(n, 'repeat');
      }
      g.fillStyle = this.grain; g.fill();
      // 水裡的光（淡淡的斜線）
      g.save(); g.clip(); g.globalAlpha = bg ? .09 : .12; g.fillStyle = '#fff';
      const span = G.WX1 - G.WX0;
      for (let i = 0; i < 4; i++) { const x = G.WX0 + span * (.12 + i * .23) + Math.sin(t * .4 + i) * 10; g.beginPath(); g.moveTo(x, G.S0); g.lineTo(x + 34, G.S0); g.lineTo(x - 30, G.WB); g.lineTo(x - 70, G.WB); g.closePath(); g.fill(); }
      g.restore();
      if (!bg) { // 程式畫的缸底的沙
        g.fillStyle = '#E3D3AE'; g.beginPath(); g.moveTo(G.X0, G.YB - 2); for (let x = G.X0; x <= G.X1; x += 20) g.lineTo(x, G.YB - 3 + Math.sin(x * .07) * 2); g.lineTo(G.X1, G.YB + 8); g.lineTo(G.X0, G.YB + 8); g.closePath(); g.fill();
        g.fillStyle = 'rgba(61,59,56,.25)'; for (let i = 0; i < 40; i++) g.fillRect(G.X0 + 6 + (i * 53 % (G.X1 - G.X0 - 12)), G.YB + (i * 7 % 9) - 1, 1.5, 1.5);
      }
      // 塑膠：後面的先畫
      const order = bg ? this.ps.slice().sort((a, b) => b.z - a.z) : this.ps;
      for (const p of order) this.drawPiece(g, p, bg ? 1 - .1 * p.z : 1);
      // 水面：有背景圖時多一條淡淡的帶子，看起來像缸子裡的水面
      if (bg) { g.fillStyle = 'rgba(255,255,255,.16)'; g.beginPath(); for (let x = G.WX0; x <= G.WX1; x += 8) { const y = this.surf(x, t); x === G.WX0 ? g.moveTo(x, y) : g.lineTo(x, y); } for (let x = G.WX1; x >= G.WX0; x -= 8) g.lineTo(x, this.surf(x, t) + 7); g.closePath(); g.fill(); }
      g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 2.2; g.beginPath(); for (let x = G.WX0; x <= G.WX1; x += 8) { const y = this.surf(x, t); x === G.WX0 ? g.moveTo(x, y) : g.lineTo(x, y); } g.stroke();
      g.strokeStyle = 'rgba(61,59,56,.45)'; g.lineWidth = 1; g.beginPath(); for (let x = G.WX0; x <= G.WX1; x += 8) { const y = this.surf(x, t) + 2.5; x === G.WX0 ? g.moveTo(x, y) : g.lineTo(x, y); } g.stroke();
      if (bg) return;
      // 玻璃框（鉛筆線：畫兩次，稍微錯開）
      g.strokeStyle = INK; g.lineCap = 'round'; g.lineJoin = 'round';
      for (const [d, a, w] of [[0, .9, 2.4], [1.2, .35, 1.3]]) {
        g.globalAlpha = a; g.lineWidth = w; g.beginPath();
        g.moveTo(G.X0 - d, G.Y0 + d); g.lineTo(G.X0 + d * .5, G.YB + 8); g.lineTo(G.X1 - d * .5, G.YB + 8 + d * .4); g.lineTo(G.X1 + d, G.Y0 - d * .3); g.stroke();
      }
      g.globalAlpha = 1; g.lineWidth = 1.4; g.strokeStyle = 'rgba(61,59,56,.6)';
      for (let i = 0; i < 6; i++) { const y = G.S0 + 20 + i * 44; g.beginPath(); g.moveTo(G.X0 + 2, y); g.lineTo(G.X0 + (i % 2 ? 9 : 14), y); g.stroke(); }
      g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 3; g.beginPath(); g.moveTo(G.X1 - 16, G.Y0 + 30); g.lineTo(G.X1 - 16, G.Y0 + 120); g.stroke();
    },
    drawPiece(g, p, sc) {
      const c = MAT[p.mat].col, w = p.w, h = p.h;
      g.save(); g.translate(p.x, p.y); g.rotate(p.rot); if (sc && sc !== 1) g.scale(sc, sc); g.strokeStyle = INK; g.lineWidth = 1.5; g.lineJoin = 'round';
      const rr = (x, y, ww, hh, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + ww, y, x + ww, y + hh, r); g.arcTo(x + ww, y + hh, x, y + hh, r); g.arcTo(x, y + hh, x, y, r); g.arcTo(x, y, x + ww, y, r); g.closePath(); };
      if (p.shape === 'bottle') {
        rr(-w / 2, -h / 2, w * .78, h, h * .35); g.fillStyle = 'rgba(47,125,209,.55)'; g.fill(); g.stroke();
        g.fillStyle = 'rgba(255,255,255,.6)'; g.fillRect(-w * .18, -h / 2 + 1.5, w * .22, h - 3);
        rr(w * .28, -h * .2, w * .12, h * .4, 3); g.fillStyle = 'rgba(47,125,209,.65)'; g.fill(); g.stroke();
        rr(w * .4, -h * .26, w * .1, h * .52, 3); g.fillStyle = '#1C4F8C'; g.fill(); g.stroke();
        g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 2; g.beginPath(); g.moveTo(-w * .42, -h * .28); g.lineTo(-w * .24, -h * .28); g.stroke();
      } else if (p.shape === 'shard') {
        g.beginPath(); p.pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fillStyle = c; g.globalAlpha = .85; g.fill(); g.globalAlpha = 1; g.stroke();
      } else if (p.shape === 'cap' || p.shape === 'ring') {
        rr(-w / 2, -h / 2, w, h, 3); g.fillStyle = c; g.fill(); g.stroke();
        if (p.shape === 'cap') { g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = 1; for (let i = -2; i <= 2; i++) { g.beginPath(); g.moveTo(i * 3.4, -h / 2 + 3); g.lineTo(i * 3.4, h / 2 - 3); g.stroke(); } }
      } else if (p.shape === 'straw' || p.shape === 'seg') {
        rr(-w / 2, -h / 2, w, h, h / 2); g.fillStyle = c; g.fill(); g.save(); g.clip(); g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 3;
        for (let x = -w / 2 - 10; x < w / 2 + 10; x += 12) { g.beginPath(); g.moveTo(x, h); g.lineTo(x + 10, -h); g.stroke(); } g.restore(); rr(-w / 2, -h / 2, w, h, h / 2); g.stroke();
      } else if (p.shape === 'tread') {
        rr(-w / 2, -h / 2, w, h, 6); g.fillStyle = c; g.fill(); g.stroke(); g.strokeStyle = 'rgba(61,59,56,.7)'; g.lineWidth = 2.2;
        for (let x = -w / 2 + 12; x < w / 2 - 6; x += 14) { g.beginPath(); g.moveTo(x, -h / 2); g.lineTo(x + 6, 0); g.lineTo(x, h / 2); g.stroke(); }
      } else if (p.shape === 'crumb') {
        g.beginPath(); g.ellipse(0, 0, w / 2, h / 2, 0, 0, 6.283); g.fillStyle = c; g.fill(); g.stroke();
        g.fillStyle = 'rgba(217,200,166,.9)'; g.fillRect(-w * .2, -h * .3, 2, 2); g.fillRect(w * .15, 0, 2, 2);
      } else if (p.shape === 'tuft') {
        g.fillStyle = 'rgba(140,91,214,.78)'; g.beginPath(); g.ellipse(0, 0, w / 2, h / 2, 0, 0, 6.283); g.fill(); g.stroke();
        g.strokeStyle = c; g.lineWidth = 2; for (let i = 0; i < 18; i++) { const a = i / 18 * 6.283; g.beginPath(); g.moveTo(Math.cos(a) * w / 2, Math.sin(a) * h / 2); g.quadraticCurveTo(Math.cos(a + .2) * w * .62, Math.sin(a + .2) * h * .62, Math.cos(a + .1) * w * .7, Math.sin(a + .1) * h * .7); g.stroke(); }
      } else if (p.shape === 'fiber') {
        g.strokeStyle = c; g.lineWidth = 2.2; g.lineCap = 'round'; g.beginPath(); g.moveTo(-w / 2, 0); g.bezierCurveTo(-w / 6, -8 * p.k, w / 6, 8 * p.k, w / 2, 0); g.stroke();
      }
      if (p.algae > .04) { // 長出來的藻類（生物膜）：綠色小點
        const n = Math.round(p.algae * (p.w > 60 ? 26 : 10)), rx = w / 2 + 1, ry = Math.max(4, h / 2 + 1);
        for (let i = 0; i < n; i++) { const a = (i * 2.399 + p.seed) % 6.283, s = 1.8 + ((i * 7 + p.seed) % 3) * .6; g.fillStyle = i % 3 ? 'rgba(122,142,74,.9)' : 'rgba(160,176,98,.9)'; g.beginPath(); g.arc(Math.cos(a) * rx, Math.sin(a) * ry, s, 0, 6.283); g.fill(); }
      }
      g.restore();
    },
    // 密度尺：每種材料一個標記；長了藻類，標記會往下滑，越過海水那條線就會沉
    updScale() {
      const el = this.scale, t = typeof T !== 'undefined' && T.mus ? T.mus.tank : null; if (!el || !el.isConnected || !t) return;
      const groups = {};
      for (const p of this.ps) { const gk = p.mat; (groups[gk] = groups[gk] || { mat: p.mat, rho: 0, n: 0, al: 0 }); groups[gk].rho += this.rhoOf(p); groups[gk].al += p.algae; groups[gk].n++; }
      const pos = rho => Math.max(2, Math.min(98, (rho - 0.2) / 1.4 * 100));
      const list = Object.values(groups).map(gp => ({ ...gp, rho: gp.rho / gp.n, al: gp.al / gp.n })).sort((a, b) => a.rho - b.rho);
      let lastTop = -99;
      el.innerHTML = list.map(gp => {
        const at = pos(gp.rho); let top = Math.max(at, lastTop + 11); lastTop = top; // 標籤太擠就往下排，點還是在真正的位置
        const algae = gp.al > .12, num = algae ? '' : MAT[gp.mat].num, sink = gp.rho >= RHO_W, cls = sink ? 'sink' : 'float';
        return `<i class="dsd ${cls}" style="top:${at.toFixed(1)}%;--c:${MAT[gp.mat].col}"></i><em class="dse ${cls}" style="top:${top.toFixed(1)}%">${t.mat[gp.mat]}${algae ? t.algaeTag : ''}${num ? ' ' + num : ''}<b>${sink ? t.sinkTag : t.floatTag}</b></em>`;
      }).join('');
      if (this.msgEl) this.msgEl.hidden = !(this.ch === 'bottle' && !this.cut && this.algae);
    }
  };

  // v2.6 碎片計數器：數字從舊的跳到新的；舞台上噴出碎片——越後面越小、越多
  const frag = {
    run(m, col) {
      const b = m.burst; delete m.burst; if (!b) return;
      const n = document.getElementById('fcN'), card = document.getElementById('fcCard'), cv = document.getElementById('fcFx');
      if (card) { card.classList.remove('pulse'); void card.offsetWidth; card.classList.add('pulse'); }
      if (n) this.countUp(n, b.from, b.to, b.many);
      if (cv) this.burst(cv, b.lvl, col);
    },
    countUp(el, from, to, many) {
      const f = v => Math.round(v).toLocaleString('en-US');
      if (to === Infinity) { el.textContent = from === Infinity ? many : f(from); setTimeout(() => { if (el.isConnected) el.textContent = many; }, 450); return; }
      const t0 = performance.now(), dur = 900;
      const step = now => {
        if (!el.isConnected) return;
        const t = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - t, 3);
        el.textContent = f(from + (to - from) * e);
        if (t < 1) requestAnimationFrame(step);
      };
      el.textContent = f(from); requestAnimationFrame(step);
    },
    burst(cv, lvl, col) {
      const r = cv.getBoundingClientRect(); if (!r.width) return;
      const dpr = Math.min(2, devicePixelRatio || 1), g = cv.getContext('2d'), W = r.width, H = r.height;
      cv.width = W * dpr; cv.height = H * dpr;
      const big = lvl <= 1, n = Math.min(240, 14 + lvl * 34), cx = W / 2, cy = H * .53, s = W / 560;
      const ps = Array.from({ length: n }, (_, i) => {
        const a = Math.random() * 6.283, v = (big ? rnd(90, 230) : rnd(50, 200)) * s, sz = (big ? rnd(5, 11) : lvl === 2 ? rnd(2.5, 5) : rnd(1.2, 2.8)) * s;
        return { x: cx + Math.cos(a) * rnd(0, 40) * s, y: cy + Math.sin(a) * rnd(0, 40) * s, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40 * s, sz, rot: Math.random() * 6.3, vr: rnd(-6, 6), c: i % 5 === 0 ? '#FFFFFF' : col, pts: big ? Array.from({ length: 5 }, (_, k) => { const b = k / 5 * 6.283; return [Math.cos(b) * rnd(.5, 1), Math.sin(b) * rnd(.5, 1)]; }) : null };
      });
      const t0 = performance.now(); let last = t0;
      const frame = now => {
        if (!cv.isConnected) return;
        const t = (now - t0) / 1000, dt = Math.min(.05, (now - last) / 1000); last = now;
        g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
        const al = Math.max(0, 1 - t / 1.4);
        for (const p of ps) {
          p.vy += 160 * s * dt; p.vx *= Math.exp(-1.6 * dt); p.vy *= Math.exp(-1.6 * dt); p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
          g.save(); g.globalAlpha = al; g.translate(p.x, p.y); g.rotate(p.rot); g.fillStyle = p.c; g.strokeStyle = INK; g.lineWidth = big ? 1.2 : .8;
          if (p.pts) { g.beginPath(); p.pts.forEach(([x, y], k) => (k ? g.lineTo(x * p.sz, y * p.sz) : g.moveTo(x * p.sz, y * p.sz))); g.closePath(); g.fill(); g.stroke(); }
          else { g.beginPath(); g.arc(0, 0, p.sz, 0, 6.283); g.fill(); if (p.sz > 2) g.stroke(); }
          g.restore();
        }
        if (t < 1.45) requestAnimationFrame(frame); else g.clearRect(0, 0, W, H);
      };
      requestAnimationFrame(frame);
    }
  };


  // v2.7 顯微鏡找塑膠：先對焦，再把亮色的塑膠一個一個點出來（位置是從 mic_*.webp 的顏色算出來的）
  // spots：[x, y, 半徑]（圖的比例）；bonus：那根細細的灰紫色纖維（點到算加分，不算在總數）；fibers：刷毛纖維上的取樣點
  const LAB = {"bottle":{"spots":[[0.541,0.241,0.056],[0.293,0.302,0.056],[0.675,0.426,0.053],[0.313,0.449,0.045],[0.241,0.481,0.056],[0.363,0.575,0.057],[0.576,0.692,0.057]],"bonus":[[0.39,0.567],[0.405,0.567],[0.42,0.565],[0.432,0.558],[0.444,0.548],[0.455,0.532],[0.465,0.518],[0.478,0.505],[0.49,0.497],[0.505,0.492],[0.52,0.487],[0.535,0.48]]},"straw":{"spots":[[0.544,0.243,0.057],[0.291,0.299,0.056],[0.672,0.428,0.057],[0.313,0.449,0.045],[0.236,0.477,0.056],[0.359,0.574,0.059],[0.574,0.691,0.057]],"bonus":[[0.39,0.567],[0.405,0.567],[0.42,0.565],[0.432,0.558],[0.444,0.548],[0.455,0.532],[0.465,0.518],[0.478,0.505],[0.49,0.497],[0.505,0.492],[0.52,0.487],[0.535,0.48]]},"tire":{"spots":[[0.545,0.242,0.053],[0.289,0.295,0.052],[0.676,0.425,0.052],[0.313,0.449,0.045],[0.229,0.484,0.046],[0.36,0.574,0.054],[0.575,0.689,0.054]],"bonus":[[0.39,0.567],[0.405,0.567],[0.42,0.565],[0.432,0.558],[0.444,0.548],[0.455,0.532],[0.465,0.518],[0.478,0.505],[0.49,0.497],[0.505,0.492],[0.52,0.487],[0.535,0.48]]},"fleece":{"fibers":[[[0.472,0.328],[0.466,0.334],[0.466,0.338],[0.447,0.356],[0.45,0.356],[0.428,0.366],[0.409,0.369],[0.391,0.362],[0.372,0.359],[0.353,0.359],[0.334,0.362],[0.319,0.375],[0.316,0.375],[0.297,0.391],[0.297,0.394]],[[0.544,0.381],[0.534,0.384],[0.525,0.394],[0.562,0.381],[0.516,0.394],[0.519,0.391],[0.581,0.388],[0.497,0.406],[0.497,0.412],[0.588,0.394],[0.6,0.394],[0.484,0.425],[0.481,0.431],[0.619,0.397],[0.466,0.45],[0.469,0.45],[0.634,0.391],[0.637,0.391],[0.637,0.394],[0.447,0.459],[0.447,0.469],[0.45,0.469],[0.487,0.469],[0.656,0.381],[0.428,0.472],[0.506,0.478],[0.416,0.463],[0.516,0.487],[0.409,0.469],[0.406,0.459],[0.525,0.491],[0.525,0.506],[0.391,0.456],[0.522,0.509],[0.544,0.5],[0.544,0.516],[0.384,0.447],[0.381,0.469],[0.506,0.525],[0.525,0.525],[0.544,0.525],[0.372,0.472],[0.503,0.522],[0.503,0.525],[0.562,0.5],[0.562,0.525],[0.487,0.544],[0.572,0.544],[0.353,0.484],[0.353,0.487],[0.484,0.522],[0.484,0.547],[0.581,0.494],[0.581,0.528],[0.581,0.544],[0.472,0.562],[0.334,0.506],[0.338,0.506],[0.466,0.516],[0.466,0.562],[0.487,0.569],[0.6,0.484],[0.6,0.531],[0.6,0.547],[0.463,0.581],[0.469,0.581],[0.322,0.525],[0.338,0.528],[0.447,0.509],[0.447,0.566],[0.506,0.581],[0.616,0.466],[0.619,0.466],[0.619,0.469],[0.619,0.537],[0.619,0.544],[0.312,0.528],[0.447,0.6],[0.45,0.6],[0.309,0.544],[0.3,0.522],[0.356,0.528],[0.428,0.506],[0.428,0.575],[0.522,0.6],[0.525,0.6],[0.631,0.447],[0.637,0.541],[0.637,0.55],[0.294,0.519],[0.297,0.525],[0.637,0.444],[0.422,0.581],[0.428,0.613],[0.428,0.619],[0.291,0.559],[0.372,0.522],[0.375,0.522],[0.375,0.525],[0.409,0.509],[0.409,0.597],[0.541,0.619],[0.544,0.619],[0.653,0.562],[0.275,0.509],[0.656,0.431],[0.409,0.6],[0.656,0.562],[0.409,0.622],[0.266,0.503],[0.666,0.428],[0.562,0.628],[0.256,0.5],[0.675,0.428],[0.675,0.572],[0.388,0.625],[0.688,0.431],[0.694,0.431],[0.375,0.637],[0.694,0.575],[0.369,0.628],[0.369,0.637],[0.581,0.631],[0.713,0.441],[0.713,0.572],[0.35,0.622],[0.353,0.644],[0.722,0.45],[0.731,0.453],[0.731,0.562],[0.734,0.559],[0.331,0.619],[0.328,0.616],[0.728,0.55],[0.75,0.459],[0.75,0.544],[0.75,0.541],[0.312,0.616],[0.316,0.619],[0.709,0.534],[0.709,0.544],[0.713,0.541],[0.769,0.459],[0.747,0.525],[0.769,0.541],[0.769,0.544],[0.741,0.522],[0.75,0.522],[0.294,0.616],[0.294,0.619],[0.719,0.522],[0.787,0.541],[0.787,0.456],[0.275,0.619],[0.794,0.544],[0.803,0.447],[0.806,0.544],[0.806,0.447],[0.806,0.45],[0.256,0.628],[0.247,0.637],[0.825,0.55],[0.237,0.641],[0.225,0.656],[0.844,0.559],[0.847,0.562],[0.219,0.659],[0.863,0.562],[0.866,0.559],[0.203,0.672],[0.881,0.556]],[[0.709,0.641],[0.713,0.641],[0.691,0.644],[0.731,0.647],[0.672,0.65],[0.672,0.656],[0.75,0.653],[0.75,0.656],[0.653,0.666],[0.644,0.675],[0.769,0.656],[0.634,0.681],[0.787,0.656],[0.616,0.688],[0.597,0.684],[0.578,0.684]]]}};
  const lab = {
    ch: null, focus: 12, found: [], bonus: null,
    reset(ch) { this.ch = ch; this.focus = 12; this.found = []; this.bonus = null; },
    total(ch) { const d = LAB[ch]; return d.spots ? d.spots.length : d.fibers.length; },
    mount(m) {
      const stg = document.querySelector('.mstage.lab'); if (!stg || !LAB[m.ch]) return;
      if (this.ch !== m.ch) this.reset(m.ch);
      const img = stg.querySelector('img'), rng = document.getElementById('labFocus'), st = document.getElementById('labState'), msg = document.getElementById('labMsg');
      const g = T.mus.labGame, N = this.total(m.ch), FOCUS = 64, d = LAB[m.ch];
      const mk = document.createElement('div'); mk.className = 'labmk'; stg.appendChild(mk);
      const sharp = () => Math.abs(this.focus - FOCUS) <= 5;
      const say = (t, cls) => { if (!msg) return; msg.textContent = t; msg.className = 'mmsg labmsg ' + (cls || ''); void msg.offsetWidth; msg.classList.add('pop'); };
      const ring = (x, y, r, cls) => { const e = document.createElement('i'); e.className = 'labring ' + (cls || ''); e.style.cssText = `left:${(x * 100).toFixed(1)}%;top:${(y * 100).toFixed(1)}%;width:${(r * 200).toFixed(1)}%;height:${(r * 200).toFixed(1)}%`; mk.appendChild(e); };
      const paint = () => {
        const b = Math.min(9, Math.abs(this.focus - FOCUS) / 5.5);
        img.style.filter = b < .9 ? 'none' : `blur(${b.toFixed(1)}px)`;
        stg.classList.toggle('sharp', sharp()); stg.classList.toggle('alldone', this.found.length >= N);
        if (st) st.textContent = sharp() ? g.count.replace('{n}', this.found.length).replace('{m}', N).replace('{u}', g.unit[m.ch]) : g.blurry;
      };
      this.found.forEach(f => ring(f.x, f.y, f.r, 'old'));
      if (this.bonus) ring(this.bonus.x, this.bonus.y, .05, 'bonus old');
      if (rng) { rng.value = this.focus; rng.addEventListener('input', () => { const was = sharp(); this.focus = +rng.value; paint(); if (!was && sharp() && !this.found.length) say(g.sharp, 'ok'); }); }
      stg.addEventListener('click', e => {
        const r = img.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
        if (Math.hypot(x - .5, y - .5) > .5) return; // 圓形視野外面
        if (!sharp()) { say(g.needFocus, 'warn'); return; }
        let hit = -1, hx = x, hy = y, hr = .045;
        if (d.spots) d.spots.forEach(([sx, sy, sr], i) => { if (hit < 0 && Math.hypot(x - sx, y - sy) < sr) { hit = i; hx = sx; hy = sy; hr = sr; } });
        else d.fibers.forEach((pts, i) => { if (hit < 0 && pts.some(([px, py]) => Math.hypot(x - px, y - py) < .03)) hit = i; });
        if (hit >= 0) {
          if (this.found.some(f => f.i === hit)) say(g.again);
          else {
            this.found.push({ i: hit, x: hx, y: hy, r: hr }); ring(hx, hy, hr);
            say(this.found.length >= N ? g.done : g.yes, this.found.length >= N ? 'done' : 'ok');
          }
        } else if (d.bonus && d.bonus.some(([px, py]) => Math.hypot(x - px, y - py) < .025)) {
          if (!this.bonus) { this.bonus = { x, y }; ring(x, y, .05, 'bonus'); }
          say(g.bonus, 'ok');
        } else {
          const e2 = document.createElement('i'); e2.className = 'labmiss'; e2.textContent = '✕'; e2.style.cssText = `left:${(x * 100).toFixed(1)}%;top:${(y * 100).toFixed(1)}%`;
          mk.appendChild(e2); setTimeout(() => e2.remove(), 900); say(g.miss, 'warn');
        }
        paint();
      });
      paint();
    }
  };

  window.MFX = { tank, frag, lab, RHO_W };
})();
