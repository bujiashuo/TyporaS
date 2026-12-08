const test=require('node:test'),assert=require('node:assert/strict');const {replaceImageUrls}=require('../markdown-assets.cjs');
test('rebases image destinations and reference definitions, leaving code and text untouched',()=>{
 const source='![a](old/a.png) 正文 old/a.png\n`![code](old/a.png)`\n```md\n![example](old/a.png)\n```\n![ref][picture]\n[picture]: <old/a.png> "title"\n<img src="old/a.png" alt="a">';
 const result=replaceImageUrls(source,{'old/a.png':'new/a.png'});
 assert.ok(result.startsWith('![a](new/a.png) 正文 old/a.png'));assert.ok(result.includes('`![code](old/a.png)`'));assert.ok(result.includes('```md\n![example](old/a.png)\n```'));assert.ok(result.includes('[picture]: <new/a.png> "title"'));assert.ok(result.includes('<img src="new/a.png"'));
});
