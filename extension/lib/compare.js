// 눈금 비교 로직. 브라우저(사이드 패널)와 Node(테스트) 양쪽에서 써요.
(function (root) {
  const norm = s => String(s || '').replace(/\s+/g, ' ').trim();
  const keyOf = s => norm(s).toLowerCase();

  // 피그마 링크에서 파일 키와 노드 id를 뽑아요. 브랜치 링크면 브랜치 키를 써요
  function parseFigmaLink(link) {
    let u;
    try { u = new URL(String(link).trim()); } catch (e) { return null; }
    if (!/(^|\.)figma\.com$/.test(u.hostname)) return null;
    const parts = u.pathname.split('/').filter(Boolean);
    const i = parts.findIndex(p => ['design', 'file', 'proto'].includes(p));
    if (i < 0 || !parts[i + 1]) return null;
    let fileKey = parts[i + 1];
    if (parts[i + 2] === 'branch' && parts[i + 3]) fileKey = parts[i + 3];
    const raw = u.searchParams.get('node-id');
    const nodeId = raw ? raw.replace(/-/g, ':') : null;
    return { fileKey, nodeId };
  }

  const hex2 = v => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0');
  function figmaFill(fills) {
    const f = (fills || []).find(x => x.type === 'SOLID' && x.visible !== false);
    if (!f) return '';
    const a = (f.opacity == null ? 1 : f.opacity) * (f.color.a == null ? 1 : f.color.a);
    return ('#' + hex2(f.color.r) + hex2(f.color.g) + hex2(f.color.b)).toUpperCase() + (a < 0.995 ? '@' + Math.round(a * 100) : '');
  }

  // 피그마 프레임 노드에서 보이는 글자 레이어만 평평하게 뽑아요
  function flattenFigma(frame) {
    const fb = frame.absoluteBoundingBox || { x: 0, y: 0, width: 0, height: 0 };
    const out = [];
    const walk = (node, section) => {
      if (node.visible === false) return;
      if (node.type === 'TEXT') {
        const st = node.style || {};
        const b = node.absoluteBoundingBox || fb;
        const text = norm(node.characters);
        if (text) {
          out.push({
            id: node.id, section, text,
            family: st.fontFamily || '', weight: st.fontWeight || 400, size: st.fontSize || 0,
            lh: st.lineHeightPx != null ? Math.round(st.lineHeightPx * 10) / 10 : null,
            lsPx: st.letterSpacing || 0,
            color: figmaFill(node.fills),
            box: [b.x - fb.x, b.y - fb.y, b.width, b.height].map(v => Math.round(v * 10) / 10),
          });
        }
      }
      (node.children || []).forEach(c => walk(c, section || c.name));
    };
    (frame.children || []).forEach(c => walk(c, c.name));
    return { name: frame.name, width: Math.round(fb.width), height: Math.round(fb.height), texts: out };
  }

  const pct = (px, size) => (size ? Math.round((px / size) * 1000) / 10 : 0);
  const famKey = f => String(f || '').toLowerCase().replace(/["'\s-]/g, '');

  const PROPS = [
    { key: 'family', label: '글꼴', same: (a, b) => { const x = famKey(a), y = famKey(b); return !x || !y || x.includes(y) || y.includes(x); }, show: v => v || '없음' },
    { key: 'size', label: '크기', same: (a, b) => Math.abs(a - b) < 0.5, show: v => `${Math.round(v * 10) / 10}px` },
    { key: 'weight', label: '굵기', same: (a, b) => Number(a) === Number(b), show: v => String(v) },
    { key: 'lh', label: '행간', same: (a, b) => a == null || b == null || Math.abs(a - b) <= 1, show: v => (v == null ? '자동' : `${v}px`) },
    { key: 'lsPct', label: '자간', same: (a, b) => Math.abs(a - b) <= 0.5, show: v => `${v}%` },
    { key: 'color', label: '색', same: (a, b) => !a || !b || a.toUpperCase() === b.toUpperCase(), show: v => v || '없음' },
  ];

  // 피그마 글자마다 같은 문구를 가진 사이트 요소를 찾아 스타일을 맞대요
  function compare(figma, site) {
    const used = new Set();
    const siteKeys = site.texts.map(s => keyOf(s.text));
    const relF = f => (figma.height ? f.box[1] / figma.height : 0);
    const relS = s => (site.docH ? s.box[1] / site.docH : 0);

    const items = figma.texts.map(f => {
      const k = keyOf(f.text);
      let cands = site.texts.map((s, i) => ({ s, i })).filter(({ i }) => siteKeys[i] === k);
      if (!cands.length && k.length >= 12) {
        cands = site.texts.map((s, i) => ({ s, i })).filter(({ i }) => siteKeys[i].length >= 12 && (siteKeys[i].includes(k) || k.includes(siteKeys[i])));
      }
      if (!cands.length) return { status: 'missing', figma: f, site: null, diffs: [] };
      cands.sort((a, b) => (used.has(a.i) - used.has(b.i)) || Math.abs(relF(f) - relS(a.s)) - Math.abs(relF(f) - relS(b.s)));
      const { s, i } = cands[0];
      used.add(i);
      const fv = { family: f.family, size: f.size, weight: f.weight, lh: f.lh, lsPct: pct(f.lsPx, f.size), color: f.color };
      const sv = { family: s.family, size: s.size, weight: s.weight, lh: s.lh, lsPct: pct(s.lsPx, s.size), color: s.color };
      const diffs = PROPS.filter(p => !p.same(fv[p.key], sv[p.key])).map(p => ({ key: p.key, label: p.label, figma: p.show(fv[p.key]), site: p.show(sv[p.key]) }));
      return { status: diffs.length ? 'diff' : 'match', figma: f, site: s, diffs };
    });

    const counts = { diff: 0, missing: 0, match: 0 };
    items.forEach(it => { counts[it.status] += 1; });
    return { items, counts };
  }

  // 결과를 팀에 붙여 넣기 좋은 마크다운으로 만들어요
  function toMarkdown(result, meta) {
    const lines = [`# 눈금 비교 결과`, '', `- 페이지: ${meta.url}`, `- 피그마: ${meta.frame} (${meta.frameWidth}px)`, `- 비교한 창 너비: ${meta.viewport}px`, `- 다름 ${result.counts.diff}, 사이트에 없음 ${result.counts.missing}, 같음 ${result.counts.match}`, ''];
    const diff = result.items.filter(i => i.status === 'diff');
    if (diff.length) {
      lines.push('## 스타일이 다른 글자', '', '| 위치 | 문구 | 항목 | 피그마 | 사이트 |', '|---|---|---|---|---|');
      diff.forEach(i => i.diffs.forEach((d, n) => lines.push(`| ${n ? '' : i.figma.section} | ${n ? '' : i.figma.text.slice(0, 40).replace(/\|/g, '/')} | ${d.label} | ${d.figma} | ${d.site} |`)));
      lines.push('');
    }
    const miss = result.items.filter(i => i.status === 'missing');
    if (miss.length) {
      lines.push('## 사이트에서 찾지 못한 글자', '');
      miss.forEach(i => lines.push(`- ${i.figma.section}: ${i.figma.text.slice(0, 60)}`));
    }
    return lines.join('\n');
  }

  const api = { norm, parseFigmaLink, figmaFill, flattenFigma, compare, toMarkdown, pct };
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.Nungeum = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
