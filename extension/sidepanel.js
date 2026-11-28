/* global Nungeum, chrome */
const $ = id => document.getElementById(id);
const state = { token: '', frame: null, site: null, result: null, tabId: null, link: null, filter: 'diff', overlaySrc: null, active: null };

// 페이지에서 온 글자는 언제나 textContent로만 넣어요
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  Object.entries(attrs || {}).forEach(([k, v]) => {
    if (k === 'class') el.className = v;
    else if (k === 'style') el.style.cssText = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) el.setAttribute(k, v === true ? '' : v);
  });
  kids.flat().forEach(k => el.append(k instanceof Node ? k : document.createTextNode(String(k))));
  return el;
}

function say(msg, isError) {
  const s = $('status');
  s.textContent = msg || '';
  s.classList.toggle('error', !!isError);
}

// ---------- 토큰 ----------
async function loadToken() {
  const { figmaToken, lastLink } = await chrome.storage.local.get(['figmaToken', 'lastLink']);
  state.token = figmaToken || '';
  if (lastLink) $('link').value = lastLink;
  showSetup(!state.token);
}
function showSetup(on) {
  $('setup').hidden = !on;
  $('main').hidden = on;
  $('cancel-setup').hidden = !state.token;
  if (on) $('token').focus();
}
$('open-setup').addEventListener('click', () => showSetup(true));
$('cancel-setup').addEventListener('click', () => showSetup(false));
$('save-token').addEventListener('click', async () => {
  const v = $('token').value.trim();
  if (!v) { $('token').focus(); return; }
  state.token = v;
  await chrome.storage.local.set({ figmaToken: v });
  $('token').value = '';
  showSetup(false);
  say('피그마를 연결했어요. 비교할 프레임 링크를 넣어 주세요.');
});

// ---------- 피그마 ----------
async function figma(path) {
  const res = await fetch(`https://api.figma.com/v1/${path}`, { headers: { 'X-Figma-Token': state.token } });
  if (res.status === 403) throw new Error('토큰이 맞지 않거나 이 파일을 볼 권한이 없어요. 피그마 토큰을 확인해 주세요.');
  if (res.status === 404) throw new Error('파일이나 프레임을 찾지 못했어요. 링크를 다시 복사해 주세요.');
  if (res.status === 429) throw new Error('피그마에 요청이 몰렸어요. 1분 뒤에 다시 시도해 주세요.');
  if (!res.ok) throw new Error(`피그마에서 값을 받지 못했어요 (${res.status}).`);
  return res.json();
}

async function getFrame(link) {
  const data = await figma(`files/${link.fileKey}/nodes?ids=${encodeURIComponent(link.nodeId)}`);
  const node = data.nodes && data.nodes[link.nodeId] && data.nodes[link.nodeId].document;
  if (!node) throw new Error('링크의 프레임을 찾지 못했어요. 프레임을 선택한 뒤 링크를 다시 복사해 주세요.');
  return node;
}

const FRAMEISH = new Set(['FRAME', 'COMPONENT', 'INSTANCE', 'SECTION']);

// ---------- 탭 ----------
async function activeTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab) throw new Error('비교할 탭을 찾지 못했어요.');
  return tab;
}
async function inPage(tabId, name, ...args) {
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
    const [r] = await chrome.scripting.executeScript({
      target: { tabId },
      func: (n, a) => window.__nungeum[n](...a),
      args: [name, args],
    });
    return r && r.result;
  } catch (e) {
    throw new Error('이 페이지에서는 확장 프로그램을 실행할 수 없어요. 일반 웹 페이지에서 열어 주세요.');
  }
}

