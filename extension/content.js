// 페이지 안에서 실행돼요. 글자 스타일을 재고, 요소를 표시하고, 피그마 시안을 겹쳐 보여줘요.
(function () {
  if (window.__nungeum) return;
  const Z = 2147483646;
  const els = [];
  const norm = s => String(s || '').replace(/\s+/g, ' ').trim();
  const hex = c => {
    const m = String(c).match(/rgba?\(([^)]+)\)/);
    if (!m) return '';
    const v = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
    const base = '#' + v.slice(0, 3).map(x => Math.round(x).toString(16).padStart(2, '0')).join('').toUpperCase();
    return base + (v.length > 3 && v[3] < 0.995 ? '@' + Math.round(v[3] * 100) : '');
  };
  const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'SVG', 'PATH', 'HEAD', 'TITLE', 'META', 'LINK', 'IFRAME', 'CANVAS']);

  // 투명도는 보지 않아요. 아래쪽 섹션은 스크롤 등장 모션 전이라 투명도 0인 경우가 많은데,
  // 그래도 글자 스타일은 정해져 있어서 잴 수 있어요
  function visible(el, cs, r) {
    if (r.width < 1 || r.height < 1) return false;
    return cs.display !== 'none' && cs.visibility !== 'hidden';
  }

  // 블록 요소 전체가 아니라 글자가 실제로 차지한 영역을 재요
  function textRect(el) {
    const range = document.createRange();
    range.selectNodeContents(el);
    const r = range.getBoundingClientRect();
    return r.width >= 1 && r.height >= 1 ? r : el.getBoundingClientRect();
  }

  const wait = ms => new Promise(r => setTimeout(r, ms));
  const ownText = el => [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());

  // 스크롤해야 붙는 섹션이 많아요. 끝까지 한 번 내렸다가 원래 자리로 돌아와요
  async function prepare() {
    const start = scrollY;
    const t0 = Date.now();
    let last = -1;
    while (Date.now() - t0 < 20000) {
      window.scrollBy(0, Math.round(innerHeight * 0.8));
      await wait(150);
      if (scrollY === last) break;
      last = scrollY;
    }
    await wait(600);
    window.scrollTo(0, start);
    await wait(300);
  }

  // 글자를 직접 가진 요소만 재요. 글자마다 따로 감싼 애니메이션 문구처럼
  // 자식이 모두 인라인이면 부모 하나로 잡아요. 같은 문구가 겹치면 가장 안쪽만 남겨요
  async function measure(opts) {
    if (opts && opts.prepare) await prepare();
    els.length = 0;
    const texts = [];
    const consumed = new WeakSet();
    document.querySelectorAll('body *').forEach(el => {
      if (consumed.has(el)) { el.querySelectorAll('*').forEach(c => consumed.add(c)); return; }
      if (SKIP.has(el.tagName.toUpperCase()) || el.closest('[data-nungeum-ui]')) return;
      const t = norm(el.textContent);
      if (!t || t.length > 300) return;
      const kids = [...el.children].filter(c => norm(c.textContent));
      if (kids.some(c => norm(c.textContent) === t)) return;
      let styleEl = el;
      if (!ownText(el)) {
        if (!(kids.length && kids.every(c => getComputedStyle(c).display.startsWith('inline')))) return;
        // 낱글자 span들은 따로 재지 않고, 스타일은 글자를 실제로 가진 첫 요소에서 읽어요
        kids.forEach(c => consumed.add(c));
        styleEl = kids[0];
        while (!ownText(styleEl) && styleEl.firstElementChild) styleEl = styleEl.firstElementChild;
      }
      const cs = getComputedStyle(styleEl);
      const r = textRect(el);
      if (!visible(el, cs, r)) return;
      els.push(el);
      texts.push({
        uid: els.length - 1, text: t,
        family: cs.fontFamily.split(',')[0].replace(/["']/g, '').trim(),
        size: parseFloat(cs.fontSize), weight: Number(cs.fontWeight) || 400,
        lh: cs.lineHeight === 'normal' ? null : Math.round(parseFloat(cs.lineHeight) * 10) / 10,
        lsPx: cs.letterSpacing === 'normal' ? 0 : parseFloat(cs.letterSpacing) || 0,
        color: hex(cs.color),
        box: [r.left + scrollX, r.top + scrollY, r.width, r.height].map(v => Math.round(v * 10) / 10),
      });
    });
    return {
      url: location.href, title: document.title,
      width: window.innerWidth, outerWidth: window.outerWidth,
      docH: document.documentElement.scrollHeight, texts,
    };
  }

  let mark = null;
  function highlight(uid, label) {
    clearHighlight();
    const el = els[uid];
    if (!el || !el.isConnected) return false;
    el.scrollIntoView({ block: 'center' });
    const r = textRect(el);
    mark = document.createElement('div');
    mark.setAttribute('data-nungeum-ui', '');
    Object.assign(mark.style, {
      position: 'absolute', left: `${r.left + scrollX - 3}px`, top: `${r.top + scrollY - 3}px`,
      width: `${r.width + 6}px`, height: `${r.height + 6}px`, outline: '2px solid #D42C80',
      background: 'rgba(212,44,128,0.14)', borderRadius: '3px', pointerEvents: 'none', zIndex: String(Z + 1),
    });
    if (label) {
      const tag = document.createElement('div');
      tag.textContent = label;
      Object.assign(tag.style, {
        position: 'absolute', left: '-2px', bottom: '100%', marginBottom: '4px', padding: '2px 6px',
        background: '#D42C80', color: '#fff', font: '600 11px/16px system-ui, sans-serif', borderRadius: '3px', whiteSpace: 'nowrap',
      });
      mark.appendChild(tag);
    }
    document.documentElement.appendChild(mark);
    return true;
  }
  function clearHighlight() { if (mark) { mark.remove(); mark = null; } }

  let layer = null;
  function overlay({ src, width, opacity, show }) {
    if (!show) { if (layer) layer.style.display = 'none'; return true; }
    if (!layer) {
      layer = document.createElement('img');
      layer.setAttribute('data-nungeum-ui', '');
      layer.alt = '';
      Object.assign(layer.style, { position: 'absolute', left: '0', top: '0', pointerEvents: 'none', zIndex: String(Z), maxWidth: 'none' });
      document.documentElement.appendChild(layer);
    }
    if (src && layer.src !== src) layer.src = src;
    layer.style.width = `${width}px`;
    layer.style.opacity = String(opacity);
    layer.style.display = 'block';
    return true;
  }

  window.__nungeum = { measure, highlight, clearHighlight, overlay };
})();
