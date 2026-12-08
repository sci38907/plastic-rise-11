"""《塑界崛起》繪本風標題：細鉛筆外框＋真水彩紋理填色（紋理圖內嵌，不靠外部檔）。
用法：python3 -I make_title_v3.py <紋理.jpg（灰階、已調好對比）> <輸出.svg>
字形外框來自思源黑體 Black（Noto Sans CJK TC Black），筆畫保證正確；水彩只是灌進字裡的「顏料」。"""
import sys, base64
from fontTools.ttLib import TTCollection
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen

tex_path, out = sys.argv[1], sys.argv[2]
tex = base64.b64encode(open(tex_path, 'rb').read()).decode()
font = TTCollection('/usr/share/fonts/opentype/noto/NotoSansCJK-Black.ttc').fonts[3]
gs, cmap = font.getGlyphSet(), font.getBestCmap()

TEXT = '塑界崛起'
FILL = ['#DE6F5F', '#DE6F5F', '#A2BFCC', '#A2BFCC']   # 塑界：磚紅（塑膠）／崛起：灰藍（海）
ROT = [-4, 2, -2, 3]
DY = [8, -10, 4, -6]
ADV, PAD, INK = 1000, 140, '#47433F'
LINE = 28                     # 鉛筆外框粗細（字型單位，1 字 = 1000）

defs, fills, lines = [], [], []
for i, ch in enumerate(TEXT):
    pen = SVGPathPen(gs)
    gs[cmap[ord(ch)]].draw(TransformPen(pen, (1, 0, 0, -1, 0, 880)))
    defs.append(f'<path id="g{i}" d="{pen.getCommands()}"/>')
    t = f'translate({PAD + i * ADV + 500} {500 + DY[i]}) rotate({ROT[i]}) translate(-500 -500)'
    fills.append(f'<use href="#g{i}" transform="translate(-10 12) {t}" fill="{FILL[i]}"/>')  # 套色微微錯開
    lines.append(f'<use href="#g{i}" transform="{t}"/>')

W = PAD * 2 + ADV * 3 + 1000
VY, H = -60, 1180
svg = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 {VY} {W} {H}" role="img" aria-label="{TEXT}">
<title>{TEXT}</title>
<defs>
<filter id="paint" filterUnits="userSpaceOnUse" x="0" y="{VY}" width="{W}" height="{H}" color-interpolation-filters="sRGB">
  <feTurbulence type="fractalNoise" baseFrequency="0.008" numOctaves="2" seed="4" result="n"/>
  <feDisplacementMap in="SourceGraphic" in2="n" scale="16" result="d"/>
  <feImage href="data:image/jpeg;base64,{tex}" x="0" y="{VY}" width="{W}" height="{H}" preserveAspectRatio="xMidYMid slice" result="tex"/>
  <feComposite in="d" in2="tex" operator="arithmetic" k1="1" result="mul"/>
  <feComposite in="mul" in2="d" operator="in" result="body"/>
  <feMorphology in="d" operator="erode" radius="10" result="core"/>
  <feComposite in="d" in2="core" operator="out" result="rim"/>
  <feColorMatrix in="rim" type="matrix" values=".72 0 0 0 0  0 .72 0 0 0  0 0 .72 0 0  0 0 0 .55 0" result="rimDark"/>
  <feMerge><feMergeNode in="body"/><feMergeNode in="rimDark"/></feMerge>
</filter>
<filter id="pencil" filterUnits="userSpaceOnUse" x="0" y="{VY}" width="{W}" height="{H}">
  <feTurbulence type="fractalNoise" baseFrequency="0.006" numOctaves="2" seed="2" result="n"/>
  <feDisplacementMap in="SourceGraphic" in2="n" scale="12"/>
</filter>
{''.join(defs)}
</defs>
<g filter="url(#paint)">{''.join(fills)}</g>
<g fill="none" stroke="{INK}" stroke-width="{LINE}" stroke-linejoin="round" filter="url(#pencil)">{''.join(lines)}</g>
</svg>
'''
open(out, 'w', encoding='utf-8').write(svg)
print(out, W, H, len(svg) // 1024, 'KB')