// ---------- 비교 ----------
async function run(nodeOverride) {
  const link = Nungeum.parseFigmaLink($('link').value);
  if (!link) { say('피그마 링크 형식이 아니에요. figma.com/design/... 링크를 넣어 주세요.', true); $('link').focus(); return; }
  if (!link.nodeId && !nodeOverride) { say('링크에 node-id가 없어요. 프레임을 선택한 뒤 Copy link to selection으로 복사해 주세요.', true); return; }
  if (nodeOverride) link.nodeId = nodeOverride;

  $('run').disabled = true;
  $('pick').hidden = true;
  say('피그마 프레임을 읽고 있어요');
  try {
    await chrome.storage.local.set({ lastLink: $('link').value.trim() });
    const node = await getFrame(link);
    if (!FRAMEISH.has(node.type)) {
      const frames = (node.children || []).filter(c => FRAMEISH.has(c.type) && c.visible !== false);
      if (!frames.length) throw new Error('이 링크 안에서 비교할 프레임을 찾지 못했어요.');
      showPick(frames);
      say('');
      return;
    }
    state.link = link;
    state.frame = Nungeum.flattenFigma(node);
    state.overlaySrc = null;
    await measureAndRender();
  } catch (e) {
    say(e.message, true);
  } finally {
    $('run').disabled = false;
  }
}

function showPick(frames) {
  const list = $('pick-list');
  list.replaceChildren(...frames.slice(0, 40).map(f => h('button', {
    type: 'button',
    onclick: () => run(f.id),
  }, f.name, h('small', {}, `${Math.round(f.absoluteBoundingBox ? f.absoluteBoundingBox.width : 0)}px`))));
  $('pick').hidden = false;
  $('result').hidden = true;
}

async function measureAndRender() {
  say('페이지를 끝까지 훑으며 재고 있어요. 몇 초 걸려요');
  const tab = await activeTab();
  state.tabId = tab.id;
  state.site = await inPage(tab.id, 'measure', { prepare: true });
  if (!state.site) throw new Error('화면을 재지 못했어요. 페이지를 새로고침한 뒤 다시 시도해 주세요.');
  state.result = Nungeum.compare(state.frame, state.site);
  say('');
  render();
}

function renderWidth() {
  const box = $('width-check');
  const fw = state.frame.width;
  const sw = state.site.width;
  box.replaceChildren();
  box.hidden = false;
  if (Math.abs(fw - sw) <= 1) {
    box.className = 'width-check ok';
    box.append(h('b', {}, '너비가 같아요'), ` 창 ${sw}px, 프레임 ${fw}px`);
    return;
  }
  box.className = 'width-check';
  box.append(h('b', {}, '너비가 달라요'), ` 창은 ${sw}px, 프레임은 ${fw}px예요. 반응형 화면이면 결과가 실제와 다를 수 있어요.`);
  if (fw >= 500) {
    box.append(h('br'), h('button', { type: 'button', class: 'ghost', onclick: fitWindow }, `창을 ${fw}px로 맞추고 다시 재기`));
  } else {
    box.append(h('br'), `개발자 도구(F12)에서 기기 툴바(Ctrl+Shift+M)를 켜고 너비를 ${fw}px로 맞춘 뒤 '다시 재기'를 눌러 주세요.`);
  }
}

async function fitWindow() {
  try {
    const win = await chrome.windows.getCurrent();
    const chromeW = Math.max(0, state.site.outerWidth - state.site.width);
    await chrome.windows.update(win.id, { state: 'normal', width: state.frame.width + chromeW });
    await new Promise(r => setTimeout(r, 700));
    await measureAndRender();
  } catch (e) {
    say(e.message || '창 크기를 바꾸지 못했어요.', true);
  }
}

function colorCell(v) {
  const m = /^#[0-9A-F]{6}/i.exec(v);
  return m ? [h('span', { class: 'swatch', style: `background:${m[0]}` }), v] : [v];
}

