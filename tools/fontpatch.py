"""補字工具：找出遊戲文字裡、主字型子集（wenkai-regular/medium.woff2）沒有的字，
從同版本完整字型切出補字檔 fonts/wenkai-add-*.woff，並更新 css/style.css 的 unicode-range。
用法：python3 -I fontpatch.py <遊戲資料夾> <完整字型 TTF 資料夾>
需要：Playwright＋Chrome（用瀏覽器實際畫字判斷有沒有）、fontTools（pyftsubset）。"""
import sys, os, re, json, subprocess
from playwright.sync_api import sync_playwright

game, ttf = sys.argv[1], sys.argv[2]
fonts = os.path.join(game, 'fonts')

# 1. 收集遊戲裡出現的字（JS 與 HTML）
text = ''
for d in ('js',):
    for f in sorted(os.listdir(os.path.join(game, d))):
        if f.endswith('.js'):
            src = open(os.path.join(game, d, f), encoding='utf-8').read()
            src = re.sub(r'/\*[\s\S]*?\*/', '', src)                     # 區塊註解
            src = re.sub(r'(?m)(^|[^:\'"])//[^\n]*', r'\1', src)          # 行註解（網址的 // 不算）
            text += src
text += open(os.path.join(game, 'index.html'), encoding='utf-8').read()
chars = sorted(set(c for c in text if ord(c) > 0x2000 and not c.isspace()))
print('遊戲用到的非 ASCII 字：', len(chars))

# 2. 用 Chrome 判斷主子集缺哪些字
html = f'''<!doctype html><meta charset=utf-8><style>
@font-face{{font-family:WKR;src:url("file://{fonts}/wenkai-regular.woff2")}}
@font-face{{font-family:WKM;src:url("file://{fonts}/wenkai-medium.woff2")}}</style><body>x</body>'''
tmp = '/tmp/fontpatch_probe.html'
open(tmp, 'w', encoding='utf-8').write(html)
js = '''async (chars) => {
  const s = chars.join(''); await document.fonts.load('40px WKR', s); await document.fonts.load('40px WKM', s);
  const c = document.createElement('canvas'); c.width = 56; c.height = 56; const x = c.getContext('2d', { willReadFrequently: true });
  const img = (f, ch) => { x.clearRect(0, 0, 56, 56); x.font = f; x.fillText(ch, 4, 42); return x.getImageData(0, 0, 56, 56).data.join(','); };
  const miss = { WKR: [], WKM: [] };
  for (const ch of chars) for (const f of ['WKR', 'WKM'])
    if (img(`40px ${f}, serif`, ch) === img('40px serif', ch) && img(`40px ${f}, sans-serif`, ch) === img('40px sans-serif', ch)) miss[f].push(ch);
  return miss;
}'''
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page(); pg.goto('file://' + tmp); pg.wait_for_timeout(400)
    miss = pg.evaluate(js, chars); b.close()

css_path = os.path.join(game, 'css', 'style.css')
css = open(css_path, encoding='utf-8').read()
for face, src, out, weight in (('WKR', 'LXGWWenKaiTC-Regular.ttf', 'wenkai-add-regular.woff', 400),
                               ('WKM', 'LXGWWenKaiTC-Medium.ttf', 'wenkai-add-medium.woff', 700)):
    m = sorted(set(miss[face]), key=ord)
    print(face, '缺', len(m), '字：', ''.join(m))
    if not m:
        continue
    uni = ','.join('U+%04X' % ord(c) for c in m)
    subprocess.run(['pyftsubset', os.path.join(ttf, src), '--unicodes=' + uni, '--flavor=woff',
                    '--output-file=' + os.path.join(fonts, out)], check=True, capture_output=True)
    rng = ', '.join('U+%04X' % ord(c) for c in m)
    pat = re.compile(r'(@font-face \{ font-family: "WenKai"; src: url\("\.\./fonts/' + re.escape(out) + r'"\) format\("woff"\); font-weight: ' + str(weight) + r'; font-display: swap; unicode-range: )[^;]*(; \})')
    css, n = pat.subn(lambda mm: mm.group(1) + rng + mm.group(2), css)
    if n != 1:
        raise SystemExit('找不到 ' + out + ' 的 @font-face，請先手動加一條')
    print('  →', out, os.path.getsize(os.path.join(fonts, out)), 'bytes')
open(css_path, 'w', encoding='utf-8').write(css)
print('完成')
