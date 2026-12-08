/* 《塑界崛起》塑膠標本館：標本（4 件 × 3 個樣子）＋一生（8 站）。
   只讀 window.S、T.mus 和 ui.js 給的小工具（window.UIH），不碰規則。 */
(function () {
  'use strict';
  const H = () => window.UIH;
  const M = () => T.mus;
  const CH = ['bottle', 'straw', 'tire', 'fleece'];
  const STATES = ['whole', 'frag', 'micro'];
  const MATS = ['float', 'additive', 'sorb', 'found'];
  const NUM = ['①', '②', '③', '④'];
  // 地圖上的格子 → 一生的第幾站
  const STATION = { home: 0, truck: 1, road: 1, drain: 2, plant: 2, farm: 2, river: 3, net: 3, mouth: 3, beach: 4, surface: 4,
    dust: 5, cloud: 5, rain: 5, current: 6, deep: 6, plankton: 6, fish: 6, bigfish: 6, table: 6 };
  const KEY = 'shujie_mus_v1';
  // v2.6 碎片計數器：完整、碎片、微粒大約幾件（示意）；微粒再弄一次 ×10，第 4 次以後「多到數不清」
  // v3.5 寶特瓶、吸管照質量估量級（瓶約 15 公克、厚約 0.25 毫米；吸管約 1 公克）：2 公分碎片約一百片、1 毫米碎屑約四萬顆。
  // 輪胎屑、刷毛外套的「完整」是一段胎面、一件外套，不是全部磨掉，維持示意數字。
  const COUNT = { bottle: [1, 100, 40000], straw: [1, 7, 5000], tire: [1, 40, 4000], fleece: [1, 30, 100000] };
  function countOf(m) { const lv = STATES.indexOf(m.st), x = m.extra || 0; return lv < 2 ? COUNT[m.ch][lv] : x >= 4 ? Infinity : COUNT[m.ch][2] * Math.pow(10, x); }
  const fmtN = n => (n === Infinity ? M().frag.many : Math.round(n).toLocaleString('en-US'));
  function countHTML(m) {
    const f = M().frag, c = countOf(m), u = c === Infinity ? '' : f.units[m.ch][STATES.indexOf(m.st)];
    return `<div class="fcount" id="fcCard" style="--c:${H().COL[m.ch]}"><span class="fch">${f.head}<small>${f.note}</small></span><b><span id="fcN">${fmtN(c)}</span><em id="fcU">${u}</em></b><span class="fcm"><span class="fml">${f.mass}</span><span class="fms">${f.massShort}</span><i><s></s></i>${f.same}</span></div><canvas class="fcfx" id="fcFx"></canvas>`;
  }
  const stateOfSize = n => (n >= 4 ? 'whole' : n === 3 ? 'frag' : 'micro');
  const img = n => `img/${n}.webp`;
  const TP = { eye: 'M-16,0 Q0,-14 16,0 Q0,14 -16,0 Z M-5,0 a5,5 0 1,0 10,0 a5,5 0 1,0 -10,0', lens: 'M-4,-4 m-9,0 a9,9 0 1,0 18,0 a9,9 0 1,0 -18,0 M3,3 L13,13', lab: 'M-7,-16 H7 M-4,-16 V-3 L-13,14 H13 L4,-3 V-16 M-9,6 H9' };
  const TOOLI = k => `<svg class="ico" viewBox="-20 -20 40 40" width="18" height="18"><path d="${TP[k]}" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

  function st() {
    const S = window.S;
    if (!S.mus) S.mus = { tab: 'spec', ch: 'bottle', st: 'whole', tool: 'eye', note: 0, cut: false, mat: 'float', msg: '', life: 0, from: 'title', fx: '', tank: false, algae: false };
    return S.mus;
  }
  // 收集：玩過的角色、到過的最小體積（存在瀏覽器裡）
  function seen() { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { return {}; } }
  function record(players) {
    try {
      const s = seen();
      for (const p of players) s[p.char] = Math.min(s[p.char] || 9, p.size);
      localStorage.setItem(KEY, JSON.stringify(s));
    } catch (e) { /* 無痕模式之類，不存也沒關係 */ }
  }

  // ---------- 標本 ----------
  function rulerHTML(m) {
    const t = M(), sp = t.spec[m.ch], col = H().COL[m.ch];
    const x = mm => ((Math.log10(mm) + 2) / 5 * 100).toFixed(1);
    const ticks = t.ticks.map(([mm, l], i) => `<i class="tk ${i === 0 ? 'first' : i === t.ticks.length - 1 ? 'last' : ''}" style="left:${x(mm)}%"><b>${l}</b></i>`).join('');
    const refs = t.refs.map(r => `<span class="rf ${r.row ? 'lo' : ''}" style="left:${x(r.mm)}%">${r.n}</span>`).join('');
    const marks = sp.size.map(([mm, l], i) => `<span class="sm ${STATES[i] === m.st ? 'on' : ''}" style="left:${x(mm)}%;--c:${col}" data-a="musState" data-s="${STATES[i]}" title="${l}"><i></i></span>`).join('');
    const cur = sp.size[STATES.indexOf(m.st)];
    const cx = +x(cur[0]), align = cx < 25 ? 'l' : cx > 75 ? 'r' : '';
    return `<div class="ruler"><div class="rline"></div><i class="rmicro" style="width:${x(5)}%"></i><i class="r5" style="left:${x(5)}%"></i><b class="r5l">${t.micro5}</b>${ticks}${refs}${marks}<span class="smlab ${align}" style="left:${cx}%;--c:${col}">${T.chars[m.ch].name}・${t.stateName[m.st]}：${cur[1]}</span></div>`;
  }
  // v2.5 海水水槽：canvas 畫水和塑膠（mus-fx.js），旁邊是密度尺
  function tankHTML() {
    const t = M().tank, water = ((window.MFX ? MFX.RHO_W : 1.025) - 0.2) / 1.4 * 100;
    return `<div class="mstage tank"><div class="tankbox"><canvas id="tankCv" aria-label="${t.head}"></canvas><span class="tstir">${t.stir}</span></div>
      <div class="dscale"><b class="dsh">${t.scaleHead}</b><span class="dsz">${t.up}</span><div class="dsbar"><i class="dsw" style="top:${water.toFixed(1)}%"><em>${t.water}</em></i><div class="dsmarks" id="dsMarks"></div></div><span class="dsz">${t.down}</span></div></div>`;
  }
  function stageHTML(m) {
    const t = M(), name = `spec_${m.ch}_${m.st}`;
    if (m.tank && window.MFX) return tankHTML();
    if (m.cut) return `<div class="mstage cut"><img src="${img('tech_' + m.ch)}" alt=""></div>`;
    if (m.tool === 'lab') return `<div class="mstage lab"><img src="${img('mic_' + m.ch)}" alt="" onerror="this.onerror=null;this.src='${img('mic_view')}'"></div>`;
    const tiny = m.tool === 'eye' && m.st === 'micro';
    const notes = tiny ? '' : t.spec[m.ch].notes[m.st].map(([x, y], i) => `<button class="mk ${m.note === i ? 'on' : ''}" style="left:${x}%;top:${y}%" data-a="musNote" data-n="${i}">${i + 1}</button>`).join('');
    const lens = m.tool === 'lens' ? `<div class="mlens" style="background-image:url(${img(name)})"></div>` : '';
    return `<div class="mstage ${tiny ? 'tiny' : ''} ${m.tool === 'lens' ? 'lensing' : ''} ${m.fx}"><img src="${img(name)}" alt="" draggable="false">${notes}${lens}${countHTML(m)}</div>`;
  }
  function notesHTML(m) {
    const t = M(), sp = t.spec[m.ch];
    if (m.tank && window.MFX) {
      const k = t.tank, cut = MFX.tank.cut;
      return `<div class="tankbar"><button class="btn" data-a="musTankCut">${cut ? k.whole : k.cut[m.ch]}</button><button class="btn algae ${m.algae ? 'ink' : ''}" data-a="musTankAlgae">${m.algae ? k.algaeOn : k.algaeOff}</button><button class="btn" data-a="musTankDrop">${k.drop}</button><button class="btn ghost" data-a="musTankClose">${k.close}</button></div>
        <p class="mmsg tankair" id="tankHint" hidden>${k.airHint}</p>
        <p class="mcap">${H().iconHTML('lens', 20)}<span>${m.algae ? k.algaeText : sp.float}</span></p>
        <p class="lgame tankgame"><b>${t.game}</b>${k.game}</p>`;
    }
    if (m.cut) return `<p class="mcap">${t.cutHead}</p>`;
    if (m.tool === 'lab') {
      const g = t.labGame;
      return `<div class="labbar"><label class="labf"><span>${g.focus}</span><input type="range" id="labFocus" min="0" max="100" step="1" aria-label="${g.focus}"></label><b id="labState"></b></div>
        <p class="mmsg labmsg" id="labMsg">${g.start}</p><p class="mcap">${H().iconHTML('lens', 20)}${t.lab}</p>`;
    }
    const ns = sp.notes[m.st].map(([, , h, p], i) => [h, p]);
    const g = m.st === 'whole' ? `${T.chars[m.ch].skill}` : t.gameState[m.st];
    ns.push([t.game, g]);
    const eye = m.tool === 'eye' && m.st === 'micro' ? `<p class="mcap">${t.eyeMicro}</p>` : '';
    return eye + `<ol class="mnotes">${ns.map(([h, p], i) => `<li class="${m.note === i ? 'on' : ''} ${i === 3 ? 'gm' : ''}" data-a="musNote" data-n="${i}"><span class="n">${NUM[i]}</span><div><b>${h}</b><span>${p}</span></div></li>`).join('')}</ol>`;
  }
  function specHTML(m) {
    const t = M(), sp = t.spec[m.ch], u = H(), s = seen();
    const starts = { bottle: 5, straw: 4, tire: 3, fleece: 3 };
    const left = `<aside class="mL">
      <h2>${T.chars[m.ch].name}</h2><p class="mk2">${sp.mat}・${sp.kind.split('：')[0]}</p>
      <p class="intro">${sp.intro}</p>
      <h4>${t.pick}</h4>
      <div class="mpick">${CH.map(c => `<button class="${c === m.ch ? 'on' : ''}" data-a="musCh" data-c="${c}" style="--c:${u.COL[c]}">${u.chipSVG(c, 34, 5)}<b>${T.chars[c].name}</b>${s[c] ? `<i class="badge">${t.played}</i>` : ''}</button>`).join('')}</div>
      <h4>${t.size}</h4>
      <div class="mstates">${STATES.map((k, i) => {
        const reached = s[m.ch] && s[m.ch] <= [5, 3, 2][i];
        return `<button class="${k === m.st && !m.cut ? 'on' : ''}" data-a="musState" data-s="${k}"><img src="${img(`spec_${m.ch}_${k}`)}" alt=""><b>${t.stateName[k]}</b><small>${t.stateSize[k]}</small>${reached ? `<i class="badge">${t.reached}</i>` : ''}</button>`;
      }).join('')}</div>
      <h4>${t.act}</h4>
      <div class="macts">
        <button class="btn" data-a="musAct" data-i="0">${sp.acts[0]}</button>
        <button class="btn" data-a="musAct" data-i="1">${sp.acts[1]}</button>
        <button class="btn ${m.tank ? 'ink' : ''}" data-a="musFloat">丟進水裡</button>
        <button class="btn ${m.cut ? 'ink' : ''}" data-a="musCut">切開看</button>
      </div>
      <h4>${t.card}</h4>
      <table class="mcard"><tr><th>${t.rows.mat}</th><td>${sp.mat}</td></tr><tr><th>${t.rows.kind}</th><td>${sp.kind}</td></tr><tr><th>${t.rows.start}</th><td>${starts[m.ch]}</td></tr><tr><th>${t.rows.skill}</th><td>${T.chars[m.ch].skill}</td></tr></table>
    </aside>`;
    const center = `<main class="mC">
      <div class="mtools">${['eye', 'lens', 'lab'].map(k => `<button class="tg ${m.tool === k && !m.cut ? 'on' : ''}" data-a="musTool" data-t="${k}" title="${t.toolTip[k]}">${TOOLI(k)}${t.tools[k]}</button>`).join('')}</div>
      ${stageHTML(m)}
      ${m.msg ? `<p class="mmsg" key="${Date.now()}">${m.msg}</p>` : ''}
      ${notesHTML(m)}
    </main>`;
    const mt = m.mat === 'float' ? sp.float : t.matText[m.mat];
    const right = `<aside class="mR"><div class="mscale">
      <h4>${t.scaleHead}</h4>
      <img class="srefs" src="${img('scale_refs')}" alt="">
      ${rulerHTML(m)}
      <p class="snote">${t.scaleNote}</p></div><div class="mmat">
      <h4>${t.matHead}</h4>
      <div class="mmats">${MATS.map(k => `<button class="${m.mat === k ? 'on' : ''} ${m.fx === 'float' && k === 'float' ? 'flash' : ''}" data-a="musMat" data-k="${k}"><img src="${img('det_' + k)}" alt=""><b>${t.mats[k]}</b></button>`).join('')}</div>
      <p class="mtext"><b>${t.mats[m.mat]}</b>${mt}</p>
    </div></aside>`;
    return `<div class="mus-grid">${left}${center}${right}</div>`;
  }

  // ---------- 一生 ----------
  function lifeHTML(m) {
    const t = M().life, s = t.st[m.life], u = H();
    const steps = t.st.map((x, i) => `<button class="${i === m.life ? 'on' : ''} ${i < m.life ? 'past' : ''}" data-a="musLife" data-i="${i}"><i>${i + 1}</i><b>${x.name}</b></button>`).join('');
    const main = s.imgs[0], rest = s.imgs.slice(1);
    return `<div class="life">
      <nav class="lsteps">${steps}</nav>
      <div class="lbody">
        <div class="limg"><img src="${img(main)}" alt="">${rest.length ? `<div class="lthumbs">${rest.map(n => `<img src="${img(n)}" alt="">`).join('')}</div>` : ''}</div>
        <div class="ltxt">
          <span class="lzone">${t.zone}：${s.zone}</span>
          <h2><small>${m.life + 1}</small>${s.name}</h2>
          <ol class="mnotes">${s.pts.map((p, i) => `<li><span class="n">${NUM[i]}</span><div><span>${p}</span></div></li>`).join('')}</ol>
          <p class="lbox">${u.iconHTML('lens', 22)}<span>${s.box}</span></p>
          <p class="lgame"><b>${M().game}</b>${s.game}</p>
          <div class="btns"><button class="btn" data-a="musLife" data-i="${Math.max(0, m.life - 1)}" ${m.life === 0 ? 'disabled' : ''}>← ${t.prev}</button><button class="btn ink" data-a="musLife" data-i="${Math.min(t.st.length - 1, m.life + 1)}" ${m.life === t.st.length - 1 ? 'disabled' : ''}>${t.next} →</button></div>
        </div>
      </div>
    </div>`;
  }

  function html() {
    const m = st(), t = M();
    const back = t.back[m.from] || t.back.title;
    return `<div class="mus-scr">
      <header class="mus-top">
        <div class="mt"><h1>${H().iconHTML('lens', 34)}${t.name}</h1><p>${t.sub}</p></div>
        <div class="mtabs">${['spec', 'life'].map(k => `<button class="tg ${m.tab === k ? 'on' : ''}" data-a="musTab" data-t="${k}">${t.tabs[k]}</button>`).join('')}</div>
        <button class="btn" data-a="musBack">${back}</button>
      </header>
      ${m.guide && m.tab === 'life' ? `<div class="mguide">${H().iconHTML('lens', 20)}<span>${t.guideNext}</span><button class="btn ink" data-a="musTab" data-t="spec">${t.guideNextGo}</button></div>` : ''}
      ${m.tab === 'spec' ? specHTML(m) : lifeHTML(m)}
    </div>`;
  }

  // ---------- 操作 ----------
  function redraw() { window.__render(); }
  function click(a, el) {
    const m = st(), sp = M().spec[m.ch];
    m.fx = '';
    switch (a) {
      case 'musTab': m.tab = el.dataset.t; m.tank = false; if (m.tab === 'spec') m.guide = false; break;
      case 'musCh': m.ch = el.dataset.c; m.st = 'whole'; m.note = 0; m.msg = ''; m.cut = false; m.tank = false; m.algae = false; m.extra = 0; break;
      case 'musState': m.st = el.dataset.s; m.note = 0; m.msg = ''; m.cut = false; m.tank = false; m.extra = 0; break;
      case 'musTool': m.tool = el.dataset.t; m.cut = false; m.msg = ''; m.tank = false; if (m.tool === 'lab' && window.MFX) MFX.lab.reset(m.ch); break;
      case 'musNote': m.note = +el.dataset.n; break;
      case 'musMat': m.mat = el.dataset.k; break;
      case 'musAct': {
        const i = +el.dataset.i, before = countOf(m);
        m.cut = false; m.tank = false; if (m.tool === 'lab') m.tool = 'eye';
        if (m.st === 'micro') { m.extra = (m.extra || 0) + 1; m.msg = sp.actText[i] + ' ' + M().again.replace('{act}', sp.acts[i]); m.fx = 'wob'; }
        else { m.st = m.st === 'whole' ? 'frag' : 'micro'; m.extra = 0; m.msg = sp.actText[i]; m.fx = 'crack'; m.note = 0; }
        m.burst = { from: before, to: countOf(m), lvl: STATES.indexOf(m.st) + (m.extra || 0), many: M().frag.many };
        break;
      }
      case 'musFloat': m.mat = 'float'; m.msg = ''; m.fx = 'float'; m.cut = false; m.tool = 'eye'; m.algae = false;
        if (window.MFX) { m.tank = true; MFX.tank.reset(m.ch, false); } else m.msg = sp.float;
        break;
      case 'musTankCut': if (window.MFX) MFX.tank.reset(m.ch, !MFX.tank.cut); break;
      case 'musTankAlgae': m.algae = !m.algae; break;
      case 'musTankDrop': if (window.MFX) MFX.tank.reset(m.ch, MFX.tank.cut); break;
      case 'musTankClose': m.tank = false; break;
      case 'musCut': m.cut = !m.cut; m.msg = ''; m.tank = false; break;
      case 'musLife': m.life = +el.dataset.i; break;
      case 'musBack': { const S = window.S; S.screen = m.from === 'game' ? 'game' : m.from === 'end' ? 'end' : 'title'; redraw(); scrollTo(0, 0); return true; }
      default: return false;
    }
    const y = scrollY; redraw(); scrollTo(0, y); initLens(); mountFx();
    return true;
  }
  function open(o) {
    const m = st();
    Object.assign(m, { tab: 'spec', tool: 'eye', note: 0, cut: false, msg: '', fx: '', mat: 'float', tank: false, algae: false, guide: false }, o || {});
    window.S.screen = 'museum'; redraw(); scrollTo(0, 0); initLens(); mountFx();
  }
  const openSpace = (id, from) => open({ tab: 'life', life: STATION[id] != null ? STATION[id] : 0, from });
  const stationImg = id => { const s = M().life.st[STATION[id] != null ? STATION[id] : 0]; return img(s.imgs[0]); };

  // 放大鏡：跟著滑鼠或手指；一打開先停在正中間
  function placeLens(stg, x, y) {
    const ln = stg.querySelector('.mlens'); if (!ln) return;
    const r = stg.getBoundingClientRect(), k = 2.6, d = ln.offsetWidth;
    ln.style.left = (x - d / 2) + 'px'; ln.style.top = (y - d / 2) + 'px';
    ln.style.backgroundSize = (r.width * k) + 'px ' + (r.height * k) + 'px';
    ln.style.backgroundPosition = (-(x * k - d / 2)) + 'px ' + (-(y * k - d / 2)) + 'px';
  }
  function mountFx() { if (!window.MFX) return; MFX.tank.mount(); const m = st(); if (m.burst) MFX.frag.run(m, H().COL[m.ch]); if (m.tool === 'lab' && !m.cut && !m.tank) MFX.lab.mount(m); }
  function initLens() { const stg = document.querySelector('.mstage.lensing'); if (stg) { const r = stg.getBoundingClientRect(); placeLens(stg, r.width / 2, r.height * 0.55); } }
  const lensTo = e => {
    const stg = e.target.closest && e.target.closest('.mstage.lensing'); if (!stg) return;
    const r = stg.getBoundingClientRect(); placeLens(stg, e.clientX - r.left, e.clientY - r.top);
  };
  document.addEventListener('pointermove', lensTo);
  document.addEventListener('pointerdown', lensTo); // 平板：手指點一下，放大鏡就移過去

  window.MUS = { html, click, open, openSpace, stationImg, record, stateOfSize };
})();
// ui.js 先畫了首頁，那時候標本館還沒載入：補畫一次，讓「標本館」連結出現
if (window.S && window.S.screen === 'title' && window.__render) window.__render();
