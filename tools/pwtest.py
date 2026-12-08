"""瀏覽器實測：評審版（含開場、第 1 回合提示）或完整版（含開場），真人用點的出牌拿牌、電腦對手、事件、結局、E／R 鍵、自動示範。
SKIPINTRO=1：開場直接按「跳過」（提示就從第 1 步開始）；不設：一句一句點完開場（提示從第 3 步開始）。
用法：在遊戲資料夾開 python3 -m http.server 8792，然後
  CHROME=/usr/bin/google-chrome MODE=judge python3 tools/pwtest.py
  CHROME=/usr/bin/google-chrome MODE=full N=4 python3 tools/pwtest.py
"""
import os, json, time
from playwright.sync_api import sync_playwright

URL = os.environ.get('URL', 'http://127.0.0.1:8792/index.html')
OUT = os.environ.get('OUT', '/tmp/v5/shots')
MODE = os.environ.get('MODE', 'judge')
W, H = int(os.environ.get('W', 1366)), int(os.environ.get('H', 768))
SHOTS = os.environ.get('SHOTS', '1') == '1'
TAG = os.environ.get('TAG', MODE)
os.makedirs(OUT, exist_ok=True)
errs, problems = [], []

def shot(page, name):
    if SHOTS: page.screenshot(path=f'{OUT}/{TAG}_{name}.png')

def pass_intro(page, skip=False):
    # v3.0 開場：一句一句點下去，最後一格按「出發」；skip 就直接按「跳過」
    n = 0
    for _ in range(80):
        if page.evaluate('() => S.screen') != 'intro': break
        n += 1
        if n == 2: shot(page, '01b_開場')
        if skip: page.click('[data-a=opSkip]')
        elif page.query_selector('#opGo.on'): shot(page, '01c_開場最後一格'); page.click('#opGo')
        else: page.keyboard.press('ArrowRight')
        page.wait_for_timeout(160)
    page.wait_for_timeout(1400)  # 開局的拉遠動畫
    return n

