// Figma MCP의 use_figma로 실행하는 읽기 전용 스크립트예요. 프레임 하나의 글자 스타일과 섹션 배치를 뽑아요.
// 실행 전 PAGE_ID, FRAME_ID를 바꿔 주세요. 결과가 48KB를 넘으면 실패하니 프레임마다 따로 실행해요.
// SKIP_PREFIX로 시작하는 최상위 레이어(버려둔 시안 등)는 건너뛰어요.
const PAGE_ID = '0:1';
const FRAME_ID = '0:2';
const SKIP_PREFIX = 'TRASH';

const page = await figma.getNodeByIdAsync(PAGE_ID);
await figma.setCurrentPageAsync(page);
const frame = await figma.getNodeByIdAsync(FRAME_ID);
const fb = frame.absoluteBoundingBox;
const hex = c => '#' + [c.r, c.g, c.b].map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join('').toUpperCase();
const r1 = v => Math.round(v * 10) / 10;
const box = n => { const b = n.absoluteBoundingBox; return b ? [r1(b.x - fb.x), r1(b.y - fb.y), r1(b.width), r1(b.height)] : null; };
const visibleChain = n => { let p = n; while (p && p.id !== FRAME_ID) { if (p.visible === false) return false; p = p.parent; } return true; };
const sectionOf = n => { let p = n; while (p.parent && p.parent.id !== FRAME_ID) p = p.parent; return p.name; };
const styleCache = {};
async function styleName(id) {
  if (!id || typeof id !== 'string') return '';
  if (!(id in styleCache)) { const s = await figma.getStyleByIdAsync(id); styleCache[id] = s ? s.name : ''; }
  return styleCache[id];
}

const texts = [];
for (const t of frame.findAllWithCriteria({ types: ['TEXT'] })) {
  if (!visibleChain(t)) continue;
  if (sectionOf(t).startsWith(SKIP_PREFIX)) continue;
  const seg = t.getStyledTextSegments(['fontName', 'fontSize', 'fontWeight', 'lineHeight', 'letterSpacing', 'fills', 'textStyleId'])[0];
  const fill = (seg.fills || []).find(f => f.type === 'SOLID' && f.visible !== false);
  const lh = seg.lineHeight.unit === 'AUTO' ? 'auto' : seg.lineHeight.unit === 'PERCENT' ? r1(seg.lineHeight.value) + '%' : r1(seg.lineHeight.value) + 'px';
  const ls = seg.letterSpacing.unit === 'PERCENT' ? r1(seg.letterSpacing.value) + '%' : r1(seg.letterSpacing.value) + 'px';
  texts.push([
    sectionOf(t), t.characters.replace(/\s+/g, ' ').trim().slice(0, 80),
    seg.fontName.family, seg.fontName.style, seg.fontSize, seg.fontWeight, lh, ls,
    fill ? hex(fill.color) + (fill.opacity < 1 ? '@' + Math.round(fill.opacity * 100) : '') : '',
    await styleName(seg.textStyleId), t.textAlignHorizontal, box(t),
  ]);
}

const layout = n => (n.layoutMode && n.layoutMode !== 'NONE' ? { lm: n.layoutMode, gap: n.itemSpacing, pad: [n.paddingTop, n.paddingRight, n.paddingBottom, n.paddingLeft] } : {});
const sections = frame.children
  .filter(c => c.visible !== false && !c.name.startsWith(SKIP_PREFIX))
  .map(s => ({
    name: s.name, box: box(s), ...layout(s),
    kids: ('children' in s ? s.children : []).filter(c => c.visible !== false).map(k => ({
      name: k.name, type: k.type, box: box(k), ...layout(k),
      r: 'cornerRadius' in k && typeof k.cornerRadius === 'number' ? k.cornerRadius : undefined,
    })),
  }));

return {
  frame: frame.name,
  size: [frame.width, frame.height],
  cols: 'section,text,family,style,size,weight,lineHeight,letterSpacing,color,textStyle,align,box[x,y,w,h]',
  texts,
  sections,
};
