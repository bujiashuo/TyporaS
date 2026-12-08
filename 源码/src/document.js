export const welcome = `# 让写作，回归写作。

欢迎来到 **TyporaS**。一张白纸，一段想法，从这里开始。

不必在编辑和预览之间来回切换。直接点击文字，开始书写；输入 Markdown 标记，格式随之呈现。

## 从一个想法开始

用简洁的语言，记录值得留下的事。你可以使用 **粗体**、*斜体*、\`行内代码\`，也可以添加 [一个链接](https://typora.io)。

> 写作的第一步，是开始写。

## 井然有序的笔记

- 在侧边栏管理你的 Markdown 文件
- 切换「大纲」，快速浏览文档结构
- 按 **Ctrl + /**，随时查看 Markdown 源码

### 今天的小计划

- [x] 为想法找到一个安静的地方
- [ ] 写下第一篇笔记
- [ ] 把灵感变成作品

## 表达，不止于文字

| 功能 | 快捷键 |
| --- | --- |
| 保存文档 | Ctrl + S |
| 打开文档 | Ctrl + O |
| 加粗文字 | Ctrl + B |
| 查找内容 | Ctrl + F |

\`\`\`javascript
const idea = '从这里开始';
console.log(idea);
\`\`\`

---

愿每一个想法，都有落笔的地方。
`;

export function wordStats(markdown) {
  const text = markdown.replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/[#*_\x60>~|]/g, '');
  const chinese = (text.match(/[\u3400-\u9fff]/g) || []).length;
  const words = (text.replace(/[\u3400-\u9fff]/g, ' ').match(/[\p{L}\p{N}]+/gu) || []).length;
  return { words: chinese + words, characters: text.replace(/\s/g, '').length };
}

export function headings(markdown) {
  let fenced = false;
  return markdown.split('\n').flatMap((line, index) => {
    if (/^\s*(`{3,}|~{3,})/.test(line)) { fenced = !fenced; return []; }
    if (fenced) return [];
    const match = /^(#{1,6})\s+(.+?)(?:\s+#+)?$/.exec(line);
    return match ? [{ level: match[1].length, text: match[2].replace(/[*_\x60]/g, ''), line: index + 1 }] : [];
  });
}

export function basename(path) { return path?.split(/[\\/]/).pop() || '未命名.md'; }
export function replaceAllLiteral(text, query, replacement) { return query ? text.split(query).join(replacement) : text; }
