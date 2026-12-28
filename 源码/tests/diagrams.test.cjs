const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const diagrams = import('data:text/javascript;base64,' + fs.readFileSync(path.join(__dirname, '../src/diagrams.js')).toString('base64'));

test('recognizes flowchart and xychart-beta headings', async () => {
  const { diagramKind, diagramTitle, isMermaidLanguage, FLOWCHART, XYCHART } = await diagrams;
  assert.equal(diagramKind(FLOWCHART), 'flowchart');
  assert.equal(diagramKind('graph LR\n  A-->B'), 'flowchart');
  assert.equal(diagramKind('%% note\n' + XYCHART), 'xychart');
  assert.equal(diagramKind('sequenceDiagram\n  Alice->>Bob: hi'), 'sequence');
  assert.equal(diagramTitle(XYCHART), '图表');
  assert.equal(diagramTitle(FLOWCHART), '流程图');
  assert.equal(diagramTitle('digraph { a -> b }', 'dot'), '关系图');
  assert.equal(isMermaidLanguage('mermaid'), true);
  assert.equal(isMermaidLanguage('Mermaid'), true);
  assert.equal(isMermaidLanguage('javascript'), false);
  const { diagramEngine, isDiagramLanguage } = await diagrams;
  assert.equal(diagramEngine('graphviz'), 'dot');
  assert.equal(isDiagramLanguage('dot'), true);
  assert.equal(isDiagramLanguage('javascript'), false);
  for (const language of ['flowchart', 'graph TD', 'sequenceDiagram', 'classDiagram', 'stateDiagram-v2', 'erDiagram', 'gantt', 'pie', 'mindmap', 'timeline', 'gitGraph', 'xychart-beta', 'sankey-beta']) {
    assert.equal(diagramEngine(language), 'mermaid', language);
    assert.equal(isMermaidLanguage(language), true, language);
  }
  assert.equal(diagramEngine('javascript'), '');
});