def state(page):
    return page.evaluate("""() => { const g = S.g; if (!g) return { screen: S.screen }; const p = g.players[g.turn];
      return { phase: g.phase, bot: p.bot, anim: S.anim, modal: !!document.querySelector('.news'), screen: S.screen, round: g.round, turn: g.turn,
        coach: S.coach, sel: !!S.sel, needT: !!(S.sel && S.sel.needT), tgt: S.sel ? S.sel.target : null }; }""")

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'), args=['--no-sandbox'])
    page = b.new_page(viewport={'width': W, 'height': H})
    page.on('pageerror', lambda e: errs.append('pageerror: ' + str(e) + ' | ' + (e.stack or '')[:600]))
    page.on('console', lambda m: errs.append('console: ' + m.text) if m.type == 'error' and '404' not in m.text and 'Failed to load resource' not in m.text else None)
    page.goto(URL); page.wait_for_timeout(1200)
    page.evaluate('document.fonts.ready')
    page.wait_for_timeout(300)
    font = page.evaluate("() => document.fonts.check('16px WenKai') && [...document.fonts].some(f => f.family.replace(/\"/g,'') === 'WenKai' && f.status === 'loaded')")
    print('font WenKai loaded:', font)
    if not font: problems.append('font not loaded')
    shot(page, '01_首頁')
    if MODE == 'judge':
        page.click('[data-a=judge]'); page.wait_for_timeout(300)
        skip = os.environ.get('SKIPINTRO') == '1'
        if pass_intro(page, skip) == 0: problems.append('judge intro did not play')
        coach_seen = []
        for step in range(8):
            st = state(page)
            coach_seen.append(st['coach'])
            if st['coach'] == 1: shot(page, '02_提示1'); page.click('[data-a=coachNext]'); page.wait_for_timeout(300)
            elif st['coach'] == 2: shot(page, '03_提示2'); page.click('[data-a=coachNext]'); page.wait_for_timeout(300)
            elif st['coach'] == 3: shot(page, '04_提示3'); page.click('.hand .card[data-k=sun]'); page.wait_for_timeout(400)
            elif st['coach'] == 4:
                shot(page, '05_提示4_預覽')
                pv = page.evaluate("() => [S.sel.pv.me.pos, S.sel.pv.me.size]")
                page.click('#btnPlay'); page.wait_for_timeout(50)
                real = page.evaluate("() => [S.g.players[0].pos, S.g.players[0].size]")
                if pv != real: problems.append(f'coach preview {pv} != {real}')
                page.wait_for_timeout(2200)
            elif st['coach'] == 5: shot(page, '06_提示5_拿牌'); page.click('.mkt .card[data-a=take]', force=True); page.wait_for_timeout(400)
            elif st['coach'] == 0 and 5 in coach_seen: break
            else: page.wait_for_timeout(300)
        print('coach steps seen', coach_seen)
        want = [1, 2, 3, 4, 5, 0] if skip else [3, 4, 5, 0]
        if coach_seen[:len(want)] != want: problems.append('coach steps ' + str(coach_seen))
    else:
        page.click('[data-a=setup]'); page.wait_for_timeout(400)
        n = os.environ.get('N', '4')
        page.click(f"[data-a=count][data-n='{n}']"); page.wait_for_timeout(200)
        if os.environ.get('HUMANS') == '2': page.click("[data-a=seatBot][data-s='1'][data-v='0']"); page.wait_for_timeout(200)
        shot(page, '02_選角')
        page.click('[data-a=start]'); page.wait_for_timeout(300)
        if pass_intro(page, os.environ.get('SKIPINTRO') == '1') == 0: problems.append('full intro did not play')
    shot(page, '08_開局')
    plays = takes = events = targets = early = 0
    t0 = time.time(); fastAfter = int(os.environ.get('FASTAFTER', 2))
    taken = set()
    while time.time() - t0 < 300:
        st = state(page)
        if st.get('screen') == 'end': break
        if st['modal']:
            events += 1
            if page.query_selector('.news.early'): early += 1
            if 'ev' not in taken: page.wait_for_timeout(700); shot(page, '09_事件報紙'); taken.add('ev')
            if early == 1 and 'early' not in taken: shot(page, '10_放大鏡格提早'); taken.add('early')
            page.evaluate("() => { const b = document.querySelector('.news [data-a=evOk]'); if (b) b.click(); }"); page.wait_for_timeout(150); continue
        if st['bot'] or st['anim']:
            page.wait_for_timeout(120); continue
        if st['phase'] == 'play':
            if plays >= fastAfter: page.evaluate('S.fast = true')
            cards = page.query_selector_all('.hand .card[data-a=card]')
            idx = None
            for i, c in enumerate(cards):
                if 'off' not in c.get_attribute('class'): idx = i; break
            pref = page.evaluate("() => { const p = E.cur(S.g); return p.hand.findIndex(k => E.needsTarget(k) && E.canPlay(S.g,p,k)); }")
            if pref >= 0 and targets < 2: idx = pref
            best = page.evaluate("() => { const a = BOT.bestPlay(S.g, 'smart'); return a && !a.drift && !a.target ? a.i : -1; }")
            if best >= 0 and plays % 2 == 1: idx = best
            if idx is None: idx = 0
            cards[idx].click(); page.wait_for_timeout(200)
            st = state(page)
            if st['needT'] and st['tgt'] is None:
                page.click('.pchip.tgt', force=True); page.wait_for_timeout(150); targets += 1
            if 'preview' not in taken and st['sel']: shot(page, '11_選牌預覽'); taken.add('preview')
            btn = page.query_selector('[data-a=doPlay]:not([disabled])') or page.query_selector('[data-a=doDrift]')
            if btn is None: problems.append('no play button'); shot(page, 'debug_nobtn'); break
            pv = page.evaluate("() => S.sel && S.sel.pv ? [S.sel.pv.me.pos, S.sel.pv.me.size, S.sel.pv.me.farm] : null")
            drift = btn.get_attribute('data-a') == 'doDrift'
            who = page.evaluate('S.g.turn')
            btn.click(); plays += 1
            real = page.evaluate(f"() => [S.g.players[{who}].pos, S.g.players[{who}].size, S.g.players[{who}].farm]")
            if pv and not drift and pv != real: problems.append(f'preview {pv} != actual {real}')
            page.wait_for_timeout(100)
            continue
        if st['phase'] == 'take':
            if 'take' not in taken: shot(page, '12_拿牌'); taken.add('take')
            page.evaluate("() => { const b = document.querySelector('.mkt.taking .card[data-a=take]'); if (b) b.click(); }"); takes += 1
            page.wait_for_timeout(120); continue
        page.wait_for_timeout(120)
    page.wait_for_timeout(4500)
    res = page.evaluate("() => ({ screen: S.screen, winners: S.g.winners, capped: S.g.capped, round: S.g.round, players: S.g.players.map(p => [p.char, p.pos, p.size, p.harms.join('/')]) })")
    print('result', json.dumps(res, ensure_ascii=False))
    print('plays', plays, 'takes', takes, 'events', events, 'early', early, 'targets', targets)
    if res['screen'] != 'end': problems.append('did not reach the ending')
    shot(page, '13_結局')
    page.click('[data-a=journey]'); page.wait_for_timeout(400); shot(page, '14_這一局的科學')
    page.click('.journey [data-a=lensClose]'); page.wait_for_timeout(200)
    # R 重來、點格子放大鏡、E 直接結局
    page.keyboard.press('r'); page.wait_for_timeout(900)
    st = state(page)
    if st['screen'] != 'game': problems.append('R did not restart')
    if MODE == 'judge': page.click('[data-a=coachSkip]'); page.wait_for_timeout(200)
    page.click('#sp-beach', force=True); page.wait_for_timeout(400); shot(page, '15_放大鏡')
    page.click('.lensbox [data-a=lensClose]'); page.wait_for_timeout(200)
    page.keyboard.press('e'); page.wait_for_timeout(1500)
    st = page.evaluate("() => ({ screen: S.screen, capped: S.g.capped })")
    if st['screen'] != 'end' or not st['capped']: problems.append('E did not end the game ' + json.dumps(st))
    shot(page, '16_按E結局')
    # 自動示範：首頁閒置
    page.click('[data-a=home]'); page.wait_for_timeout(400)
    page.evaluate('S.fast = false; S.last = Date.now() - 50000'); page.wait_for_timeout(2600)
    st = page.evaluate("() => ({ screen: S.screen, demo: S.demo })")
    if not st['demo']: problems.append('demo did not start ' + json.dumps(st))
    page.wait_for_timeout(2500); shot(page, '17_自動示範')
    page.mouse.click(700, 400); page.wait_for_timeout(700)
    st = page.evaluate("() => ({ screen: S.screen, demo: S.demo })")
    if st['screen'] != 'title' or st['demo']: problems.append('click did not stop the demo ' + json.dumps(st))
    print('errors', len(errs)); [print(' ', e) for e in errs[:10]]
    print('problems', len(problems)); [print(' ', p) for p in problems[:10]]
    b.close()
