// 섹션마다 마우스 휠로 화면 안까지 내려간 뒤 그 요소만 캡처해요.
// 휠로 내려가야 스크롤에 묶인 모션(카운트업, 페이드업)이 실제 사용자처럼 실행돼요.
// 사용: node sections.js <url> <outDir> <폭...>
// 결과: <outDir>/sections/<폭>-<순번>-<이름>.png, <outDir>/sections-<폭>.json
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const [, , url, outDir, ...widthArgs] = process.argv;
if (!url || !outDir || widthArgs.length === 0) {
  console.error('사용: node sections.js <url> <outDir> <폭...>');
  process.exit(1);
}
const slug = s => (s || '').toLowerCase().replace(/[^a-z0-9가-힣]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'section';

(async () => {
  const dir = path.join(outDir, 'sections');
  fs.mkdirSync(dir, { recursive: true });
  const browser = await chromium.launch();
  for (const w of widthArgs.map(Number)) {
    const page = await browser.newPage({ viewport: { width: w, height: 900 } });
    await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 });
    await page.waitForTimeout(1200);
    await page.mouse.move(w / 2, 450);

    const handles = await page.locator('header, main > *, section, footer').elementHandles();
    const seen = new Set();
    const list = [];
    let n = 0;
    for (const h of handles) {
      const info = await h.evaluate(el => {
        const r = el.getBoundingClientRect();
        const cls = typeof el.className === 'string' ? el.className.split(' ')[0] : '';
        return { tag: el.tagName.toLowerCase(), id: el.id, cls, y: r.top + scrollY, h: r.height, key: el.outerHTML.length + ':' + Math.round(r.top + scrollY) };
      });
      if (info.h < 40 || seen.has(info.key)) continue;
      seen.add(info.key);

      // 섹션 위쪽이 화면에 들어올 때까지 휠로 내려가요
      for (let i = 0; i < 200; i++) {
        const top = await h.evaluate(el => el.getBoundingClientRect().top);
        if (top < 200) break;
        await page.mouse.wheel(0, Math.min(500, top - 100));
        await page.waitForTimeout(80);
      }
      // 카운트업처럼 몇 초 걸리는 모션이 끝난 뒤 캡처해요
      await page.waitForTimeout(Number(process.env.NUNGEUM_SETTLE_MS || 3000));

      n += 1;
      const name = `${String(n).padStart(2, '0')}-${slug(info.id || info.cls || info.tag)}`;
      await h.screenshot({ path: path.join(dir, `${w}-${name}.png`) }).catch(() => {});
      list.push({ name, tag: info.tag, id: info.id, cls: info.cls, y: Math.round(info.y), h: Math.round(info.h) });
    }
    fs.writeFileSync(path.join(outDir, `sections-${w}.json`), JSON.stringify(list, null, 1));
    console.log(`${w}px 섹션 ${list.length}개 캡처`);
    await page.close();
  }
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
