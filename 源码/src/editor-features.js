import { closeHistory } from 'prosemirror-history';
import { toggleMark, wrapIn } from 'prosemirror-commands';
import { liftTarget } from 'prosemirror-transform';
import { codeBlockNodeView, syncMermaidFocus } from './mermaid-view.js';

function imageMarkdown(node) {
  return `![${node.attrs.altText || ''}](${node.attrs.imageUrl || ''})`;
}
function soleImage(state) {
  const { selection } = state;
  if (selection.empty) return null;
  if (selection.node?.type.name === 'image') return { node: selection.node, pos: selection.from };
  let found = null, blocked = false;
  state.doc.nodesBetween(selection.from, selection.to, (node, pos) => {
    if (blocked) return false;
    if (node.type.name === 'image') {
      if (found) blocked = true;
      else found = { node, pos };
      return false;
    }
    if (node.isText) {
      const start = Math.max(0, selection.from - pos), end = Math.min(node.text.length, selection.to - pos);
      if (end > start) blocked = true;
    } else if (node.isLeaf) blocked = true;
  });
  return blocked ? null : found;
}
function rasterize(img) {
  if (!img || img.nodeName !== 'IMG' || !img.complete || !img.naturalWidth) return Promise.resolve(null);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    canvas.getContext('2d').drawImage(img, 0, 0);
    return new Promise(resolve => canvas.toBlob(blob => resolve(blob), 'image/png'));
  } catch { return Promise.resolve(null); }
}
function publishImage(img, html, text) {
  return rasterize(img).then(async blob => {
    if (!blob || blob.size > 20 * 1024 * 1024) return;
    const bytes = new Uint8Array(await blob.arrayBuffer());
    if (window.desktop?.copyImage) { await window.desktop.copyImage({ bytes, html, text }); return; }
    if (!navigator.clipboard?.write || !window.ClipboardItem) return;
    await navigator.clipboard.write([new ClipboardItem({
      'image/png': blob,
      'text/html': new Blob([html], { type: 'text/html' }),
      'text/plain': new Blob([text], { type: 'text/plain' }),
    })]);
  }).catch(() => {});
}
// Use the editor's supplied ProseMirror classes so plugins share its schema.
export function featuresPlugin(tab, resolveImage) {
  return ({ pmState: { Plugin, TextSelection, Selection }, pmView: { Decoration, DecorationSet }, pmModel: { Fragment } }) => {
    function allowImageSelection(view) {
      const spec = view.state.schema.nodes.image?.spec;
      if (spec) spec.selectable = true;
    }
    function selectImage(view, pos) {
      allowImageSelection(view);
      let selection;
      try { selection = Selection.fromJSON(view.state.doc, { type: 'node', anchor: pos }); } catch { return; }
      if (!view.state.selection.eq(selection)) view.dispatch(view.state.tr.setSelection(selection).scrollIntoView());
      view.focus();
    }
    function copyImage(view, event) {
      const picked = soleImage(view.state);
      if (!picked || !event.clipboardData || typeof view.serializeForClipboard !== 'function') return false;
      const { dom, text } = view.serializeForClipboard(view.state.selection.content());
      const plain = text || imageMarkdown(picked.node);
      event.preventDefault();
      event.clipboardData.setData('text/html', dom.innerHTML);
      event.clipboardData.setData('text/plain', plain);
      const nodeDom = view.nodeDOM(picked.pos);
      void publishImage(nodeDom?.nodeName === 'IMG' ? nodeDom : nodeDom?.querySelector?.('img'), dom.innerHTML, plain);
      if (event.type === 'cut') view.dispatch(view.state.tr.deleteSelection().scrollIntoView());
      return true;
    }
    function moveTable(axis, delta) {
      return (_payload, state, dispatch) => {
        const $pos = state.selection.$from;
        let depth = $pos.depth;
        while (depth > 0 && !/table(Head|Body)Cell/.test($pos.node(depth).type.name)) depth--;
        if (!depth) return false;
        const rowDepth = depth - 1, groupDepth = depth - 2, tableDepth = depth - 3;
        const table = $pos.node(tableDepth), rowIndex = $pos.index(groupDepth), colIndex = $pos.index(rowDepth);
        let merged = false;
        table.descendants(node => { if (node.attrs.colspan > 1 || node.attrs.rowspan > 1) merged = true; });
        if (merged) return false;
        const groupIndex = $pos.index(tableDepth), tablePos = $pos.before(tableDepth);
        if (axis === 'row' && (groupIndex === 0 || rowIndex + delta < 0 || rowIndex + delta >= $pos.node(groupDepth).childCount)) return false;
        if (axis === 'column' && (colIndex + delta < 0 || colIndex + delta >= $pos.node(rowDepth).childCount)) return false;
        const groups = [];
        table.forEach((group, _, gi) => {
          const rows = [];
          group.forEach(row => {
            if (axis === 'column') {
              const cells = []; row.forEach(cell => cells.push(cell));
              [cells[colIndex], cells[colIndex + delta]] = [cells[colIndex + delta], cells[colIndex]];
              rows.push(row.copy(Fragment.fromArray(cells)));
            } else rows.push(row);
          });
          if (axis === 'row' && gi === groupIndex) [rows[rowIndex], rows[rowIndex + delta]] = [rows[rowIndex + delta], rows[rowIndex]];
          groups.push(group.copy(Fragment.fromArray(rows)));
        });
        const next = table.copy(Fragment.fromArray(groups));
        const tr = state.tr.replaceWith(tablePos, tablePos + table.nodeSize, next);
        const ri = rowIndex + (axis === 'row' ? delta : 0), ci = colIndex + (axis === 'column' ? delta : 0);
        let pos = tablePos + 1; for (let i = 0; i < groupIndex; i++) pos += next.child(i).nodeSize;
        const group = next.child(groupIndex); pos++; for (let i = 0; i < ri; i++) pos += group.child(i).nodeSize;
        const row = group.child(ri); pos++; for (let i = 0; i < ci; i++) pos += row.child(i).nodeSize;
        dispatch(tr.setSelection(TextSelection.near(tr.doc.resolve(pos + 1))).scrollIntoView()); return true;
      };
    }
    function insertTable(payload, state, dispatch) {
      const rowCount = Math.max(1, Math.min(8, Number(payload?.rowCount) || 2));
      const columnCount = Math.max(1, Math.min(10, Number(payload?.columnCount) || 3));
      const header = payload?.header !== false;
      const $from = state.selection.$from;
      for (let depth = $from.depth; depth > 0; depth--) if ($from.node(depth).type.name === 'table') return false;
      const { table, tableHead, tableBody, tableRow, tableHeadCell, tableBodyCell, paragraph } = state.schema.nodes;
      if (!table || !tableHead || !tableBody || !tableRow || !tableHeadCell || !tableBodyCell || !paragraph) return false;
      const marker = '\u2063';
      const makeCell = (isHead, text) => (isHead ? tableHeadCell : tableBodyCell).create(null, text ? paragraph.create(null, state.schema.text(text)) : paragraph.create());
      const makeRow = (isHead, markFirst) => {
        const cells = [];
        for (let index = 0; index < columnCount; index++) cells.push(makeCell(isHead, markFirst && index === 0 ? marker : ''));
        return tableRow.create(null, cells);
      };
      const bodyRows = Math.max(1, rowCount - 1);
      let node;
      try {
        node = table.create(null, [
          tableHead.create(null, makeRow(header, true)),
          tableBody.create(null, Array.from({ length: bodyRows }, () => makeRow(false, false))),
        ]);
      } catch { return false; }
      if (!dispatch) return true;
      try {
        let tr = state.tr.replaceSelectionWith(node);
        let markerPos = null;
        tr.doc.descendants((child, pos) => {
          if (markerPos != null) return false;
          if (child.isText && child.text === marker) markerPos = pos;
        });
        if (markerPos != null) tr = tr.delete(markerPos, markerPos + 1).setSelection(TextSelection.create(tr.doc, markerPos));
        dispatch(tr.scrollIntoView());
      } catch { return false; }
      return true;
    }
    function toggle(name) {
      return (_payload, state, dispatch) => {
        const type = state.schema.marks[name];
        return type ? toggleMark(type)(state, dispatch) : false;
      };
    }
    function sharedQuote($from, $to) {
      const limit = Math.min($from.depth, $to.depth);
      for (let depth = limit; depth > 0; depth--) {
        const node = $from.node(depth);
        if (node === $to.node(depth) && node.type.name === 'blockQuote') return node;
      }
      return null;
    }
    function toggleBlockQuote(_payload, state, dispatch) {
      const { $from, $to } = state.selection;
      const quote = sharedQuote($from, $to);
      if (quote) {
        const range = $from.blockRange($to, node => node === quote);
        const target = range && liftTarget(range);
        if (!range || target == null) return false;
        if (dispatch) dispatch(state.tr.lift(range, target).scrollIntoView());
        return true;
      }
      const type = state.schema.nodes.blockQuote;
      return type ? wrapIn(type)(state, dispatch) : false;
    }
    return {
      toHTMLRenderers: {
        htmlInline: {
          u: (_node, { entering }) => (entering ? { type: 'openTag', tagName: 'u' } : { type: 'closeTag', tagName: 'u' }),
          mark: (_node, { entering }) => (entering ? { type: 'openTag', tagName: 'mark' } : { type: 'closeTag', tagName: 'mark' }),
        },
      },
      wysiwygCommands: {
        historyBoundary: (_payload, state, dispatch) => { dispatch(closeHistory(state.tr)); return true; },
        blockQuote: toggleBlockQuote,
        underline: toggle('u'), highlight: toggle('mark'),
        clearFormat(_payload, state, dispatch) {
          const { from, to, empty, $from, $to } = state.selection;
          let tr = empty ? state.tr.setStoredMarks([]) : state.tr;
          if (!empty) Object.values(state.schema.marks).forEach(type => { tr = tr.removeMark(from, to, type); });
          if ($from.sameParent($to) && $from.parent.type.name === 'heading') tr = tr.setBlockType($from.start(), $from.end(), state.schema.nodes.paragraph);
          dispatch(tr.scrollIntoView());
          return true;
        },
        insertTable,
        moveRowUp: moveTable('row', -1), moveRowDown: moveTable('row', 1),
        moveColumnLeft: moveTable('column', -1), moveColumnRight: moveTable('column', 1),
      },
      markdownCommands: { historyBoundary: (_payload, state, dispatch) => { dispatch(closeHistory(state.tr)); return true; } },
      wysiwygNodeViews: { image(node, view, getPos) {
        let current = node, alive = true, generation = 0;
        const dom = document.createElement('img');
        function refresh() {
          const version = ++generation, url = current.attrs.imageUrl;
          dom.alt = current.attrs.altText || ''; dom.title = url;
          if (/^(https?:|data:)/i.test(url)) { dom.src = url; return; }
          dom.removeAttribute('src'); dom.alt = current.attrs.altText || '正在读取本地图片…';
          resolveImage(tab, url).then(src => { if (alive && version === generation) { dom.src = src; dom.alt = current.attrs.altText || ''; } })
            .catch(() => { if (alive && version === generation) dom.alt = '无法读取图片：' + url; });
        }
        function choose(event) {
          if (event.button !== 0 || event.shiftKey) return;
          const pos = getPos?.();
          if (typeof pos !== 'number') return;
          event.preventDefault();
          event.stopPropagation();
          selectImage(view, pos);
        }
        refresh();
        dom.addEventListener('mousedown', choose);
        return {
          dom,
          ignoreMutation: () => true,
          update(next) { if (next.type !== current.type) return false; current = next; refresh(); return true; },
          destroy() { alive = false; dom.removeEventListener('mousedown', choose); },
        };
      }, codeBlock: codeBlockNodeView },
      wysiwygPlugins: [() => new Plugin({
        view(editorView) {
          allowImageSelection(editorView);
          queueMicrotask(() => syncMermaidFocus(editorView));
          return { update(next) { syncMermaidFocus(next); } };
        },
        props: {
          clipboardTextSerializer(slice) {
            let hasImage = false;
            slice.content.descendants(node => { if (node.type.name === 'image') hasImage = true; });
            const leaf = hasImage ? node => node.type.name === 'image' ? imageMarkdown(node) : '' : undefined;
            return slice.content.textBetween(0, slice.content.size, '\n\n', leaf);
          },
          handleKeyDown(view, event) {
            if (!event.altKey || event.ctrlKey || event.metaKey || event.key.toLowerCase() !== 'q') return false;
            const handled = toggleBlockQuote(null, view.state, view.dispatch);
            if (handled) event.preventDefault();
            return handled;
          },
          handleDOMEvents: { copy: copyImage, cut: copyImage },
          decorations(state) {
            const decorations = [];
            state.doc.descendants((node, pos) => {
              if (node.type.spec.code) return false;
              if (!node.isText || node.marks.some(mark => /code|link/.test(mark.type.name))) return;
              for (const match of node.text.matchAll(/(?<!\\)\[\^([^\]\s]+)\]/g)) {
                const from = pos + match.index, to = from + match[0].length;
                const editing = state.selection.from < to && state.selection.to > from || state.selection.empty && state.selection.from >= from && state.selection.from <= to;
                if (!editing) {
                  decorations.push(Decoration.inline(from, to, { class: 'footnote-source' }));
                  decorations.push(Decoration.widget(from, () => { const sup = document.createElement('sup'); sup.className = 'footnote-ref'; sup.textContent = match[1]; sup.dataset.footnote = match[1]; sup.title = '编辑脚注 ' + match[1]; return sup; }, { side: -1 }));
                }
              }
            });
            return DecorationSet.create(state.doc, decorations);
          },
        },
      })],
    };
  };
}
