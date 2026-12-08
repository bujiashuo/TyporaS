const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const documentModule = import('data:text/javascript;base64,' + fs.readFileSync(path.join(__dirname, '../src/document.js')).toString('base64'));
test('counts Chinese characters and English words without link destinations', async () => {
  const { wordStats } = await documentModule;
  assert.equal(wordStats('你好 **world** [test](https://example.com)').words, 4);
  assert.equal(wordStats('').words, 0);
});
test('outline ignores headings in code fences and preserves line locations', async () => {
  const { headings } = await documentModule;
  assert.deepEqual(headings('# Title\n```md\n## code\n```\n### **Real**'), [
    { level: 1, text: 'Title', line: 1 }, { level: 3, text: 'Real', line: 5 },
  ]);
});
test('replace treats regex metacharacters and dollar replacements literally', async () => {
  const { replaceAllLiteral } = await documentModule;
  assert.equal(replaceAllLiteral('a.b a.b', '.', '$&'), 'a$&b a$&b');
  assert.equal(replaceAllLiteral('text', '', 'x'), 'text');
});
test('filename works for Windows and Unix paths', async () => {
  const { basename } = await documentModule;
  assert.equal(basename('D:\\notes\\中文.md'), '中文.md');
  assert.equal(basename('/notes/test.md'), 'test.md');
});
