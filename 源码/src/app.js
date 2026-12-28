import Editor from '@toast-ui/editor';
import '@toast-ui/editor/dist/toastui-editor.css';
import '@toast-ui/editor/dist/i18n/zh-cn';
import DOMPurify from 'dompurify';
import './style.css';
import { welcome, wordStats, headings, basename, replaceAllLiteral } from './document.js';
import { splitFootnotes, joinFootnotes, noteDefinition, renderMarkdown, withFootnotes } from './footnotes.js';
import { featuresPlugin } from './editor-features.js';
import { CLASS_DIAGRAM, DOT, FLOWCHART, GANTT, MINDMAP, PIE, SEQUENCE, STATE, XYCHART } from './diagrams.js';
import { embedMermaid, refreshMermaidTheme } from './mermaid-render.js';
import { buildMermaidInsert } from './mermaid-view.js';
import { syncIllusion } from './visual/illusion.js';
import assets from '../markdown-assets.cjs';
const $ = selector => document.querySelector(selector), desktop = window.desktop;
let toastTimer, folder = null, current = null, editor = null, loading = false, insertImage = false, searchIndex = -1;
const storage = {
  get(key, fallback) { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } },
  set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { notify('草稿存储空间不足，请保存到文件'); } },
};
const sidebarResizer = $('#sidebar-resizer');
let sidebarWidth = Number(storage.get('sidebar-width', 246));
if (!Number.isFinite(sidebarWidth)) sidebarWidth = 246;
function setSidebarWidth(value, remember = false) {
  sidebarWidth = Math.round(Math.max(200, Math.min(value, Math.max(200, window.innerWidth - 480))));
  document.documentElement.style.setProperty('--sidebar-width', sidebarWidth + 'px');
  sidebarResizer.setAttribute('aria-valuemin', '200');
  sidebarResizer.setAttribute('aria-valuemax', String(Math.max(200, window.innerWidth - 480)));
  sidebarResizer.setAttribute('aria-valuenow', String(sidebarWidth));
  if (remember) storage.set('sidebar-width', sidebarWidth);
}
setSidebarWidth(sidebarWidth);
let sidebarDrag = null;
sidebarResizer.addEventListener('pointerdown', event => {
  if (event.button !== 0) return;
  event.preventDefault();
  sidebarDrag = { id: event.pointerId, x: event.clientX, width: $('#sidebar').getBoundingClientRect().width };
  sidebarResizer.setPointerCapture(event.pointerId);
  document.body.classList.add('sidebar-resizing');
});
sidebarResizer.addEventListener('pointermove', event => {
  if (sidebarDrag?.id === event.pointerId) setSidebarWidth(sidebarDrag.width + event.clientX - sidebarDrag.x);
});
function finishSidebarResize(event) {
  if (sidebarDrag?.id !== event.pointerId) return;
  sidebarDrag = null;
  document.body.classList.remove('sidebar-resizing');
  setSidebarWidth(sidebarWidth, true);
  if (sidebarResizer.hasPointerCapture(event.pointerId)) sidebarResizer.releasePointerCapture(event.pointerId);
}
for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) sidebarResizer.addEventListener(event, finishSidebarResize);
sidebarResizer.addEventListener('dblclick', () => setSidebarWidth(246, true));
sidebarResizer.addEventListener('keydown', event => {
  if (!['ArrowLeft', 'ArrowRight', 'Home'].includes(event.key)) return;
  event.preventDefault();
  setSidebarWidth(event.key === 'Home' ? 246 : sidebarWidth + (event.key === 'ArrowRight' ? 10 : -10), true);
});
window.addEventListener('resize', () => setSidebarWidth(sidebarWidth));
function notify(text) { $('#toast').textContent = text; $('#toast').hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => $('#toast').hidden = true, 4500); }
let theme = storage.get('typora-theme', 'github');
if (theme === 'illusion') theme = 'illusion-day';
let userThemes = storage.get('typora-user-themes', []);
if (!Array.isArray(userThemes)) userThemes = [];
userThemes = userThemes.filter(item => item && typeof item.id === 'string' && typeof item.name === 'string' && typeof item.css === 'string');
function saveUserThemes() { storage.set('typora-user-themes', userThemes); }
function themeTitle(css, fallback) {
  const named = css.match(/\/\*[\s\S]*?\bname\s*:\s*([^\n*]+)/i);
  return (named ? named[1].trim() : fallback).replace(/\s+/g, ' ').slice(0, 40) || '自定义主题';
}
function applyUserCss(id) {
  const item = userThemes.find(entry => entry.id === id);
  if (!item) return false;
  let style = document.getElementById('user-theme');
  if (!style) { style = document.createElement('style'); style.id = 'user-theme'; document.head.append(style); }
  style.textContent = item.css.replace(/<\/style/gi, '');
  return true;
}
function setTheme(value) {
  theme = value === 'illusion' ? 'illusion-day' : value;
  document.body.classList.remove('theme-night', 'theme-newsprint', 'theme-illusion', 'theme-illusion-day', 'theme-illusion-night', 'theme-user');
  document.getElementById('user-theme')?.remove();
  if (theme === 'illusion-day' || theme === 'illusion-night') {
    document.body.classList.add('theme-illusion', `theme-${theme}`);
    if (theme === 'illusion-night') document.body.classList.add('theme-night');
  } else if (String(theme).startsWith('user:')) {
    if (!applyUserCss(theme.slice(5))) theme = 'github';
    else document.body.classList.add('theme-user');
  } else if (theme !== 'github') document.body.classList.add(`theme-${theme}`);
  storage.set('typora-theme', theme);
  syncIllusion(theme === 'illusion-day' ? 'day' : theme === 'illusion-night' ? 'night' : null);
  refreshMermaidTheme();
}
setTheme(theme);
function preference(id, fallback, apply) { const input = $(`#${id}`); const value = storage.get(id, fallback); if (input.type === 'checkbox') input.checked = Boolean(value); else input.value = String(value); apply(value); input.onchange = () => { const value = input.type === 'checkbox' ? input.checked : input.value; storage.set(id, value); apply(value); }; }
preference('font-size', 18, value => document.documentElement.style.setProperty('--font-size', `${value}px`));
preference('page-width', 'auto', value => document.documentElement.style.setProperty('--page-width', value === 'auto' ? 'var(--responsive-page-width)' : value === 'full' ? '100%' : `${value}px`));
let autoSave = true, imageMode = 'copy', imageFolder = '';
preference('auto-save', true, value => { autoSave = value; });
preference('image-mode', 'copy', value => { imageMode = value; });
preference('image-folder', '', value => { imageFolder = String(value).trim(); });
const library = storage.get('typora-documents', [{ name: '开始写作.md', content: welcome, id: 'welcome' }]);
const legacy = storage.get('typora-draft', null), saved = storage.get('typora-tabs-v1', null);
const tabs = [];
const activeRoot = () => current?.el?.querySelector('.toastui-editor-ww-container .ProseMirror');
const EMOJIS = ['😀','😁','😂','🤣','😊','😉','😍','😘','😎','🤔','😴','😭','😤','👍','👎','👏','🙏','✨','⭐','🔥','💡','✅','❌','📌','📝','🎉','❤️','💯','🚀','🌟'];
let formatPainter = null;
function wysiwygView() { return editor && !editor.isMarkdownMode() ? editor.wwEditor?.view : null; }
function collapseCursor() {
  const view = wysiwygView();
  if (!view || view.state.selection.empty) return;
  const Selection = view.state.selection.constructor;
  try { view.dispatch(view.state.tr.setSelection(Selection.near(view.state.doc.resolve(view.state.selection.to)))); } catch { /* keep the selection when it cannot collapse */ }
}
function cancelPaint() { formatPainter = null; document.body.classList.remove('format-painting'); }
function toggleWrap(open, close) {
  const selected = editor.getSelectedText() || '';
  const wrapped = selected.startsWith(open) && selected.endsWith(close) && selected.length >= open.length + close.length;
  editor.replaceSelection(wrapped ? selected.slice(open.length, -close.length) : open + selected + close);
}
function stripInline(text) {
  return text.replace(/<\/?u>/gi, '').replace(/<\/?mark>/gi, '').replace(/\*\*(.*?)\*\*/gs, '$1').replace(/~~(.*?)~~/gs, '$1').replace(/`([^`]+)`/g, '$1').replace(/^#{1,6}\s+/gm, '');
}
function syncQuickbar() {
  const view = wysiwygView();
  const flags = {};
  if (view) {
    const { state } = view, { from, to, empty, $from } = state.selection;
    const marks = empty ? state.storedMarks || $from.marks() : null;
    const has = name => { const type = state.schema.marks[name]; if (!type) return false; return empty ? !!type.isInSet(marks) : state.doc.rangeHasMark(from, to, type); };
    if ($from.parent.type.name === 'heading') flags['h' + $from.parent.attrs.level] = true;
    else if ($from.parent.type.name === 'paragraph') flags.paragraph = true;
    if (has('strong')) flags.bold = true;
    if (has('emph')) flags.italic = true;
    if (has('u')) flags.underline = true;
    if (has('strike')) flags.strike = true;
    if (has('mark')) flags.highlight = true;
    for (let depth = $from.depth; depth > 0; depth--) {
      const node = $from.node(depth);
      const name = node.type.name;
      if (name === 'blockQuote') flags.quote = true;
      if (name === 'listItem' && node.attrs.task) flags.task = true;
      if (name === 'bulletList' && !flags.task) flags.bullet = true;
      if (name === 'orderedList') flags.ordered = true;
      if (name === 'codeBlock') flags.code = true;
    }
  }
  for (const button of $('#quickbar').querySelectorAll('[data-action]')) {
    const on = button.dataset.action === 'paint' ? !!formatPainter : !!flags[button.dataset.action];
    button.classList.toggle('active-mode', on);
  }
}
function applyFormatPainter() {
  const view = wysiwygView(), painter = formatPainter;
  cancelPaint(); syncQuickbar();
  if (!view || !painter) return;
  const selection = view.state.selection;
  if (painter.block && selection.$from.sameParent(selection.$to) && selection.$from.parent.isTextblock) {
    const nodeType = view.state.schema.nodes[painter.block.name];
    const attrs = painter.block.name === 'heading' ? { level: painter.block.level || 1 } : null;
    const parent = selection.$from.parent;
    const blockChanged = parent.type !== nodeType || (attrs && parent.attrs.level !== attrs.level);
    if (nodeType && blockChanged) {
      try { view.dispatch(view.state.tr.setBlockType(selection.$from.start(), selection.$from.end(), nodeType, attrs)); } catch { /* leave the block as it is */ }
    }
  }
  const state = view.state, { from, to, empty } = state.selection;
  let tr = state.tr;
  const created = [];
  for (const spec of painter.marks) { const type = state.schema.marks[spec.type]; if (!type) continue; try { created.push(type.create(spec.attrs)); } catch { /* skip a mark the schema cannot rebuild */ } }
  if (empty) tr = tr.setStoredMarks(created);
  else {
    Object.values(state.schema.marks).forEach(type => { tr = tr.removeMark(from, to, type); });
    created.forEach(mark => { tr = tr.addMark(from, to, mark); });
  }
  view.dispatch(tr.scrollIntoView());
}
function placeEmojiPanel() {
  const panel = $('#emoji-panel'), rect = $('#quickbar [data-action="emoji"]').getBoundingClientRect();
  panel.hidden = false;
  panel.style.left = `${Math.max(8, Math.min(rect.left, innerWidth - panel.offsetWidth - 8))}px`;
  panel.style.top = `${rect.bottom + 4}px`;
}
const TABLE_ROWS = 6, TABLE_COLS = 8;
let tableHover = { rows: 2, cols: 3 }, tablePickerToken = 0;
function paintTablePicker() {
  $('#table-grid').querySelectorAll('button').forEach(button => {
    button.classList.toggle('active', Number(button.dataset.row) <= tableHover.rows && Number(button.dataset.col) <= tableHover.cols);
  });
  $('#table-picker-count').textContent = tableHover.rows && tableHover.cols ? `${tableHover.rows} 行 × ${tableHover.cols} 列` : '移到格子上选择行列';
}
function placeTablePicker() {
  const panel = $('#table-picker'), rect = $('#quickbar [data-action="table"]').getBoundingClientRect();
  panel.hidden = false;
  panel.style.left = `${Math.max(8, Math.min(rect.left, innerWidth - panel.offsetWidth - 8))}px`;
  panel.style.top = `${rect.bottom + 4}px`;
}
function insertPickedTable(rows, cols) {
  tablePickerToken++;
  $('#table-picker').hidden = true;
  collapseCursor();
  const header = $('#table-header').checked;
  const before = editor.getMarkdown();
  if (editor.isMarkdownMode()) editor.exec('addTable', { rowCount: Math.max(rows, 1), columnCount: cols });
  else editor.exec('insertTable', { rowCount: rows, columnCount: cols, header });
  editor.focus();
  if (before === editor.getMarkdown()) { notify('请把光标放在表格外的正文里再插入'); return; }
  if (!editor.isMarkdownMode() && rows < 2) notify(`表格至少要有一行正文，已插入 2 行 × ${cols} 列`);
  else notify(`已插入 ${rows} 行 × ${cols} 列`);
}
function createTab(data = {}) {
  const tab = { id: data.id || crypto.randomUUID(), name: data.name || '未命名.md', path: data.path || null,
    content: data.content ?? '', baseline: data.baseline ?? data.content ?? '', diskContent: data.diskContent,
    source: !!data.source, folded: new Set(data.folded || []), imageRoot: data.imageRoot || null, saveError: '', status: '', ready: false };
  tabs.push(tab); return tab;
}
function persist() {
  storage.set('typora-tabs-v1', { active: current?.id, tabs: tabs.map(({ id, name, path, content, baseline, diskContent, source, folded }) => ({ id, name, path, content, baseline, diskContent, source, folded: [...folded] })) });
  if (current) storage.set('typora-draft', { content: current.content, name: current.name, baseline: current.baseline, id: current.id });
}
function renderTabs() {
  const container = $('#document-tabs'); container.replaceChildren();
  for (const tab of tabs) {
    const item = document.createElement('div'); item.className = 'document-tab'; item.classList.toggle('active', tab === current); item.setAttribute('role', 'presentation'); item.dataset.id = tab.id;
    const button = document.createElement('button'); button.className = 'tab-label'; button.setAttribute('role', 'tab'); button.setAttribute('aria-selected', String(tab === current)); button.textContent = (dirtyTab(tab) ? '● ' : '') + tab.name; button.title = tab.path || '尚未保存到文件'; button.onclick = () => activate(tab);
    const close = document.createElement('button'); close.className = 'tab-close'; close.textContent = '×'; close.setAttribute('aria-label', `关闭 ${tab.name}`); close.onclick = () => void closeTab(tab);
    item.append(button, close); container.append(item);
  }
  const add = document.createElement('button'); add.textContent = '＋'; add.title = '新建文档'; add.onclick = () => actions.new(); container.append(add);
}
function renderFiles() {
  const list = $('#file-list'); list.replaceChildren();
  const files = folder ? folder.files : [...tabs, ...library.filter(file => !tabs.some(tab => tab.id === file.id))];
  for (const file of files) {
    const button = document.createElement('button'); button.textContent = '▤  ' + file.name; button.title = file.path || file.name; button.classList.toggle('active', file === current || file.path && file.path === current?.path);
    button.onclick = async () => { try { const existing = tabs.find(tab => file.path ? samePath(tab.path, file.path) : tab.id === file.id); if (existing) activate(existing); else if (file.path) openDocument(await desktop.readFile(file.path)); else activate(createTab(file)); } catch (error) { notify(error.message); } };
    list.append(button);
  }
}
function samePath(a, b) { return !!a && !!b && a.replaceAll('\\', '/').toLowerCase() === b.replaceAll('\\', '/').toLowerCase(); }
function sameText(a, b) { const normalize = value => String(value ?? '').replace(/\r\n/g, '\n').replace(/\r/g, '\n'); return normalize(a) === normalize(b); }
// A pathless draft whose baseline was never stored is already kept in local storage. Do not treat the whole text as an unsaved edit.
function adoptDraftBaseline(tab) {
  if (!tab || tab.path || !sameText(tab.baseline, '')) return false;
  tab.baseline = tab.content ?? '';
  tab.recoveredDirty = false;
  return true;
}
function dirtyTab(tab) { if (!tab) return false; if (tab.editor) tab.content = tab.editor.getMarkdown(); return !sameText(tab.content, tab.baseline); }
async function resolveImage(tab, url) {
  if (/^(https?:|data:)/i.test(url)) return url;
  if (!desktop || !tab.path) throw new Error('请先保存文档以读取相对路径图片');
  return desktop.loadImage({ documentPath: tab.path, url });
}
function imageOptions(tab) { return { documentPath: tab.path, mode: imageMode, folder: imageFolder }; }
async function insertBlob(tab, blob, callback) {
  try {
    let url;
    if (desktop) {
      const extension = ({ 'image/png': '.png', 'image/jpeg': '.jpg', 'image/gif': '.gif', 'image/webp': '.webp', 'image/bmp': '.bmp' })[blob.type] || '.png';
      const result = await desktop.storeImage({ ...imageOptions(tab), bytes: new Uint8Array(await blob.arrayBuffer()), name: blob.name || 'image' + extension }); url = result.url;
      if (result.embedded && imageMode === 'copy') notify('未命名文档暂用嵌入图片；保存后可通过图片管理转为相对路径');
    } else { if (blob.size > 20 * 1024 * 1024) throw new Error('图片超过 20 MB'); url = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject; reader.readAsDataURL(blob); }); }
    callback(url, blob.name || '图片');
  } catch (error) { notify(error.message); }
}
function mount(tab) {
  if (tab.editor) return;
  const el = document.createElement('div'); el.className = 'document-editor'; el.hidden = tab !== current; $('#editor').append(el); tab.el = el;
  const raw = new Editor({ el, height: '100%', initialEditType: tab.source ? 'markdown' : 'wysiwyg', initialValue: '',
    hideModeSwitch: true, usageStatistics: false, language: 'zh-CN', autofocus: false, toolbarItems: [],
    plugins: [featuresPlugin(tab, resolveImage)], hooks: { addImageBlobHook: (blob, callback) => { void insertBlob(tab, blob, callback); return false; } },
    customHTMLSanitizer: html => DOMPurify.sanitize(html) });
  tab.editor = withFootnotes(raw);
  adoptDraftBaseline(tab);
  const dirtyBeforeNormalize = tab.recoveredDirty || !sameText(tab.content, tab.baseline);
  let hydrating = true;
  tab.editor.on('change', () => { if (!hydrating && !loading) onChange(tab); });
  if (dirtyBeforeNormalize) {
    tab.editor.setMarkdown(tab.baseline, false);
    const normalizedBaseline = tab.editor.getMarkdown();
    tab.editor.setMarkdown(tab.content, false);
    tab.content = tab.editor.getMarkdown();
    if (sameText(tab.content, normalizedBaseline)) { tab.baseline = tab.content; tab.recoveredDirty = false; }
    else tab.baseline = normalizedBaseline;
  } else {
    tab.editor.setMarkdown(tab.content, false);
    tab.content = tab.editor.getMarkdown();
    tab.baseline = tab.content;
    tab.recoveredDirty = false;
  }
  hydrating = false; tab.ready = true;
}
function activate(tab) {
  current = tab; mount(tab); editor = tab.editor; window.editor = editor;
  for (const other of tabs) if (other.el) other.el.hidden = other !== tab;
  $('#source-toggle').classList.toggle('active-mode', tab.source); searchIndex = -1;
  $('#table-tools').hidden = true; syncUI(); persist();
}
function onChange(tab) {
  tab.content = tab.editor.getMarkdown(); tab.status = ''; tab.saveError = '';
  if (tab === current) syncUI(); else { renderTabs(); updateDirty(); }
  persist(); scheduleAutoSave(tab);
}
function updateDirty() { desktop?.setDirty(tabs.some(dirtyTab)); }
function syncUI() {
  if (!current) return;
  const dirty = dirtyTab(current);
  updateDirty(); desktop?.setTitle(`${dirty ? '● ' : ''}${current.name}`);
  $('#document-title').textContent = `${dirty ? '● ' : ''}${current.name}`;
  $('#breadcrumb').textContent = current.path || `我的文档 / ${current.name}`;
  const stats = wordStats(current.content); $('#word-count').textContent = `${stats.words.toLocaleString()} 字`; $('#word-count').title = `${stats.characters} 个非空白字符`;
  syncQuickbar();
  $('#save-status').textContent = current.saveError || current.status || (dirty ? current.path && autoSave ? '等待自动保存…' : '草稿已保存在本机' : '已就绪');
  $('#image-root-label').textContent = current.imageRoot || '使用 Markdown 所在目录';
  renderTabs(); renderFiles(); renderOutline(); renderNotes();
}
function scheduleAutoSave(tab) {
  clearTimeout(tab.autoTimer);
  if (autoSave && desktop && tab.path && dirtyTab(tab) && !tab.saveError) tab.autoTimer = setTimeout(() => void saveTab(tab, false, true), 1500);
}
async function saveTab(tab = current, saveAs = false, automatic = false) {
  clearTimeout(tab.autoTimer);
  if (tab.saving) { await tab.saving; if (automatic && !dirtyTab(tab)) return true; }
  if (automatic && (!autoSave || !tab.path || !dirtyTab(tab) || tab.saveError)) return false;
  const content = tab.editor?.getMarkdown() ?? tab.content;
  const task = (async () => {
    try {
      let result;
      const imageRoot = document.createElement('div');
      if (saveAs && tab.path && tab.editor) imageRoot.innerHTML = tab.editor.getHTML();
      const imageUrls = [...imageRoot.querySelectorAll('img')].map(image => image.getAttribute('src'));
      if (desktop) result = await desktop.saveFile({ path: tab.path, content, saveAs, automatic, expected: tab.diskContent, imageUrls, imageFolder, otherPaths: tabs.filter(item => item !== tab).map(item => item.path).filter(Boolean) });
      else { download(tab.name, content, 'text/markdown;charset=utf-8'); result = { content, path: null }; }
      if (!result) return false;
      const moved = tab.path && !samePath(tab.path, result.path);
      tab.path = result.path; if (tab.path) tab.name = basename(tab.path);
      if (moved) tab.imageRoot = null;
      if (result.replacements && Object.keys(result.replacements).length) {
        tab.content = assets.replaceImageUrls(tab.editor?.getMarkdown() ?? tab.content, result.replacements);
        if (tab.editor) { const selection = tab.editor.getSelection(); loading = true; tab.editor.setMarkdown(tab.content, false); loading = false; try { tab.editor.setSelection(...selection); } catch {} tab.content = tab.editor.getMarkdown(); }
      }
      tab.baseline = result.content; tab.diskContent = result.content; tab.saveError = ''; tab.status = automatic ? '已自动保存' : '已保存';
      if (tab === current) syncUI(); else { renderTabs(); updateDirty(); }
      persist(); if (!automatic) notify('文档已保存'); return true;
    } catch (error) { tab.saveError = (automatic ? '自动保存已停止：' : '保存失败：') + error.message; if (tab === current) { syncUI(); notify(tab.saveError); } persist(); return false; }
  })();
  tab.saving = task; try { return await task; } finally { tab.saving = null; if (dirtyTab(tab) && !tab.saveError) scheduleAutoSave(tab); }
}
function openDocument(file) {
  const existing = tabs.find(tab => samePath(tab.path, file.path));
  if (existing) { activate(existing); return existing; }
  const tab = createTab({ name: basename(file.path), content: file.content, diskContent: file.content, imageRoot: file.imageRoot, path: file.path }); activate(tab); return tab;
}
async function closeTab(tab = current) {
  if (tab.saving) await tab.saving;
  if (!tab.editor) mount(tab);
  if (dirtyTab(tab)) {
    const dialog = $('#close-tab-dialog'); if (dialog.open) return;
    $('#close-tab-name').textContent = tab.name; dialog.returnValue = 'cancel'; dialog.showModal();
    const choice = await new Promise(resolve => dialog.addEventListener('close', () => resolve(dialog.returnValue), { once: true }));
    if (choice === 'cancel' || !choice) return;
    if (choice === 'save' && !await saveTab(tab)) return;
  }
  clearTimeout(tab.autoTimer); const index = tabs.indexOf(tab); if (index < 0) return;
  tabs.splice(index, 1); tab.editor?.destroy(); tab.el?.remove();
  if (!tabs.length) activate(createTab()); else if (current === tab) activate(tabs[Math.min(index, tabs.length - 1)]); else syncUI();
  persist();
}
function renderOutline() {
  const panel = $('#outline-panel'), list = headings(splitFootnotes(current.content).body), signature = JSON.stringify([current.id, list, [...current.folded]]);
  if (panel.dataset.signature === signature) return; panel.dataset.signature = signature;
  const scroll = panel.scrollTop; panel.replaceChildren();
  const tools = document.createElement('div'); tools.className = 'outline-tools';
  for (const [label, collapse] of [['全部展开', false], ['全部折叠', true]]) { const button = document.createElement('button'); button.textContent = label; button.onclick = () => { current.folded = collapse ? new Set(list.map((h, index) => `${index}:${h.level}:${h.text}`)) : new Set(); renderOutline(); persist(); }; tools.append(button); }
  panel.append(tools); let hiddenUnder = null;
  list.forEach((heading, index) => {
    if (hiddenUnder !== null && heading.level > hiddenUnder) return; hiddenUnder = null;
    const key = `${index}:${heading.level}:${heading.text}`, children = list[index + 1]?.level > heading.level, collapsed = children && current.folded.has(key);
    const row = document.createElement('div'); row.className = 'outline-row'; row.style.paddingLeft = `${(heading.level - 1) * 13}px`;
    if (children) { const toggle = document.createElement('button'); toggle.className = 'outline-fold'; toggle.textContent = collapsed ? '▸' : '▾'; toggle.setAttribute('aria-expanded', String(!collapsed)); toggle.title = collapsed ? '展开章节' : '折叠章节'; toggle.onclick = () => { if (collapsed) current.folded.delete(key); else current.folded.add(key); renderOutline(); persist(); }; row.append(toggle); }
    else { const spacer = document.createElement('span'); spacer.className = 'outline-spacer'; row.append(spacer); }
    const button = document.createElement('button'); button.className = 'outline-heading'; button.textContent = heading.text; button.title = heading.text;
    button.onclick = () => { if (current.source) { editor.setSelection([heading.line, 1]); editor.focus(); } else activeRoot()?.querySelectorAll('h1,h2,h3,h4,h5,h6')[index]?.scrollIntoView({ block: 'start', behavior: 'smooth' }); };
    row.append(button); panel.append(row); if (collapsed) hiddenUnder = heading.level;
  });
  if (!list.length) { const empty = document.createElement('p'); empty.textContent = '添加标题后，大纲会显示在这里。'; panel.append(empty); }
  panel.scrollTop = scroll;
}
function renderNotes() {
  const notes = editor.getNotes(), panel = $('#footnote-panel'), signature = JSON.stringify([current.id, notes]);
  panel.hidden = !notes.length || current.source;
  if (panel.dataset.signature === signature) return; panel.dataset.signature = signature;
  const list = $('#footnote-list'); list.replaceChildren();
  for (const note of notes) {
    const item = document.createElement('div'); item.className = 'footnote-item';
    const button = document.createElement('button'); button.textContent = `[^${note.id}]`; button.title = '编辑脚注'; button.onclick = () => showFootnote(note.id);
    const content = document.createElement('div'); content.className = 'toastui-editor-contents'; content.innerHTML = renderMarkdown(note.content);
    for (const image of content.querySelectorAll('img')) { const url = image.getAttribute('src'); if (url && !/^(https?:|data:)/i.test(url)) { image.removeAttribute('src'); resolveImage(current, url).then(src => { image.src = src; }).catch(() => { image.alt = '无法读取图片：' + url; }); } }
    item.append(button, content); list.append(item);
  }
}
let noteTarget = null, insertTarget = null;
function showFootnote(id = null) {
  const note = editor.getNotes().find(note => note.id === id), used = new Set(editor.getNotes().map(note => note.id)); let next = 1; while (used.has(String(next))) next++;
  noteTarget = { tab: current, selection: editor.getSelection(), original: note?.id || null, referenceOnly: !!id && !note };
  $('#footnote-id').value = note?.id || id || String(next); $('#footnote-id').readOnly = !!note || !!id; $('#footnote-content').value = note?.content || '';
  $('#footnote-heading').textContent = note ? '编辑脚注' : '插入脚注'; $('#footnote-dialog').showModal(); $('#footnote-content').focus();
}
$('#footnote-form').onsubmit = event => {
  event.preventDefault(); const id = $('#footnote-id').value.trim(), content = $('#footnote-content').value;
  if (!/^[^\s\[\]:]+$/.test(id) || !content.trim()) return notify('请填写有效的脚注编号和内容');
  const { tab, selection, original, referenceOnly } = noteTarget; if (tab !== current) activate(tab);
  const notes = editor.getNotes(); if (!original && notes.some(note => note.id === id)) return notify('脚注编号已存在');
  const next = notes.filter(note => note.id !== original); next.push(noteDefinition(id, content));
  loading = true;
  if (!original && !referenceOnly) { editor.setSelection(selection[0], selection[1]); editor.insertText(`[^${id}]`); }
  if (current.source) editor.setMarkdown(joinFootnotes(splitFootnotes(editor.getMarkdown()).body, next), false); else editor.setNotes(next);
  loading = false; $('#footnote-dialog').close(); onChange(current); editor.focus();
};
function switchTab(tab) { document.body.classList.remove('sidebar-hidden'); $('#files-panel').hidden = tab !== 'files'; $('#outline-panel').hidden = tab !== 'outline'; document.querySelectorAll('[data-tab]').forEach(button => button.classList.toggle('active', button.dataset.tab === tab)); }
function toggleSource() { loading = true; current.source = !current.source; editor.changeMode(current.source ? 'markdown' : 'wysiwyg', true); loading = false; $('#source-toggle').classList.toggle('active-mode', current.source); syncUI(); persist(); }
function download(name, content, type) { const url = URL.createObjectURL(new Blob([content], { type })), link = document.createElement('a'); link.href = url; link.download = name; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
async function exportDocument() {
  const tab = current, root = document.createElement('div'); root.innerHTML = tab.editor.getHTML();
  for (const image of root.querySelectorAll('img')) { const url = image.getAttribute('src'); if (url && !/^(https?:|data:)/i.test(url)) image.src = await resolveImage(tab, url); }
  await embedMermaid(root);
  const title = tab.name.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
  const body = DOMPurify.sanitize(root.innerHTML, {
    ADD_TAGS: ['foreignObject'],
    HTML_INTEGRATION_POINTS: { 'annotation-xml': true, foreignobject: true },
  });
  return `<!doctype html><html lang="zh-CN"><head><meta charset="UTF-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data: https: http:"><title>${title}</title><style>body{font:17px/1.85 'Segoe UI','Microsoft YaHei',sans-serif;color:#222;max-width:1000px;margin:50px auto;padding:0 35px}h1{font-size:2em}h2{border-bottom:1px solid #ddd;padding-bottom:8px}pre,code{background:#f5f5f5;color:#222;border-radius:4px}pre{padding:18px;white-space:pre-wrap}blockquote{border-left:4px solid #ccc;padding-left:20px;color:#777}table{border-collapse:collapse;width:100%}td,th{border:1px solid #ddd;padding:8px}img,.mermaid-export svg{max-width:100%;height:auto}.mermaid-export{margin:18px 0;overflow-x:auto}a{color:#517c9a}u{text-decoration:underline}mark{background:#ffe58f}.footnotes{font-size:.9em}@page{size:A4;margin:18mm}@media print{body{margin:0;padding:0}}</style></head><body>${body}</body></html>`;
}
function showInsert(image) { insertImage = image; insertTarget = { tab: current, selection: editor.getSelection() }; $('#insert-heading').textContent = image ? '插入图片' : '插入链接'; $('#insert-text').value = ''; $('#insert-url').value = ''; $('#insert-url').type = image ? 'text' : 'url'; $('#insert-url').placeholder = image ? 'https://… 或相对图片路径' : 'https://example.com'; $('#local-image').hidden = !image; $('#insert-dialog').showModal(); }
function restoreInsertTarget() { if (insertTarget?.tab && tabs.includes(insertTarget.tab)) { if (current !== insertTarget.tab) activate(insertTarget.tab); editor.setSelection(...insertTarget.selection); } }
function findNext() {
  const query = $('#find-input').value, text = editor.getMarkdown(); if (!query) return;
  const count = text.split(query).length - 1; $('#find-count').textContent = `${count} 处匹配`; if (!count) return;
  searchIndex = text.indexOf(query, searchIndex + 1); if (searchIndex < 0) searchIndex = text.indexOf(query);
  if (!current.source) toggleSource();
  const position = offset => { const lines = text.slice(0, offset).split('\n'); return [lines.length, lines.at(-1).length + 1]; };
  editor.setSelection(position(searchIndex), position(searchIndex + query.length)); editor.focus();
}
function tableCommand(name, payload) {
  if (current.source) return notify('请切换到可视化模式，并将光标放入表格单元格');
  const before = editor.getMarkdown(); editor.exec(name, payload); editor.focus();
  if (before === editor.getMarkdown()) notify('请将光标放入表格；表头和边界处的行列不能继续移动或删除');
}
async function convertEmbeddedImages() {
  if (!desktop || !current.path) return notify('请先将文档保存到文件');
  const tab = current, original = editor.getMarkdown();
  const urls = [...new Set([...original.matchAll(/data:(image\/(?:png|jpeg|gif|webp|bmp));base64,([A-Za-z0-9+/=]+)/g)].map(match => match[0]))];
  const replacements = {};
  for (const url of urls) { const match = /^data:([^;]+);base64,(.*)$/.exec(url), bytes = Uint8Array.from(atob(match[2]), char => char.charCodeAt(0)), ext = match[1].split('/')[1].replace('jpeg', 'jpg'); const result = await desktop.storeImage({ ...imageOptions(tab), mode: 'copy', name: 'image.' + ext, bytes }); replacements[url] = result.url; }
  const content = assets.replaceImageUrls(original, replacements);
  if (!urls.length) return notify('当前文档没有嵌入图片');
  if (tab.editor.getMarkdown() !== original) return notify('转换期间文档有新修改，请重试');
  tab.editor.setMarkdown(content, false); onChange(tab); notify(`已转换 ${urls.length} 张图片为相对路径`);
}
const actions = {
  new() { activate(createTab({ name: `未命名${tabs.length + 1}.md` })); },
  async open() { if (desktop) { const files = await desktop.openFiles(); for (const file of files) openDocument(file); } else $('#browser-file').click(); },
  async openFolder() { if (!desktop) return notify('请使用桌面版打开本地文件夹'); const result = await desktop.openFolder(); if (result) { folder = result; $('#folder-label').textContent = basename(result.path); switchTab('files'); renderFiles(); } },
  save: () => saveTab(), saveAs: () => saveTab(current, true), async saveAll() { for (const tab of [...tabs]) { if (!tab.editor) mount(tab); if (dirtyTab(tab) && !await saveTab(tab)) break; } }, closeTab: () => closeTab(),
  async exportHTML() { try { const name = current.name, html = await exportDocument(); if (desktop) { if (await desktop.exportHTML({ html, name })) notify('HTML 导出成功'); } else download(name.replace(/\.[^.]+$/, '') + '.html', html, 'text/html;charset=utf-8'); } catch (error) { notify('导出失败：' + (error?.message || error)); } },
  async exportPDF() { try { const name = current.name, html = await exportDocument(); if (desktop) { if (await desktop.exportPDF({ html, name })) notify('PDF 导出成功'); } else window.print(); } catch (error) { notify('导出失败：' + (error?.message || error)); } },
  source: toggleSource, sidebar() { document.body.classList.toggle('sidebar-hidden'); }, outline: () => switchTab('outline'),
  focus() { const active = document.body.classList.toggle('focus-mode'); $('#focus-toggle').classList.toggle('active-mode', active); syncIllusion(theme === 'illusion-day' ? 'day' : theme === 'illusion-night' ? 'night' : null); if (active) editor.focus(); },
  typewriter() { const active = document.body.classList.toggle('typewriter-mode'); notify(`打字机模式已${active ? '开启' : '关闭'}`); editor.focus(); },
  theme() { const themes = ['github', 'night', 'newsprint', 'illusion-day', 'illusion-night', ...userThemes.map(item => `user:${item.id}`)]; setTheme(themes[(themes.indexOf(theme) + 1) % themes.length]); },
  github: () => setTheme('github'), night: () => setTheme('night'), newsprint: () => setTheme('newsprint'), 'illusion-day': () => setTheme('illusion-day'), 'illusion-night': () => setTheme('illusion-night'),
  async importTheme() {
    if (desktop?.importTheme) { const file = await desktop.importTheme(); if (file) adoptTheme(file.name, file.css); return; }
    $('#theme-file').click();
  },
  removeTheme() {
    if (!String(theme).startsWith('user:')) return;
    userThemes = userThemes.filter(item => item.id !== theme.slice(5)); saveUserThemes(); setTheme('github'); notify('已移除这个主题');
  },
  find() { $('#findbar').hidden = !$('#findbar').hidden; if (!$('#findbar').hidden) $('#find-input').focus(); }, findNext,
  replace() { const query = $('#find-input').value; if (!query) return; const text = editor.getMarkdown(), count = text.split(query).length - 1; editor.setMarkdown(replaceAllLiteral(text, query, $('#replace-input').value), false); onChange(current); $('#find-count').textContent = `已替换 ${count} 处`; },
  undo: () => editor.exec('undo'), redo: () => editor.exec('redo'), bold: () => editor.exec('bold'), italic: () => editor.exec('italic'), strike: () => editor.exec('strike'),
  underline() { if (editor.isWysiwygMode()) editor.exec('underline'); else toggleWrap('<u>', '</u>'); },
  highlight() { if (editor.isWysiwygMode()) editor.exec('highlight'); else toggleWrap('<mark>', '</mark>'); },
  paragraph() {
    if (!editor.isMarkdownMode()) { editor.exec('heading', {}); return; }
    const [start, end] = editor.getSelection(), lines = editor.getMarkdown().split('\n');
    for (let index = start[0] - 1; index <= end[0] - 1 && index < lines.length; index++) if (index >= 0) lines[index] = lines[index].replace(/^#{1,6}\s+/, '');
    editor.setMarkdown(lines.join('\n'), false); try { editor.setSelection(start, end); } catch { /* keep the normalized cursor */ }
  },
  paint() {
    if (!wysiwygView()) return notify('格式刷请先退出源代码模式');
    if (formatPainter) { cancelPaint(); syncQuickbar(); return; }
    const { state } = wysiwygView(), { $from, empty, from } = state.selection;
    const marks = empty ? state.storedMarks || $from.marks() : state.doc.resolve(from).marks();
    const parent = $from.parent;
    formatPainter = {
      marks: marks.map(mark => ({ type: mark.type.name, attrs: mark.attrs })),
      block: parent.type.name === 'heading' ? { name: 'heading', level: parent.attrs.level } : parent.type.name === 'paragraph' ? { name: 'paragraph' } : null,
    };
    document.body.classList.add('format-painting'); syncQuickbar();
  },
  clearFormat() { if (editor.isWysiwygMode()) editor.exec('clearFormat'); else editor.replaceSelection(stripInline(editor.getSelectedText() || '')); },
  emoji() { $('#table-picker').hidden = true; if ($('#emoji-panel').hidden) placeEmojiPanel(); else $('#emoji-panel').hidden = true; },
  link: () => showInsert(false), image: () => showInsert(true), closeInsert: () => $('#insert-dialog').close(),
  async localImage() { if (!desktop) return $('#image-file').click(); const tab = insertTarget?.tab || current; const result = await desktop.chooseImage(imageOptions(tab)); if (!result) return; $('#insert-dialog').close(); restoreInsertTarget(); editor.exec('addImage', { imageUrl: result.url, altText: $('#insert-text').value || '图片' }); editor.focus(); },
  h1: () => editor.exec('heading', { level: 1 }), h2: () => editor.exec('heading', { level: 2 }), h3: () => editor.exec('heading', { level: 3 }),
  quote: () => editor.exec('blockQuote'), bullet: () => editor.exec('bulletList'), ordered: () => editor.exec('orderedList'), task: () => editor.exec('taskList'),
  code: () => editor.exec('codeBlock'),
  flowchart: () => insertDiagram(FLOWCHART),
  sequence: () => insertDiagram(SEQUENCE),
  classDiagram: () => insertDiagram(CLASS_DIAGRAM),
  stateDiagram: () => insertDiagram(STATE),
  gantt: () => insertDiagram(GANTT),
  pie: () => insertDiagram(PIE),
  mindmap: () => insertDiagram(MINDMAP),
  dot: () => insertDiagram(DOT, 'dot'),
  xychart: () => insertDiagram(XYCHART),
  table() {
    $('#emoji-panel').hidden = true;
    if (!$('#table-picker').hidden) { tablePickerToken++; $('#table-picker').hidden = true; return; }
    tableHover = { rows: 2, cols: 3 };
    paintTablePicker();
    const token = ++tablePickerToken;
    setTimeout(() => { if (token === tablePickerToken) placeTablePicker(); }, 0);
  },
  hr() { collapseCursor(); editor.exec('hr'); },
  footnote: () => showFootnote(), closeFootnote: () => $('#footnote-dialog').close(),
  settings: () => $('#settings').showModal(), imageSettings: () => $('#image-settings').showModal(), closeImageSettings: () => $('#image-settings').close(),
  async imageRoot() { if (!desktop || !current.path) return notify('请先保存文档'); const tab = current, root = await desktop.chooseImageRoot(tab.path); if (root) { tab.imageRoot = root; if (tab === current) { $('#image-root-label').textContent = root; refreshImages(); } } },
  async resetImageRoot() { if (!desktop || !current.path) return; await desktop.resetImageRoot(current.path); current.imageRoot = null; $('#image-root-label').textContent = '使用 Markdown 所在目录'; refreshImages(); },
  revealImages: () => current.path ? desktop?.revealImages(current.path) : notify('请先保存文档'), convertImages: convertEmbeddedImages,
  help: () => notify('Ctrl+S 保存 · Ctrl+Tab 切换标签 · Ctrl+W 关闭标签 · Ctrl+/ 源码 · 段落菜单可插入流程图、时序图和关系图，点击图形可改源码'),
};
function insertDiagram(body, language = 'mermaid') {
  const source = String(body || '').replace(/\r\n/g, '\n').trim();
  if (!source) return;
  const fence = language === 'dot' || language === 'graphviz' ? 'dot' : 'mermaid';
  if (editor.isMarkdownMode()) {
    const [cursor] = editor.getSelection();
    const line = editor.getMarkdown().split('\n')[cursor[0] - 1] || '';
    const lead = cursor[1] === 1 || !line.trim() ? '' : '\n\n';
    editor.insertText(`${lead}\`\`\`${fence}\n${source}\n\`\`\`\n`);
    editor.focus();
    return;
  }
  const view = wysiwygView();
  const tr = view && buildMermaidInsert(view.state, source, fence);
  if (!tr) return notify('请把光标放在正文段落里，再插入图形');
  try { view.dispatch(tr); } catch { return notify('请把光标放在正文段落里，再插入图形'); }
  view.focus();
}
function refreshImages() { const selection = editor.getSelection(); loading = true; editor.setMarkdown(editor.getMarkdown(), false); loading = false; try { editor.setSelection(...selection); } catch {} renderNotes(); }
for (const command of ['addRowToUp', 'addRowToDown', 'removeRow', 'addColumnToLeft', 'addColumnToRight', 'removeColumn', 'moveRowUp', 'moveRowDown', 'moveColumnLeft', 'moveColumnRight', 'removeTable']) actions[command] = () => tableCommand(command);
for (const align of ['left', 'center', 'right']) actions[`align-${align}`] = () => tableCommand('alignColumn', { align });
function adoptTheme(name, css) {
  if (typeof css !== 'string' || !css.trim()) return notify('这个 CSS 文件是空的');
  if (css.length > 1500000) return notify('主题文件超过 1.5 MB');
  const item = { id: `t${Date.now().toString(36)}`, name: themeTitle(css, name || '自定义主题'), css };
  userThemes.push(item); saveUserThemes(); setTheme(`user:${item.id}`);
  notify(`已导入「${item.name}」。CSS 可设置 --paper、--side、--ink、--muted、--line、--hover、--accent，也可用 url() 指定背景图。`);
}
function themeMenu() {
  const items = [['GitHub · 纯白','github'],['Night · 夜间','night'],['Newsprint · 纸张','newsprint'],['幻梦 · 白天','illusion-day'],['幻梦 · 黑夜','illusion-night']];
  if (userThemes.length) items.push([]);
  for (const item of userThemes) items.push([item.name, `user:${item.id}`]);
  items.push([], ['导入 CSS 主题…','importTheme']);
  if (String(theme).startsWith('user:')) items.push(['移除这个主题','removeTheme']);
  return items;
}
async function run(action) { $('#dropdown').hidden = true; try { if (String(action).startsWith('user:')) setTheme(action); else await actions[action]?.(); } catch (error) { console.error(error); notify(`操作失败：${error.message}`); } }
const menus = {
  file: [['新建文档','new','Ctrl+N'],['打开…','open','Ctrl+O'],['打开文件夹…','openFolder'],['关闭当前标签页','closeTab','Ctrl+W'],[],['保存','save','Ctrl+S'],['另存为…','saveAs','Ctrl+Shift+S'],['保存全部','saveAll','Ctrl+Alt+S'],[],['导出 HTML…','exportHTML'],['导出 PDF…','exportPDF']],
  edit: [['撤销','undo','Ctrl+Z'],['重做','redo','Ctrl+Shift+Z'],[],['查找和替换','find','Ctrl+F'],['偏好设置','settings']],
  paragraph: [['一级标题','h1'],['二级标题','h2'],['三级标题','h3'],[],['引用','quote'],['无序列表','bullet'],['有序列表','ordered'],['任务列表','task'],[],['代码块','code'],['流程图','flowchart'],['时序图','sequence'],['类图','classDiagram'],['状态图','stateDiagram'],['甘特图','gantt'],['饼图','pie'],['思维导图','mindmap'],['关系图','dot'],['图表','xychart'],['表格','table'],['插入脚注…','footnote'],['水平分割线','hr']],
  format: [['加粗','bold','Ctrl+B'],['斜体','italic','Ctrl+I'],['下划线','underline'],['删除线','strike'],['高亮','highlight'],['清除格式','clearFormat'],[],['插入链接','link','Ctrl+K'],['插入图片','image'],['图片路径管理…','imageSettings'],['插入脚注…','footnote']],
  table: [['上方插入行','addRowToUp'],['下方插入行','addRowToDown'],['删除行','removeRow'],['左侧插入列','addColumnToLeft'],['右侧插入列','addColumnToRight'],['删除列','removeColumn'],[],['上移当前行','moveRowUp'],['下移当前行','moveRowDown'],['左移当前列','moveColumnLeft'],['右移当前列','moveColumnRight'],[],['列左对齐','align-left'],['列居中','align-center'],['列右对齐','align-right'],['删除整个表格','removeTable']],
  view: [['源代码模式','source','Ctrl+/'],['专注模式','focus','F8'],['打字机模式','typewriter','F9'],[],['显示 / 隐藏侧边栏','sidebar','Ctrl+Shift+L'],['文档大纲','outline']],
  help: [['快捷键与使用说明','help'],['偏好设置','settings']],
};
$('#topbar').addEventListener('mousedown', event => { if (event.target.closest('button')) event.preventDefault(); });
$('#table-tools').addEventListener('mousedown', event => event.preventDefault());
$('#quickbar').addEventListener('mousedown', event => event.preventDefault());
$('#emoji-panel').addEventListener('mousedown', event => event.preventDefault());
$('#table-picker').addEventListener('mousedown', event => { if (!event.target.closest('input, label')) event.preventDefault(); });
for (const char of EMOJIS) { const button = document.createElement('button'); button.type = 'button'; button.dataset.emoji = char; button.textContent = char; $('#emoji-panel').append(button); }
for (let row = 1; row <= TABLE_ROWS; row++) {
  for (let col = 1; col <= TABLE_COLS; col++) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.row = String(row);
    button.dataset.col = String(col);
    button.setAttribute('aria-label', `插入 ${row} 行 ${col} 列表格`);
    button.addEventListener('mouseenter', () => { tableHover = { rows: row, cols: col }; paintTablePicker(); });
    button.addEventListener('focus', () => { tableHover = { rows: row, cols: col }; paintTablePicker(); });
    button.addEventListener('click', () => insertPickedTable(row, col));
    $('#table-grid').append(button);
  }
}
$('#table-grid').addEventListener('mouseleave', () => { tableHover = { rows: 0, cols: 0 }; paintTablePicker(); });
paintTablePicker();
$('#dropdown').addEventListener('mousedown', event => event.preventDefault());
document.addEventListener('mouseup', event => {
  if (!formatPainter) return;
  if (event.target.closest('#quickbar, #emoji-panel, #table-picker, #dropdown, #topbar, #sidebar, footer, dialog')) return;
  if (!event.target.closest('.toastui-editor-ww-container')) { cancelPaint(); syncQuickbar(); return; }
  setTimeout(applyFormatPainter, 0);
});
document.addEventListener('click', event => {
  const picked = event.target.closest('[data-emoji]');
  if (picked) { $('#emoji-panel').hidden = true; editor.focus(); editor.insertText(picked.dataset.emoji); return; }
  const note = event.target.closest('[data-footnote]'); if (note) { showFootnote(note.dataset.footnote); return; }
  const menuButton = event.target.closest('button[data-menu]');
  if (menuButton) {
    const dropdown = $('#dropdown'), name = menuButton.dataset.menu; if (!dropdown.hidden && dropdown.dataset.currentMenu === name) { dropdown.hidden = true; return; }
    dropdown.replaceChildren(); dropdown.dataset.currentMenu = name;
    (name === 'theme' ? themeMenu() : menus[name]).forEach(([label, action, key]) => { if (!label) return dropdown.append(document.createElement('hr')); const button = document.createElement('button'); button.textContent = label; if (key) { const kbd = document.createElement('kbd'); kbd.textContent = key; button.append(kbd); } button.onclick = () => run(action); dropdown.append(button); });
    const rect = menuButton.getBoundingClientRect(); dropdown.style.left = `${Math.min(rect.left, innerWidth - 240)}px`; dropdown.style.top = `${rect.bottom}px`; dropdown.hidden = false; return;
  }
  const button = event.target.closest('[data-action]'); if (button) void run(button.dataset.action);
  const tab = event.target.closest('[data-tab]'); if (tab) switchTab(tab.dataset.tab);
  if (!event.target.closest('#dropdown')) $('#dropdown').hidden = true;
  if (!event.target.closest('#emoji-panel, [data-action="emoji"]')) $('#emoji-panel').hidden = true;
  if (!event.target.closest('#table-picker, [data-action="table"]')) $('#table-picker').hidden = true;
});
$('#browser-file').onchange = async event => { for (const file of event.target.files) activate(createTab({ name: file.name, content: await file.text() })); event.target.value = ''; };
$('#theme-file').onchange = async event => { const file = event.target.files[0]; if (file) adoptTheme(file.name.replace(/\.css$/i, ''), await file.text()); event.target.value = ''; };
$('#insert-form').onsubmit = async event => {
  event.preventDefault(); const url = $('#insert-url').value.trim();
  if (!insertImage && !/^https?:\/\//i.test(url)) return notify('请输入 http 或 https 地址');
  if (insertImage && /^(?!https?:|data:image\/)[a-z]+:/i.test(url) && !/^[a-z]:[\\/]/i.test(url)) return notify('不支持此图片地址');
  const label = $('#insert-text').value || (insertImage ? '图片' : url); $('#insert-dialog').close(); restoreInsertTarget(); editor.focus();
  try { if (insertImage) { if (!/^(https?:|data:)/i.test(url)) await resolveImage(current, url); editor.exec('addImage', { imageUrl: url, altText: label }); } else editor.exec('addLink', { linkUrl: url, linkText: label }); } catch(error) { notify(error.message); }
};
$('#image-file').onchange = async event => { const file = event.target.files[0]; if (file) await insertBlob(insertTarget?.tab || current, file, (url, name) => { $('#insert-dialog').close(); restoreInsertTarget(); editor.exec('addImage', { imageUrl: url, altText: name }); }); event.target.value = ''; };
$('#find-input').oninput = () => { searchIndex = -1; const query = $('#find-input').value; $('#find-count').textContent = query ? `${editor.getMarkdown().split(query).length - 1} 处匹配` : ''; };
$('#find-input').onkeydown = event => { if (event.key === 'Enter') { event.preventDefault(); findNext(); } };
$('#auto-save').addEventListener('change', () => { for (const tab of tabs) scheduleAutoSave(tab); syncUI(); });
desktop?.onMenu(action => {
  if (action !== 'saveBeforeClose') return run(action);
  void (async () => {
    let success = false;
    try {
      for (const tab of [...tabs]) {
        if (tab.saving) await tab.saving;
        if (!tab.editor) mount(tab);
        if (dirtyTab(tab) && !await saveTab(tab)) return;
      }
      success = tabs.every(tab => !dirtyTab(tab));
      persist();
      await desktop.setDirty(!success);
    } finally { await desktop.finishCloseSave(success); }
  })();
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') { $('#findbar').hidden = true; $('#dropdown').hidden = true; $('#emoji-panel').hidden = true; $('#table-picker').hidden = true; if (formatPainter) { cancelPaint(); syncQuickbar(); } }
  const ctrl = event.ctrlKey || event.metaKey, key = event.key.toLowerCase();
  if (ctrl && event.key === 'Tab') { event.preventDefault(); const index = tabs.indexOf(current); activate(tabs[(index + (event.shiftKey ? tabs.length - 1 : 1)) % tabs.length]); return; }
  if (desktop) return;
  const shortcuts = { n: 'new', o: 'open', w: 'closeTab', s: event.shiftKey ? 'saveAs' : event.altKey ? 'saveAll' : 'save', '/': 'source', f: 'find', k: 'link' };
  const action = ctrl ? (event.shiftKey && key === 'l' ? 'sidebar' : shortcuts[key]) : event.key === 'F8' ? 'focus' : event.key === 'F9' ? 'typewriter' : null;
  if (action) { event.preventDefault(); void run(action); }
});
document.addEventListener('selectionchange', () => {
  syncQuickbar();
  if (!current) return;
  const selection = window.getSelection(), anchor = selection?.anchorNode, root = activeRoot();
  if (!anchor || !root?.contains(anchor)) return;
  const element = anchor.nodeType === Node.ELEMENT_NODE ? anchor : anchor.parentElement;
  $('#table-tools').hidden = !element.closest('td,th');
  if (!selection.isCollapsed || !document.body.matches('.focus-mode,.typewriter-mode')) return;
  let block = element; while (block && block.parentElement !== root) block = block.parentElement;
  if (!block || block.classList.contains('focused-block')) return;
  root.querySelectorAll('.focused-block').forEach(item => item.classList.remove('focused-block')); block.classList.add('focused-block');
  if (document.body.classList.contains('typewriter-mode')) block.scrollIntoView({ block: 'center', behavior: 'smooth' });
});
window.addEventListener('beforeunload', event => { persist(); if (!desktop && tabs.some(dirtyTab)) { event.preventDefault(); event.returnValue = ''; } });
async function start() {
  const entries = saved?.tabs?.length ? saved.tabs.slice(0, 100) : [{ id: legacy?.id || 'welcome', name: legacy?.name || '开始写作.md', content: legacy?.content ?? welcome, baseline: legacy?.baseline ?? legacy?.content ?? welcome }];
  let diskFiles = []; if (desktop) diskFiles = await desktop.restoreDocuments(entries.map(entry => entry.path).filter(Boolean));
  for (const entry of entries) {
    const tab = createTab(entry), disk = diskFiles.find(file => samePath(file.path, tab.path)), wasDirty = !sameText(tab.content, tab.baseline);
    tab.recoveredDirty = wasDirty;
    if (disk) {
      tab.imageRoot = disk.imageRoot; tab.path = disk.path;
      if (!wasDirty || sameText(tab.content, disk.content)) { tab.content = disk.content; tab.baseline = disk.content; tab.diskContent = disk.content; tab.recoveredDirty = false; }
      else {
        if (!tab.baseline) tab.baseline = disk.content;
        tab.recoveredDirty = true;
        if (!sameText(disk.content, tab.diskContent)) tab.saveError = '恢复的草稿与磁盘不同，请另存为或重新打开磁盘版本';
      }
    } else adoptDraftBaseline(tab);
  }
  activate(tabs.find(tab => tab.id === saved?.active) || tabs[0]);
  for (const tab of tabs) if (!tab.editor && tab.recoveredDirty) mount(tab);
  syncUI();
  if (desktop) { desktop.onOpenFile(file => { folder = null; openDocument(file); void desktop.filePresented(file.path); }); await desktop.rendererReady(); }
}
void start().catch(error => { console.error(error); notify('恢复文档失败：' + error.message); if (!current) activate(createTab({ content: welcome })); });
