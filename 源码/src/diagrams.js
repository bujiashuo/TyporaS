export const FLOWCHART = `flowchart TD
    A[开始] --> B{条件}
    B -->|是| C[处理]
    B -->|否| D[结束]
    C --> D`;

export const SEQUENCE = `sequenceDiagram
    participant 用户
    participant 编辑器
    用户->>编辑器: 写入文本
    编辑器-->>用户: 画出图形`;

export const CLASS_DIAGRAM = `classDiagram
    class 文章 {
        +标题
        +保存()
    }
    class 段落
    文章 "1" --> "*" 段落`;

export const STATE = `stateDiagram-v2
    [*] --> 草稿
    草稿 --> 已保存: 保存
    已保存 --> [*]`;

export const GANTT = `gantt
    title 写作计划
    dateFormat YYYY-MM-DD
    section 准备
    列提纲 :a1, 2026-12-08, 2d
    section 写作
    初稿 :after a1, 3d`;

export const PIE = `pie showData
    title 时间分配
    "写作" : 45
    "修改" : 30
    "休息" : 25`;

export const MINDMAP = `mindmap
  root((笔记))
    阅读
    写作
      提纲
      成稿`;

export const DOT = `digraph {
    rankdir=LR;
    "开始" -> "写作" -> "完成";
}`;

export const XYCHART = `xychart-beta
    title "季度数量"
    x-axis ["一月", "二月", "三月", "四月"]
    y-axis "数量" 0 --> 100
    bar [20, 45, 60, 35]
    line [20, 45, 60, 35]`;

const KIND = {
  flowchart: 'flowchart', graph: 'flowchart',
  'xychart-beta': 'xychart', xychart: 'xychart',
  sequencediagram: 'sequence', classdiagram: 'class',
  statediagram: 'state', 'statediagram-v2': 'state',
  erdiagram: 'er', gantt: 'gantt', pie: 'pie', mindmap: 'mindmap',
  gitgraph: 'git', journey: 'journey', timeline: 'timeline',
  quadrantchart: 'quadrant', c4context: 'c4', c4container: 'c4', c4component: 'c4',
  block: 'block', 'sankey-beta': 'sankey', packet: 'packet',
  architecture: 'architecture', kanban: 'kanban', requirementdiagram: 'requirement',
};

const TITLE = {
  flowchart: '流程图', xychart: '图表', sequence: '时序图', class: '类图',
  state: '状态图', er: '实体图', gantt: '甘特图', pie: '饼图', mindmap: '思维导图',
  git: '提交图', journey: '旅程图', timeline: '时间线', quadrant: '象限图',
  c4: '架构图', block: '框图', sankey: '桑基图', packet: '报文图',
  architecture: '架构图', kanban: '看板', requirement: '需求图', dot: '关系图',
};

export function languageName(language) {
  return String(language || '').trim().toLowerCase().split(/[\s{]/)[0];
}

export function diagramEngine(language) {
  const name = languageName(language);
  if (name === 'dot' || name === 'graphviz') return 'dot';
  if (name === 'mermaid' || KIND[name]) return 'mermaid';
  return '';
}

export function isMermaidLanguage(language) {
  return diagramEngine(language) === 'mermaid';
}

export function isDiagramLanguage(language) {
  return diagramEngine(language) !== '';
}

export function diagramKind(source) {
  const head = String(source || '').replace(/^\uFEFF/, '').split('\n').map(line => line.trim()).find(line => line && !line.startsWith('%%'));
  const name = (head || '').split(/[\s{]/)[0].toLowerCase();
  return KIND[name] || 'mermaid';
}

export function diagramTitle(source, language) {
  if (diagramEngine(language) === 'dot') return TITLE.dot;
  return TITLE[diagramKind(source)] || 'Mermaid';
}
