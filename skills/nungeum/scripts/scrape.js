// 사이트를 주어진 폭으로 띄워 글자 요소의 계산된 스타일과 위치, 섹션 상자를 뽑아요.
// 사용: node scrape.js <url> <outDir> <폭...>   예) node scrape.js https://dev.example.com out 1440 768 320
// 결과: <outDir>/site-<폭>.json, <outDir>/shots/site-<폭>.png (전체 페이지)
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const [, , url, outDir, ...widthArgs] = process.argv;
if (!url || !outDir || widthArgs.length === 0) {
  console.error('사용: node scrape.js <url> <outDir> <폭...>');
  process.exit(1);
}
const widths = widthArgs.map(Number);

(async () => {
  fs.mkdirSync(path.join(outDir, 'shots'), { recursive: true });
  const browser = await chromium.launch();
  for (const w of widths) {
    const page = await browser.newPage({ viewport: { width: w, height: 900 } });
    await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 });

    // 지연 로딩과 스크롤 등장 모션을 끝까지 돌려요. 휠로 내려야 스크롤 이벤트에 묶인 모션도 실행돼요
    await page.mouse.move(w / 2, 450);
    let last = -1;
    // 너무 빨리 지나가면 화면에 머문 시간이 짧아 카운트업이 시작되지 않아요
    for (let i = 0; i < 600; i++) {
      await page.mouse.wheel(0, 300);
      await page.waitForTimeout(250);
      const y = await page.evaluate(() => scrollY);
      if (y === last) break;
      last = y;
    }
    await page.waitForTimeout(1500);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(600);

    const data = await page.evaluate(() => {
      const hex = c => {
        const m = c.match(/rgba?\(([^)]+)\)/);
        if (!m) return c;
        const v = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
        const base = '#' + v.slice(0, 3).map(x => Math.round(x).toString(16).padStart(2, '0')).join('').toUpperCase();
        return base + (v.length > 3 && v[3] < 1 ? '@' + Math.round(v[3] * 100) : '');
      };
      const ownText = el => [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').replace(/\s+/g, ' ').trim();
      const cls = el => (typeof el.className === 'string' ? el.className : '').slice(0, 60);
      const box = r => [r.left + scrollX, r.top + scrollY, r.width, r.height].map(v => Math.round(v * 10) / 10);

      const texts = [];
      document.querySelectorAll('body *').forEach(el => {
        const t = ownText(el);
        if (!t) return;
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) return;
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) return;
        const sec = el.closest('section, header, footer, nav');
        texts.push({
          text: t.slice(0, 120), tag: el.tagName.toLowerCase(), cls: cls(el),
          sec: sec ? sec.tagName.toLowerCase() + (sec.id ? '#' + sec.id : '') + (cls(sec) ? '.' + cls(sec).split(' ')[0] : '') : '',
          family: cs.fontFamily.split(',')[0].replace(/["']/g, '').trim(),
          size: parseFloat(cs.fontSize), weight: +cs.fontWeight, lh: cs.lineHeight, ls: cs.letterSpacing,
          color: hex(cs.color), op: +cs.opacity, align: cs.textAlign,
          href: el.closest('a') ? el.closest('a').getAttribute('href') : null,
          target: el.closest('a') ? el.closest('a').getAttribute('target') : null,
          box: box(r),
        });
      });

      const sections = [...document.querySelectorAll('header, main > *, section, footer')]
        .filter((el, i, a) => a.indexOf(el) === i)
        .map(el => {
          const cs = getComputedStyle(el);
          return { tag: el.tagName.toLowerCase(), id: el.id, cls: cls(el), box: box(el.getBoundingClientRect()).map(Math.round), pad: cs.padding, gap: cs.gap, bg: hex(cs.backgroundColor) };
        })
        .filter(s => s.box[3] > 40);

      const fonts = [...new Set([...document.fonts].filter(f => f.status === 'loaded').map(f => f.family + ' ' + f.weight))];
      return { url: location.href, w: innerWidth, h: document.documentElement.scrollHeight, title: document.title, texts, sections, fonts };
    });

    fs.writeFileSync(path.join(outDir, `site-${w}.json`), JSON.stringify(data));
    await page.screenshot({ path: path.join(outDir, 'shots', `site-${w}.png`), fullPage: true });
    console.log(`${w}px 높이 ${data.h}, 글자 ${data.texts.length}개, 섹션 ${data.sections.length}개, 폰트 ${data.fonts.slice(0, 6).join(' | ')}`);
    await page.close();
  }
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
