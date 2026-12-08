// Rewrite destinations of inline Markdown images only, leaving fenced and inline
// code examples untouched. Source positions and every other byte stay unchanged.
function replaceImageUrls(markdown, replacements) {
  const map = new Map(Object.entries(replacements)), lines = markdown.split('\n');
  let fence = null, ticks = 0;
  return lines.map(line => {
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line);
    if (marker && !ticks) {
      if (!fence) fence = marker[1];
      else if (marker[1][0] === fence[0] && marker[1].length >= fence.length && /^ {0,3}(`+|~+)\s*$/.test(line)) fence = null;
      return line;
    }
    if (fence || /^( {4}|\t)/.test(line)) return line;
    const definition = /^ {0,3}\[(?!\^)(?:\\.|[^\]\\])+\]:[ \t]*(?:<([^>]+)>|(\S+))/.exec(line);
    if (!ticks && definition) {
      const url = definition[1] ?? definition[2], replacement = map.get(url);
      if (replacement !== undefined) { const start = definition[0].lastIndexOf(url); return line.slice(0, start) + replacement + line.slice(start + url.length); }
    }
    let output = '', i = 0;
    while (i < line.length) {
      if (line[i] === '\\') { output += line.slice(i, i + 2); i += 2; continue; }
      if (line[i] === '`') { const run = /^`+/.exec(line.slice(i))[0]; if (!ticks) ticks = run.length; else if (ticks === run.length) ticks = 0; output += run; i += run.length; continue; }
      if (!ticks && line.slice(i, i + 2) === '![') {
        const match = /^!\[(?:\\.|[^\]\\])*\]\([ \t]*(?:<([^>\n]*)>|((?:\\.|[^\s()\\]|\([^()]*\))*))/.exec(line.slice(i));
        if (match) {
          const url = match[1] ?? match[2];
          const replacement = map.get(url);
          if (replacement !== undefined) {
            const start = match[0].lastIndexOf(match[1] !== undefined ? '<' + url + '>' : url) + (match[1] !== undefined ? 1 : 0);
            output += match[0].slice(0, start) + replacement + match[0].slice(start + url.length); i += match[0].length; continue;
          }
        }
      }
      if (!ticks && /^<img\b/i.test(line.slice(i))) {
        const tag = /^<img\b[^>]*>/i.exec(line.slice(i));
        if (tag) {
          output += tag[0].replace(/(\bsrc\s*=\s*)(["'])(.*?)\2/i, (all, prefix, quote, url) => map.has(url) ? prefix + quote + map.get(url) + quote : all);
          i += tag[0].length; continue;
        }
      }
      output += line[i++];
    }
    return output;
  }).join('\n');
}
module.exports = { replaceImageUrls };
