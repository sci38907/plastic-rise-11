"""把 style.css 裡「看螢幕寬高」的 @media 規則，加上 :where(html:not(.stage)) 前綴。
:where() 不加權重，所以沒有 .stage 的時候（手機、平板直放、其他畫面）行為完全不變；
有 .stage 的時候（遊戲畫面、電腦和平板橫放），這些規則全部不生效，只用基本版面。
用法：python3 tools/stage_css.py css/style.css css/style.css（可以重跑；已經加過的不會再加）
以後新增「看螢幕寬高」的 @media 規則，記得跑一次，不然它會在電腦、平板橫放的遊戲畫面上生效、把版面弄亂。"""
import re, sys

src = open(sys.argv[1], encoding='utf-8').read()
SIZE = re.compile(r'(width|height|aspect-ratio)')

def split_top(sel):
    out, depth, cur = [], 0, ''
    for ch in sel:
        if ch in '([': depth += 1
        elif ch in ')]': depth -= 1
        if ch == ',' and depth == 0: out.append(cur); cur = ''
        else: cur += ch
    out.append(cur)
    return out

def prefix(sel):
    lead = sel[:len(sel) - len(sel.lstrip())]
    s = sel.strip()
    if ':not(.stage)' in s: return sel  # 已經加過（可以重跑）
    m = re.match(r'^(html|:root)((?:[.#:][\w-]+(?:\([^)]*\))?)*)(.*)$', s, re.S)
    if m and (m.group(3) == '' or m.group(3)[0] in ' >~+'):
        return lead + m.group(1) + m.group(2) + ':where(:not(.stage))' + m.group(3)
    return lead + ':where(html:not(.stage)) ' + s

def process_block(body):
    """body = @media 大括號裡面的文字；逐條規則改選擇器（巢狀 @ 規則不動）"""
    out, i, n = [], 0, len(body)
    while i < n:
        # 註解
        if body.startswith('/*', i):
            j = body.index('*/', i) + 2; out.append(body[i:j]); i = j; continue
        if body[i].isspace(): out.append(body[i]); i += 1; continue
        j = body.index('{', i)
        head = body[i:j]
        # 找配對的右大括號
        depth, k = 0, j
        while True:
            if body.startswith('/*', k): k = body.index('*/', k) + 2; continue
            c = body[k]
            if c == '{': depth += 1
            elif c == '}':
                depth -= 1
                if depth == 0: break
            k += 1
        inner = body[j + 1:k]
        if head.strip().startswith('@'):
            out.append(head + '{' + inner + '}')
        else:
            out.append(','.join(prefix(p) for p in split_top(head.rstrip())) + (head[len(head.rstrip()):]) + '{' + inner + '}')
        i = k + 1
    return ''.join(out)

res, i, n, count, rules = [], 0, len(src), 0, 0
while i < n:
    if src.startswith('/*', i):
        j = src.index('*/', i) + 2; res.append(src[i:j]); i = j; continue
    if src.startswith('@media', i):
        j = src.index('{', i); cond = src[i:j]
        depth, k = 0, j
        while True:
            if src.startswith('/*', k): k = src.index('*/', k) + 2; continue
            c = src[k]
            if c == '{': depth += 1
            elif c == '}':
                depth -= 1
                if depth == 0: break
            k += 1
        body = src[j + 1:k]
        if SIZE.search(cond):
            nb = process_block(body); count += 1; rules += body.count('{') - body.count('@')
            res.append(cond + '{' + nb + '}')
        else:
            res.append(src[i:k + 1])
        i = k + 1; continue
    res.append(src[i]); i += 1
open(sys.argv[2], 'w', encoding='utf-8').write(''.join(res))
print('改了', count, '個 @media 區塊')
