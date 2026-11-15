"""site-<폭>.json을 섹션별로 묶어 비교하기 쉬운 표로 출력해요.

사용: python3 summarize.py <site-폭.json> [--px-to-percent]
--px-to-percent: 자간(letter-spacing)을 피그마처럼 글자 크기 대비 %로 바꿔 보여줘요.
같은 섹션, 같은 문구, 같은 스타일은 한 번만 출력해요.
"""
import json
import sys


def ls_text(ls, size, to_pct):
    if not to_pct or not ls.endswith('px'):
        return ls
    try:
        return f"{float(ls[:-2]) / size * 100:.1f}%"
    except (ValueError, ZeroDivisionError):
        return ls


def main():
    if len(sys.argv) < 2:
        print(__doc__)
        sys.exit(1)
    to_pct = '--px-to-percent' in sys.argv
    d = json.load(open(sys.argv[1], encoding='utf-8'))
    secs = [s for s in d['sections'] if s['tag'] in ('section', 'header', 'footer') or s['box'][3] > 200]

    def sec_index(y):
        for i, s in enumerate(secs):
            if s['box'][1] <= y < s['box'][1] + s['box'][3]:
                return i
        return -1

    # 글자마다 따로 감싼 애니메이션 span은 같은 줄, 같은 스타일끼리 하나로 이어 붙여요
    rows = []
    for t in sorted(d['texts'], key=lambda t: (round(t['box'][1]), t['box'][0])):
        style = (t['size'], t['weight'], t['lh'], t['ls'], t['color'], t['family'])
        prev = rows[-1] if rows else None
        gap = t['box'][0] - prev['_right'] if prev else 0
        if (prev and len(t['text']) <= 2 and prev.get('_run') and prev['_style'] == style
                and abs(prev['box'][1] - t['box'][1]) <= 2 and -2 <= gap < t['size']):
            prev['text'] += (' ' if gap > t['size'] * 0.2 else '') + t['text']
            prev['_right'] = t['box'][0] + t['box'][2]
            continue
        row = dict(t)
        row['_style'] = style
        row['_run'] = len(t['text']) <= 2
        row['_right'] = t['box'][0] + t['box'][2]
        rows.append(row)

    seen = set()
    cur = None
    for t in rows:
        i = sec_index(t['box'][1])
        key = (i, t['text'][:24], t['size'], t['weight'], t['lh'], t['ls'], t['color'])
        if key in seen:
            continue
        seen.add(key)
        if i != cur:
            cur = i
            s = secs[i] if i >= 0 else None
            head = f"{s['tag']} {s['id'] or s['cls'][:24]} box={s['box']} pad={s['pad']} gap={s['gap']}" if s else '(섹션 밖)'
            print(f"\n## {i} {head}")
        link = f" -> {t['href']}{' [' + t['target'] + ']' if t['target'] else ''}" if t.get('href') else ''
        print(f"  y{t['box'][1]:>6.0f} x{t['box'][0]:>5.0f} w{t['box'][2]:>5.0f} {t['tag']:4} {t['family'][:12]:12} "
              f"{t['size']:g}/{t['weight']}/{t['lh']} ls={ls_text(t['ls'], t['size'], to_pct)} {t['color']:9} {t['text'][:50]}{link}")


if __name__ == '__main__':
    main()
