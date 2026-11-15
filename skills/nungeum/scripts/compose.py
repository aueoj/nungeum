"""피그마 프레임 이미지와 사이트 전체 캡처를 섹션 단위로 잘라 나란히 붙여요.

사용: python3 compose.py <map.json> <outDir>

map.json 형식 (이미지 경로는 map.json 기준 상대 경로):
{
  "1440": {
    "figma": "figma/figma-1440.png",
    "site": "shots/site-1440.png",
    "pairs": [
      {"name": "hero", "figma": [0, 1499], "site": [0, 900], "note": "first screen"},
      {"name": "records", "figma": [1499, 816], "site": [1499, 820]}
    ]
  }
}
figma와 site 값은 [y, 높이]예요. 피그마 쪽은 프레임 자식의 box, 사이트 쪽은 site-<폭>.json의 sections box에서 가져와요.
결과: <outDir>/<폭>-<이름>.jpg, <outDir>/heights.json
"""
import json
import os
import sys

from PIL import Image, ImageDraw, ImageFont

Image.MAX_IMAGE_PIXELS = None


def load_font():
    for p in ('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', '/Library/Fonts/Arial Bold.ttf', 'C:/Windows/Fonts/arialbd.ttf'):
        try:
            return ImageFont.truetype(p, 15)
        except OSError:
            continue
    return ImageFont.load_default()


def main():
    if len(sys.argv) < 3:
        print(__doc__)
        sys.exit(1)
    map_path, out_dir = sys.argv[1], sys.argv[2]
    base = os.path.dirname(os.path.abspath(map_path))
    spec = json.load(open(map_path, encoding='utf-8'))
    os.makedirs(out_dir, exist_ok=True)
    font = load_font()
    heights = {}

    for w_str, cfg in spec.items():
        w = int(w_str)
        fimg = Image.open(os.path.join(base, cfg['figma'])).convert('RGB')
        simg = Image.open(os.path.join(base, cfg['site'])).convert('RGB')
        col = min(w, 720)
        # 피그마 이미지는 2배로 받는 경우가 많아요. 프레임 폭 기준으로 배율을 구해요
        fs = cfg.get('figma_scale', fimg.width / w)
        # 좁은 폭에서 내용이 넘치면 전체 캡처가 폭보다 넓어져요. 화면 폭까지만 잘라요
        ss = cfg.get('site_scale', 1)
        view = col / w
        for pair in cfg['pairs']:
            fy, fh = pair['figma']
            sy, sh = pair['site']
            a = fimg.crop((0, int(fy * fs), int(w * fs), int((fy + fh) * fs)))
            a = a.resize((col, max(1, int(fh * view))))
            b = simg.crop((0, int(sy * ss), int(w * ss), int((sy + sh) * ss)))
            b = b.resize((col, max(1, int(sh * view))))
            H = max(a.height, b.height) + 28
            canvas = Image.new('RGB', (col * 2 + 12, H), (40, 44, 52))
            canvas.paste(a, (0, 28))
            canvas.paste(b, (col + 12, 28))
            d = ImageDraw.Draw(canvas)
            d.text((8, 6), f'Figma {w}  {int(fh)}px', fill=(124, 242, 210), font=font)
            note = f"  ({pair['note']})" if pair.get('note') else ''
            d.text((col + 20, 6), f'Site {w}  {int(sh)}px{note}', fill=(255, 196, 120), font=font)
            out = os.path.join(out_dir, f"{w}-{pair['name']}.jpg")
            canvas.save(out, quality=78)
            heights[f"{w}-{pair['name']}"] = {'figma_h': fh, 'site_h': sh}

    json.dump(heights, open(os.path.join(out_dir, 'heights.json'), 'w', encoding='utf-8'), indent=1, ensure_ascii=False)
    print(json.dumps(heights, ensure_ascii=False))


if __name__ == '__main__':
    main()
