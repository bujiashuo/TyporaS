import { TextSelection } from 'prosemirror-state';
import { diagramEngine, isDiagramLanguage } from './diagrams.js';
import { watchMermaid } from './mermaid-render.js';

const blocks = new Set();

function blocked(state) {
  const { $from } = state.selection;
  for (let depth = $from.depth; depth > 0; depth--) {
    const name = $from.node(depth).type.name;
    if (name === 'codeBlock' || name.startsWith('table')) return true;
  }
  return false;
}

export function buildMermaidInsert(state, source, language = 'mermaid') {
  const type = state.schema.nodes.codeBlock;
  const paragraph = state.schema.nodes.paragraph;
  const text = String(source || '').replace(/\r\n/g, '\n').trim();
  const fence = diagramEngine(language) === 'dot' ? 'dot' : diagramEngine(language) === 'mermaid' ? 'mermaid' : '';
  if (!type || !paragraph || !text || !fence || blocked(state)) return null;
  const { $from } = state.selection;
  if (!$from.parent.isTextblock) return null;
  const node = type.create({ language: fence }, state.schema.text(text));
  let tr = state.tr;
  let pos;
  if ($from.parent.content.size === 0) {
    pos = $from.before();
    const slot = state.doc.resolve(pos);
    if (!slot.parent.canReplaceWith(slot.index(), slot.index() + 1, type)) return null;
    tr = tr.replaceWith(pos, pos + $from.parent.nodeSize, node);
  } else {
    const parent = $from.node(-1);
    const index = $from.index(-1);
    if (!parent.canReplaceWith(index + 1, index + 1, type)) return null;
    pos = $from.after();
    tr = tr.insert(pos, node);
  }
  const after = pos + node.nodeSize;
  const spot = tr.doc.resolve(after);
  if (spot.nodeAfter?.isTextblock) return tr.setSelection(TextSelection.create(tr.doc, after + 1)).scrollIntoView();
  if (!spot.nodeAfter && spot.parent.canReplaceWith(spot.index(), spot.index(), paragraph)) {
    tr = tr.insert(after, paragraph.create());
    return tr.setSelection(TextSelection.create(tr.doc, after + 1)).scrollIntoView();
  }
  return tr.setSelection(TextSelection.near(tr.doc.resolve(after), 1)).scrollIntoView();
}

export function syncMermaidFocus(view) {
  const { from, to } = view.state.selection;
  for (const block of blocks) {
    if (block.view !== view) continue;
    const pos = block.getPos();
    if (typeof pos !== 'number') continue;
    block.setEditing(from > pos && to < pos + block.size());
  }
}

export function codeBlockNodeView(node, view, getPos) {
  let current = node;
  const dom = document.createElement('div');
  dom.className = 'toastui-editor-ww-code-block';
  const pre = document.createElement('pre');
  const code = document.createElement('code');
  pre.append(code);
  dom.append(pre);
  let frame = null;
  let caption = null;
  let canvas = null;
  let error = null;
  let hint = null;
  if (isDiagramLanguage(node.attrs.language)) {
    frame = document.createElement('div');
    frame.className = 'mermaid-frame';
    frame.contentEditable = 'false';
    caption = document.createElement('p');
    caption.className = 'mermaid-caption';
    canvas = document.createElement('div');
    canvas.className = 'mermaid-canvas';
    error = document.createElement('p');
    error.className = 'mermaid-error';
    error.hidden = true;
    hint = document.createElement('p');
    hint.className = 'mermaid-hint';
    hint.textContent = '点击图表可编辑源码';
    frame.append(caption, canvas, error, hint);
    dom.insertBefore(frame, pre);
  }

  function language() { return current.attrs.language || ''; }
  function diagram() { return isDiagramLanguage(language()); }
  function paintChrome() {
    const lang = language();
    dom.setAttribute('data-language', lang || 'text');
    if (lang) code.setAttribute('data-language', lang);
    else code.removeAttribute('data-language');
    dom.classList.toggle('mermaid-block', diagram());
    dom.classList.toggle('diagram-dot', diagramEngine(lang) === 'dot');
  }

  let live = null;
  let inputWrap = null;
  let closing = false;
  const block = {
    view,
    getPos,
    size: () => current.nodeSize,
    setEditing(on) { dom.classList.toggle('mermaid-editing', on); },
  };

  function openLanguageEditor() {
    if (inputWrap) return;
    closing = false;
    inputWrap = document.createElement('span');
    inputWrap.className = 'toastui-editor-ww-code-block-language';
    const input = document.createElement('input');
    input.type = 'text';
    input.value = language();
    input.setAttribute('aria-label', '代码块语言');
    inputWrap.append(input);
    view.dom.parentElement.append(inputWrap);
    const rect = dom.getBoundingClientRect();
    inputWrap.style.top = `${rect.top + 8}px`;
    inputWrap.style.left = `${Math.max(8, rect.right - 150)}px`;
    inputWrap.style.width = '130px';
    input.addEventListener('keydown', event => {
      if (event.key === 'Enter') { event.preventDefault(); commitLanguage(input.value); }
      if (event.key === 'Escape') { event.preventDefault(); closeLanguage(); view.focus(); }
    });
    input.addEventListener('blur', () => commitLanguage(input.value));
    setTimeout(() => input.focus(), 0);
  }
  function closeLanguage() {
    closing = true;
    inputWrap?.remove();
    inputWrap = null;
  }
  function commitLanguage(value) {
    if (closing) return;
    closeLanguage();
    const pos = getPos();
    const next = value.trim();
    if (typeof pos !== 'number' || next === language()) return;
    view.dispatch(view.state.tr.setNodeMarkup(pos, null, { ...current.attrs, language: next || null }));
    view.focus();
  }
  function enterSource(event) {
    if (dom.classList.contains('mermaid-editing')) return;
    const pos = getPos();
    if (typeof pos !== 'number') return;
    event.preventDefault();
    const target = Math.min(pos + current.nodeSize - 1, pos + 1);
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, target)).scrollIntoView());
    view.focus();
  }

  paintChrome();
  if (diagram()) {
    blocks.add(block);
    live = watchMermaid({
      caption, canvas, error, hint,
      language,
      read: () => current.textContent,
      onStatus(status) { dom.classList.toggle('mermaid-invalid', status === 'error'); },
    });
    frame.addEventListener('mousedown', enterSource);
  }
  dom.addEventListener('mousedown', event => {
    if (event.target !== dom) return;
    if (getComputedStyle(dom, '::after').backgroundImage === 'none') return;
    event.preventDefault();
    event.stopPropagation();
    openLanguageEditor();
  });

  return {
    dom,
    contentDOM: code,
    update(next) {
      if (next.type !== current.type) return false;
      if ((next.attrs.language || '') !== language()) return false;
      current = next;
      live?.update();
      return true;
    },
    ignoreMutation(mutation) { return !code.contains(mutation.target); },
    stopEvent(event) { return !!frame && frame.contains(event.target); },
    destroy() {
      blocks.delete(block);
      live?.destroy();
      closeLanguage();
      frame?.removeEventListener('mousedown', enterSource);
    },
  };
}
