import Viewer from '@toast-ui/editor/dist/toastui-editor-viewer';
import DOMPurify from 'dompurify';

// Keep definitions outside the WYSIWYG model: Toast UI otherwise strips the
// indentation of continuation paragraphs. Source mode still edits standard MD.
export function splitFootnotes(markdown) {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n'), body = [], notes = [];
  let fence = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i], marker = /^ {0,3}(`{3,}|~{3,})/.exec(line);
    if (marker) {
      if (!fence) fence = marker[1];
      else if (marker[1][0] === fence[0] && marker[1].length >= fence.length && /^ {0,3}(`+|~+)\s*$/.test(line)) fence = null;
      body.push(line); continue;
    }
    const match = !fence && /^ {0,3}\[\^([^\]\s]+)\]:[ \t]*(.*)$/.exec(line);
    if (!match) { body.push(line); continue; }
    const raw = [line], content = [match[2]];
    while (i + 1 < lines.length) {
      const next = lines[i + 1];
      if (/^( {4}|\t)/.test(next)) { raw.push(next); content.push(next.replace(/^( {4}|\t)/, '')); i++; }
      else if (!next.trim() && /^( {4}|\t)/.test(lines[i + 2] || '')) { raw.push(next); content.push(''); i++; }
      else break;
    }
    notes.push({ id: match[1], content: content.join('\n'), raw: raw.join('\n') });
  }
  return { body: body.join('\n').trimEnd(), notes };
}

export function joinFootnotes(body, notes) {
  return [body.trimEnd(), ...notes.map(note => note.raw)].filter(Boolean).join('\n\n');
}

export function noteDefinition(id, content) {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  return { id, content, raw: `[^${id}]: ${lines[0]}${lines.slice(1).map(line => '\n    ' + line).join('')}` };
}

export function renderMarkdown(markdown) {
  const el = document.createElement('div');
  const viewer = new Viewer({ el, initialValue: markdown, usageStatistics: false, customHTMLSanitizer: html => DOMPurify.sanitize(html) });
  const html = el.querySelector('.toastui-editor-contents')?.innerHTML || el.innerHTML;
  viewer.destroy();
  const clean = document.createElement('div'); clean.innerHTML = DOMPurify.sanitize(html);
  clean.querySelectorAll('[data-nodeid]').forEach(node => node.removeAttribute('data-nodeid'));
  return clean.innerHTML;
}

export function footnoteHTML(body, notes) {
  const root = document.createElement('div'); root.innerHTML = renderMarkdown(body);
  const definitions = new Map(notes.map(note => [note.id, note]));
  const order = [], counts = new Map();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = []; while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const node of nodes) {
    if (node.parentElement.closest('code,pre,a,script,style')) continue;
    const text = node.textContent, matches = [...text.matchAll(/(?<!\\)\[\^([^\]\s]+)\]/g)].filter(m => definitions.has(m[1]));
    if (!matches.length) continue;
    const fragment = document.createDocumentFragment(); let offset = 0;
    for (const match of matches) {
      fragment.append(document.createTextNode(text.slice(offset, match.index)));
      const id = match[1]; if (!order.includes(id)) order.push(id);
      const number = order.indexOf(id) + 1, count = (counts.get(id) || 0) + 1; counts.set(id, count);
      const sup = document.createElement('sup'), a = document.createElement('a');
      a.textContent = String(number); a.href = `#fn-${number}`; a.id = `fnref-${number}-${count}`;
      sup.append(a); fragment.append(sup); offset = match.index + match[0].length;
    }
    fragment.append(document.createTextNode(text.slice(offset))); node.replaceWith(fragment);
  }
  // Retain unreferenced definitions as well, so an export never drops a note.
  for (const note of notes) if (!order.includes(note.id)) order.push(note.id);
  if (order.length) {
    const section = document.createElement('section'); section.className = 'footnotes'; section.append(document.createElement('hr'));
    const list = document.createElement('ol');
    order.forEach((id, index) => {
      const li = document.createElement('li'); li.id = `fn-${index + 1}`;
      li.innerHTML = renderMarkdown(definitions.get(id).content);
      for (let i = 1; i <= (counts.get(id) || 0); i++) { const a = document.createElement('a'); a.href = `#fnref-${index + 1}-${i}`; a.textContent = ' ↩'; li.append(a); }
      list.append(li);
    });
    section.append(list); root.append(section);
  }
  return DOMPurify.sanitize(root.innerHTML);
}

export function withFootnotes(raw) {
  let notes = [];
  return new Proxy(raw, { get(target, key) {
    if (key === 'getNotes') return () => target.isMarkdownMode() ? splitFootnotes(target.getMarkdown()).notes : notes;
    if (key === 'getMarkdown') return () => target.isMarkdownMode() ? target.getMarkdown() : joinFootnotes(target.getMarkdown(), notes);
    if (key === 'setMarkdown') return (markdown, cursorToEnd = false) => {
      const parsed = splitFootnotes(markdown); notes = parsed.notes;
      target.setMarkdown(target.isMarkdownMode() ? markdown : parsed.body, cursorToEnd);
      target.exec('historyBoundary');
    };
    if (key === 'setNotes') return value => { notes = value; };
    if (key === 'getHTML') return () => { const parsed = splitFootnotes(target.isMarkdownMode() ? target.getMarkdown() : joinFootnotes(target.getMarkdown(), notes)); return footnoteHTML(parsed.body, parsed.notes); };
    if (key === 'changeMode') return (mode, withoutFocus = false) => {
      if (mode === target.mode) return;
      const selection = target.getSelection();
      const mapped = target.convertPosToMatchEditorMode(selection[0], selection[1], mode);
      const markdown = target.isMarkdownMode() ? target.getMarkdown() : joinFootnotes(target.getMarkdown(), notes);
      const parsed = splitFootnotes(markdown); notes = parsed.notes;
      target.changeMode(mode, true);
      target.setMarkdown(mode === 'markdown' ? markdown : parsed.body, false);
      target.exec('historyBoundary');
      try { target.setSelection(mapped[0], mapped[1]); } catch { target.moveCursorToStart(false); }
      if (!withoutFocus) target.focus();
    };
    const value = target[key]; return typeof value === 'function' ? value.bind(target) : value;
  } });
}
