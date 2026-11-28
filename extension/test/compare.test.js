// 실행: node --test extension/test/*.test.js
const test = require('node:test');
const assert = require('node:assert');
const N = require('../lib/compare.js');

test('피그마 링크에서 파일 키와 노드 id를 뽑아요', () => {
  assert.deepStrictEqual(N.parseFigmaLink('https://www.figma.com/design/AbC123/My-File?node-id=1109-13271&t=x'), { fileKey: 'AbC123', nodeId: '1109:13271' });
  assert.deepStrictEqual(N.parseFigmaLink('https://www.figma.com/design/AbC123/branch/Br99/My-File?node-id=1-2'), { fileKey: 'Br99', nodeId: '1:2' });
  assert.deepStrictEqual(N.parseFigmaLink('https://figma.com/file/K/x'), { fileKey: 'K', nodeId: null });
  assert.strictEqual(N.parseFigmaLink('https://example.com/design/K'), null);
  assert.strictEqual(N.parseFigmaLink('아무 글자'), null);
});

const solid = (r, g, b, opacity) => [{ type: 'SOLID', color: { r, g, b, a: 1 }, opacity }];
const frame = {
  type: 'FRAME', name: 'Mobile 320', absoluteBoundingBox: { x: 1000, y: 0, width: 320, height: 2000 },
  children: [
    { type: 'FRAME', name: 'records', absoluteBoundingBox: { x: 1000, y: 100, width: 320, height: 500 }, children: [
      { type: 'TEXT', id: '1:1', characters: '운영 기간', absoluteBoundingBox: { x: 1060, y: 300, width: 60, height: 26 },
        style: { fontFamily: 'SUIT', fontWeight: 400, fontSize: 16, lineHeightPx: 26, letterSpacing: -0.24 }, fills: solid(0.765, 0.765, 0.776) },
      { type: 'TEXT', id: '1:2', characters: '38기 활동\n레코드', absoluteBoundingBox: { x: 1090, y: 200, width: 130, height: 30 },
        style: { fontFamily: 'SUIT', fontWeight: 600, fontSize: 20, lineHeightPx: 30, letterSpacing: -0.4 }, fills: solid(0.988, 0.988, 0.988) },
      { type: 'TEXT', id: '1:3', characters: '숨긴 글자', visible: false, style: { fontSize: 10 } },
      { type: 'TEXT', id: '1:4', characters: '시안에만 있는 문구', absoluteBoundingBox: { x: 1000, y: 400, width: 100, height: 20 },
        style: { fontFamily: 'SUIT', fontWeight: 400, fontSize: 14, lineHeightPx: 22, letterSpacing: 0 }, fills: solid(1, 1, 1, 0.6) },
    ] },
  ],
};

test('보이는 글자 레이어만 프레임 기준 좌표로 뽑아요', () => {
  const f = N.flattenFigma(frame);
  assert.strictEqual(f.width, 320);
  assert.strictEqual(f.texts.length, 3);
  assert.deepStrictEqual(f.texts[0].box, [60, 300, 60, 26]);
  assert.strictEqual(f.texts[0].section, 'records');
  assert.strictEqual(f.texts[0].color, '#C3C3C6');
  assert.strictEqual(f.texts[1].text, '38기 활동 레코드');
  assert.strictEqual(f.texts[2].color, '#FFFFFF@60');
});

test('같은 문구끼리 짝지어 다른 스타일만 골라요', () => {
  const site = { docH: 2000, texts: [
    { uid: 0, text: '38기 활동 레코드', family: 'SUIT', size: 20, weight: 600, lh: 30, lsPx: -0.4, color: '#FCFCFC', box: [93, 210, 133, 30] },
    { uid: 1, text: '운영 기간', family: 'SUIT', size: 14, weight: 400, lh: 22, lsPx: -0.406, color: '#C3C3C6', box: [77, 310, 50, 22] },
  ] };
  const r = N.compare(N.flattenFigma(frame), site);
  assert.deepStrictEqual(r.counts, { diff: 1, missing: 1, match: 1 });
  const diff = r.items.find(i => i.status === 'diff');
  assert.strictEqual(diff.figma.text, '운영 기간');
  assert.deepStrictEqual(diff.diffs.map(d => d.key), ['size', 'lh', 'lsPct']);
  assert.deepStrictEqual(diff.diffs[0], { key: 'size', label: '크기', figma: '16px', site: '14px' });
  const md = N.toMarkdown(r, { url: 'https://dev.example.com', frame: 'Mobile 320', frameWidth: 320, viewport: 320 });
  assert.match(md, /\| records \| 운영 기간 \| 크기 \| 16px \| 14px \|/);
  assert.match(md, /시안에만 있는 문구/);
});

test('같은 문구가 여러 번 나오면 위치가 가까운 요소와 짝지어요', () => {
  const fr = { name: 'f', width: 100, height: 1000, texts: [
    { id: 'a', section: 's', text: '더보기', family: 'X', size: 14, weight: 400, lh: 20, lsPx: 0, color: '#000000', box: [0, 800, 10, 10] },
    { id: 'b', section: 's', text: '더보기', family: 'X', size: 14, weight: 400, lh: 20, lsPx: 0, color: '#000000', box: [0, 100, 10, 10] },
  ] };
  const site = { docH: 2000, texts: [
    { uid: 0, text: '더보기', family: 'X', size: 14, weight: 400, lh: 20, lsPx: 0, color: '#000000', box: [0, 200, 10, 10] },
    { uid: 1, text: '더보기', family: 'X', size: 12, weight: 400, lh: 20, lsPx: 0, color: '#000000', box: [0, 1600, 10, 10] },
  ] };
  const r = N.compare(fr, site);
  assert.strictEqual(r.items[0].site.uid, 1);
  assert.strictEqual(r.items[1].site.uid, 0);
});