function render() {
  const { counts, items } = state.result;
  $('n-diff').textContent = counts.diff;
  $('n-missing').textContent = counts.missing;
  $('n-match').textContent = counts.match;
  document.querySelectorAll('.tally-btn').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.filter === state.filter)));
  renderWidth();

  const list = $('list');
  list.replaceChildren();
  const shown = items.filter(i => i.status === state.filter);
  if (!shown.length) {
    const msg = { diff: '스타일이 다른 글자가 없어요.', missing: '피그마 글자를 모두 화면에서 찾았어요.', match: '스타일이 같은 글자가 없어요.' }[state.filter];
    list.append(h('li', { class: 'empty' }, msg));
  }
  let section = null;
  shown.forEach(it => {
    if (it.figma.section !== section) {
      section = it.figma.section;
      list.append(h('li', { class: 'group' }, section || '프레임'));
    }
    const f = it.figma;
    const meta = `피그마 ${f.size}/${f.weight}/${f.lh == null ? '자동' : f.lh}` + (it.site ? `  사이트 ${it.site.size}/${it.site.weight}/${it.site.lh == null ? '자동' : it.site.lh}` : '');
    const kids = [h('span', { class: 'txt' }, f.text), h('span', { class: 'meta' }, it.status === 'missing' ? '같은 문구를 화면에서 찾지 못했어요' : meta)];
    if (it.diffs.length) {
      kids.push(h('span', { class: 'diffs' },
        h('span', { class: 'h' }, ''), h('span', { class: 'h' }, '피그마'), h('span', { class: 'h' }, '사이트'),
        ...it.diffs.flatMap(d => [
          h('span', { class: 'k' }, d.label),
          h('span', { class: 'f' }, ...(d.key === 'color' ? colorCell(d.figma) : [d.figma])),
          h('span', { class: 's' }, ...(d.key === 'color' ? colorCell(d.site) : [d.site])),
        ])));
    }
    const btn = h('button', { type: 'button', class: 'item' + (state.active === it ? ' active' : ''), onclick: () => focusItem(it, btn) }, ...kids);
    list.append(h('li', {}, btn));
  });
  $('result').hidden = false;
}

async function focusItem(it, btn) {
  document.querySelectorAll('.item.active').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  state.active = it;
  if (!it.site) { say('이 글자는 화면에서 찾지 못해 표시할 수 없어요.'); return; }
  const label = it.diffs.length ? it.diffs.map(d => d.label).join(', ') + ' 다름' : '같음';
  const ok = await inPage(state.tabId, 'highlight', it.site.uid, label).catch(e => { say(e.message, true); return null; });
  if (ok === false) say('페이지가 바뀌었어요. 다시 재기를 눌러 주세요.', true);
  else if (ok) say('');
}

document.querySelectorAll('.tally-btn').forEach(b => b.addEventListener('click', () => {
  state.filter = b.dataset.filter;
  if (state.result) render();
}));

// ---------- 시안 겹쳐 보기 ----------
async function overlaySrc() {
  if (state.overlaySrc) return state.overlaySrc;
  say('피그마 시안 이미지를 받고 있어요');
  const { fileKey, nodeId } = state.link;
  const data = await figma(`images/${fileKey}?ids=${encodeURIComponent(nodeId)}&format=png&scale=1`);
  const url = data.images && data.images[nodeId];
  if (!url) throw new Error('시안 이미지를 받지 못했어요.');
  const blob = await (await fetch(url)).blob();
  state.overlaySrc = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(blob); });
  say('');
  return state.overlaySrc;
}
async function applyOverlay() {
  const on = $('overlay-on').checked;
  const op = Number($('overlay-op').value) / 100;
  $('overlay-op').disabled = !on;
  $('overlay-val').textContent = `${$('overlay-op').value}%`;
  if (!state.tabId || !state.link) return;
  try {
    const src = on ? await overlaySrc() : null;
    await inPage(state.tabId, 'overlay', { src, width: state.frame.width, opacity: op, show: on });
  } catch (e) {
    $('overlay-on').checked = false;
    $('overlay-op').disabled = true;
    say(e.message, true);
  }
}
$('overlay-on').addEventListener('change', applyOverlay);
$('overlay-op').addEventListener('input', applyOverlay);

// ---------- 나머지 ----------
$('run-form').addEventListener('submit', e => { e.preventDefault(); run(); });
$('rerun').addEventListener('click', () => measureAndRender().catch(e => say(e.message, true)));
$('copy').addEventListener('click', async () => {
  if (!state.result) return;
  const md = Nungeum.toMarkdown(state.result, { url: state.site.url, frame: state.frame.name, frameWidth: state.frame.width, viewport: state.site.width });
  await navigator.clipboard.writeText(md);
  say('결과를 마크다운으로 복사했어요. 슬랙이나 노션에 붙여 넣으면 돼요.');
});

loadToken();
