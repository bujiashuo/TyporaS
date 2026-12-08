import { diagramEngine, diagramTitle, isDiagramLanguage } from './diagrams.js';

const mounts = new Set();
const cache = new Map();
const dotCache = new Map();
let vizPromise = null;
let apiPromise = null;
let chain = Promise.resolve();
let appliedTheme = null;
let sequence = 0;

function themeName() {
  return document.body.classList.contains('theme-night') ? 'dark' : 'default';
}

function enqueue(task) {
  const run = chain.then(task, task);
  chain = run.then(() => {}, () => {});
  return run;
}

function loadApi() {
  if (!apiPromise) apiPromise = import('mermaid').then(mod => mod.default);
  return apiPromise;
}

async function ready() {
  const mermaid = await loadApi();
  const theme = themeName();
  if (appliedTheme !== theme) {
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      suppressErrorRendering: true,
      logLevel: 'fatal',
      fontFamily: "'Segoe UI', 'Microsoft YaHei', sans-serif",
      theme,
      flowchart: { htmlLabels: false },
    });
    appliedTheme = theme;
  }
  return mermaid;
}

function brief(error) {
  const text = String(error?.message || error || '语法没有通过');
  const line = text.split('\n').map(item => item.trim()).find(Boolean) || '语法没有通过';
  return line.replace(/^Error:\s*/, '').slice(0, 180);
}

function placeSvg(canvas, svg) {
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  const root = doc.documentElement;
  if (!root || root.nodeName.toLowerCase() !== 'svg') throw new Error('没有得到图形');
  root.querySelectorAll('script').forEach(node => node.remove());
  canvas.replaceChildren(document.importNode(root, true));
}

function loadViz() {
  if (!vizPromise) vizPromise = import('@viz-js/viz').then(mod => mod.instance());
  return vizPromise;
}

export function renderDot(source) {
  const text = String(source || '').replace(/\r\n/g, '\n').trim();
  const night = themeName() === 'dark';
  const key = (night ? 'dark' : 'light') + '\n' + text;
  if (dotCache.has(key)) return Promise.resolve(dotCache.get(key));
  return enqueue(async () => {
    if (dotCache.has(key)) return dotCache.get(key);
    const viz = await loadViz();
    const svg = viz.renderString(text, {
      format: 'svg',
      engine: 'dot',
      graphAttributes: night ? { bgcolor: 'transparent', fontcolor: '#d7dbe3' } : { bgcolor: 'transparent', fontname: 'Microsoft YaHei' },
      nodeAttributes: night
        ? { fontname: 'Microsoft YaHei', fontcolor: '#d7dbe3', color: '#93bbdb', style: 'filled', fillcolor: '#2c313a' }
        : { fontname: 'Microsoft YaHei' },
      edgeAttributes: night ? { color: '#93bbdb', fontcolor: '#d7dbe3' } : { fontname: 'Microsoft YaHei' },
    });
    if (!svg || !svg.includes('<svg')) throw new Error('没有得到图形');
    dotCache.set(key, svg);
    return svg;
  });
}

export function renderDiagram(language, source) {
  return diagramEngine(language) === 'dot' ? renderDot(source) : renderMermaid(source);
}

export function renderMermaid(source) {
  const text = String(source || '').replace(/\r\n/g, '\n').trim();
  const theme = themeName();
  const key = theme + '\n' + text;
  if (cache.has(key)) return Promise.resolve(cache.get(key));
  return enqueue(async () => {
    if (cache.has(key)) return cache.get(key);
    const mermaid = await ready();
    const id = `mmd${(sequence += 1).toString(36)}`;
    try {
      const result = await mermaid.render(id, text);
      const svg = result?.svg;
      if (!svg || /Syntax error/i.test(svg)) throw new Error('语法没有通过');
      if (themeName() === theme) cache.set(key, svg);
      return svg;
    } finally {
      document.getElementById(id)?.remove();
    }
  });
}

function paint(mount) {
  const generation = ++mount.generation;
  clearTimeout(mount.timer);
  mount.timer = setTimeout(async () => {
    const source = mount.read().replace(/\r\n/g, '\n');
    const language = mount.language?.() || 'mermaid';
    mount.caption.textContent = diagramTitle(source, language);
    if (!source.trim()) {
      if (generation !== mount.generation) return;
      mount.canvas.replaceChildren();
      mount.error.hidden = true;
      mount.hint.hidden = false;
      mount.onStatus('empty');
      return;
    }
    try {
      const svg = await renderDiagram(language, source);
      if (generation !== mount.generation) return;
      placeSvg(mount.canvas, svg);
      mount.error.hidden = true;
      mount.hint.hidden = false;
      mount.onStatus('ok');
    } catch (error) {
      if (generation !== mount.generation) return;
      mount.canvas.replaceChildren();
      mount.error.hidden = false;
      mount.error.textContent = '图表没有画出来：' + brief(error);
      mount.hint.hidden = true;
      mount.onStatus('error');
    }
  }, 160);
}

export function watchMermaid(mount) {
  mount.generation = 0;
  mounts.add(mount);
  paint(mount);
  return {
    update() { paint(mount); },
    destroy() {
      clearTimeout(mount.timer);
      mount.generation += 1;
      mounts.delete(mount);
    },
  };
}

export function refreshMermaidTheme() {
  cache.clear();
  dotCache.clear();
  appliedTheme = null;
  for (const mount of mounts) paint(mount);
}

export function mermaidLanguageOf(code) {
  const marked = code.getAttribute('data-language') || '';
  if (isDiagramLanguage(marked)) return marked;
  const match = String(code.className || '').match(/(?:^|\s)(?:language|lang)-([\w+-]+)/);
  return match ? match[1] : '';
}

export async function embedMermaid(root) {
  const blocks = [...root.querySelectorAll('pre code')].filter(code => diagramEngine(mermaidLanguageOf(code)));
  for (const code of blocks) {
    const pre = code.closest('pre') || code.parentElement;
    const frame = document.createElement('div');
    frame.className = 'mermaid-export';
    try {
      placeSvg(frame, await renderDiagram(mermaidLanguageOf(code), code.textContent));
    } catch {
      const fallback = document.createElement('pre');
      fallback.textContent = code.textContent;
      frame.append(fallback);
    }
    pre.replaceWith(frame);
  }
}
