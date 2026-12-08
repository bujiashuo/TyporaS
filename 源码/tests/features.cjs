const { _electron: electron, expect } = require('@playwright/test');
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
(async()=>{
 const root=path.resolve(__dirname,'..'),output=path.join(root,'test-results','features-'+Date.now());await fs.mkdir(output,{recursive:true});
 const first=path.join(output,'第一份.md'),second=path.join(output,'第二份.md');
 await fs.writeFile(first,'# 第一份\n\n初始内容\n\n## 子标题\n\n### 三级标题\n\n## 第二章');await fs.writeFile(second,'# 第二份\n\n独立内容');
 const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;
 const executablePath=process.argv[2]?path.resolve(process.argv[2]):undefined;
 const args=[...(executablePath?[]:[root]),'--user-data-dir='+path.join(output,'profile')];
 let app=await electron.launch({executablePath,args,env}),page=await app.firstWindow();
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const active='.document-editor:not([hidden]) ';
 const menu=async(name,label)=>{await page.locator(`[data-menu="${name}"]`).first().click();await page.locator('#dropdown button').filter({hasText:label}).click();};
 try{
 await page.waitForFunction(()=>typeof window.editor?.setMarkdown==='function');
 await app.evaluate(({dialog},paths)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:paths});},[first,second]);await menu('file',/^打开…/);
 await expect(page.locator('.document-tab')).toHaveCount(3);await expect(page.locator('#document-title')).toHaveText('第二份.md');
 await page.locator('.tab-label').filter({hasText:'第一份.md'}).click();
 await page.evaluate(()=>editor.moveCursorToEnd());await page.keyboard.type(' 自动保存内容');
 await expect.poll(()=>fs.readFile(first,'utf8')).toContain('自动保存内容');
 await expect(page.locator('#save-status')).toHaveText('已自动保存');
 // A tab keeps its editor model, undo stack and selection when another is active.
 await page.locator('.tab-label').filter({hasText:'第二份.md'}).click();await expect.poll(()=>page.evaluate(()=>editor.getMarkdown())).toContain('独立内容');
 await page.locator('.tab-label').filter({hasText:'第一份.md'}).click();assert.match(await page.evaluate(()=>editor.getMarkdown()),/自动保存内容/);
 await page.evaluate(()=>editor.exec('undo'));await expect.poll(()=>page.evaluate(()=>editor.getMarkdown())).not.toContain('自动保存内容');
 await page.locator('[data-tab="outline"]').click();await expect(page.locator('#outline-panel .outline-heading')).toHaveCount(4);
 await page.locator('#outline-panel .outline-fold').first().click();await expect(page.locator('#outline-panel .outline-heading')).toHaveCount(1);
 await page.getByRole('button',{name:'全部展开',exact:true}).click();await expect(page.locator('#outline-panel .outline-heading')).toHaveCount(4);
 // Check all row/column operations on actual table cells, preserving cell content.
 await page.evaluate(()=>editor.setMarkdown('| A | B |\n| --- | --- |\n| 甲 | 乙 |\n| 丙 | 丁 |',false));
 const cells=()=>page.locator(active+'.toastui-editor-ww-container tbody td');
 await cells().nth(0).click();await menu('table','下移当前行');
 let rows=await page.locator(active+'.toastui-editor-ww-container tbody tr').allTextContents();assert.ok(rows[0].includes('丙')&&rows[1].includes('甲'),JSON.stringify(rows));
 await cells().nth(2).click();await menu('table','上移当前行');rows=await page.locator(active+'.toastui-editor-ww-container tbody tr').allTextContents();assert.ok(rows[0].includes('甲'));
 await cells().nth(0).click();await menu('table','右移当前列');assert.match((await page.locator(active+'.toastui-editor-ww-container thead th').allTextContents()).join(','),/B,A/);
 await cells().nth(1).click();await menu('table','左移当前列');assert.match((await page.locator(active+'.toastui-editor-ww-container thead th').allTextContents()).join(','),/A,B/);
 await cells().nth(0).click();await menu('table','下方插入行');await expect(page.locator(active+'.toastui-editor-ww-container tbody tr')).toHaveCount(3);
 await menu('table','删除行');await expect(page.locator(active+'.toastui-editor-ww-container tbody tr')).toHaveCount(2);
 await cells().nth(0).click();await menu('table','右侧插入列');await expect(page.locator(active+'.toastui-editor-ww-container thead th')).toHaveCount(3);
 await menu('table','删除列');await expect(page.locator(active+'.toastui-editor-ww-container thead th')).toHaveCount(2);
 await cells().nth(0).click();await menu('table','列居中');assert.match(await page.evaluate(()=>editor.getMarkdown()),/:\s*-+\s*:/);
 // Footnote definitions survive multi-paragraph editing and both mode switches.
 const markdown='正文[^说明]。再次[^说明]。\n\n[^说明]: **加粗脚注**\n    第二行\n\n    第二段脚注\n\n```md\n[^代码]: 这不是脚注\n```\n\n`[^说明]`';
 await page.evaluate(md=>editor.setMarkdown(md,false),markdown);
 assert.match(await page.evaluate(()=>editor.getMarkdown()),/    第二行/);
 await expect(page.locator('#footnote-list .footnote-item')).toHaveCount(1);
 await expect(page.locator('#footnote-list strong')).toHaveText('加粗脚注');
 await page.locator('#source-toggle').click();assert.match(await page.evaluate(()=>editor.getMarkdown()),/    第二段脚注/);
 await page.locator('#source-toggle').click();const md=await page.evaluate(()=>editor.getMarkdown());assert.match(md,/    第二段脚注/);assert.match(md,/\[\^代码\]: 这不是脚注/);
 const html=await page.evaluate(()=>editor.getHTML());assert.match(html,/fnref-1-2/);assert.match(html,/fn-1/);assert.match(html,/加粗脚注/);
 await page.locator('#footnote-list button').first().click();await page.locator('#footnote-content').fill('编辑后的脚注\n\n第二段保留');await page.locator('#footnote-form button[type="submit"]').click();assert.match(await page.evaluate(()=>editor.getMarkdown()),/编辑后的脚注/);
 await page.evaluate(()=>editor.moveCursorToStart());await menu('format','插入脚注');await page.locator('#footnote-content').fill('新脚注');await page.locator('#footnote-form button[type="submit"]').click();await expect(page.locator('#footnote-list .footnote-item')).toHaveCount(2);
 // Gray-backed inline code uses the body ink rather than red.
 await page.evaluate(()=>editor.setMarkdown('普通 `黑色代码`',false));assert.equal(await page.locator(active+'.toastui-editor-ww-container code').evaluate(e=>getComputedStyle(e).color),await page.locator(active+'.toastui-editor-ww-container p').evaluate(e=>getComputedStyle(e).color));
 // Store a supplied image next to the document and preview its relative path.
 const image=await fs.readFile(path.join(root,'icons/icon-32.png'));
 const result=await page.evaluate(async({file,bytes})=>desktop.storeImage({documentPath:file,name:'中文 图片.png',bytes:new Uint8Array(bytes),mode:'copy',folder:''}),{file:first,bytes:[...image]});
 assert.ok(!result.url.startsWith('data:')&&result.url.includes('.assets/'));
 assert.ok((await fs.stat(path.resolve(output,decodeURIComponent(result.url)))).size>0);
 await page.evaluate(url=>editor.setMarkdown('![本地图片]('+url+')',false),result.url);

 await expect.poll(()=>page.locator(active+'.toastui-editor-ww-container img:not(.ProseMirror-separator)').first().evaluate(e=>e.naturalWidth)).toBe(32);
 assert.ok((await page.evaluate(()=>editor.getMarkdown())).includes(result.url));
 await expect.poll(()=>fs.readFile(first,'utf8')).toContain(result.url);
 // Save As relocates local assets so the new document remains portable.
 const moved=path.join(output,'另存目录','移动后的文档.md');await fs.mkdir(path.dirname(moved));
 await app.evaluate(({dialog},file)=>{dialog.showSaveDialog=async()=>({canceled:false,filePath:file});},moved);
 await menu('file','另存为');await expect(page.locator('#document-title')).toHaveText('移动后的文档.md');
 const movedText=await fs.readFile(moved,'utf8');assert.ok(!movedText.includes(result.url));
 const movedURL=/!\[[^\]]*\]\(([^)]+)\)/.exec(movedText)[1];assert.ok((await fs.stat(path.resolve(path.dirname(moved),decodeURIComponent(movedURL)))).size>0);
 await expect.poll(()=>page.locator(active+'.toastui-editor-ww-container img:not(.ProseMirror-separator)').first().evaluate(e=>e.naturalWidth)).toBe(32);
 // A second program's write must never be silently overwritten by autosave.
 await fs.writeFile(moved,'# 外部程序修改');
 await page.evaluate(()=>{editor.moveCursorToEnd();editor.insertText('本地新修改');});
 await expect(page.locator('#save-status')).toContainText('自动保存已停止');assert.equal(await fs.readFile(moved,'utf8'),'# 外部程序修改');
 // Closing an unsaved tab requires an explicit choice and Cancel keeps it.
 await page.locator('.document-tab.active .tab-close').click();await expect(page.locator('#close-tab-dialog')).toBeVisible();await page.locator('#close-tab-dialog button[value="cancel"]').click();await expect(page.locator('.document-tab')).toHaveCount(3);
 // Restore all tabs and the conflicting local draft after a process restart.
 await page.screenshot({path:path.join(output,'features.png')});assert.deepEqual(errors,[]);
 await app.evaluate(({app})=>app.exit(0));app=await electron.launch({executablePath,args,env});page=await app.firstWindow();
 await page.waitForFunction(()=>typeof window.editor?.setMarkdown==='function');await expect(page.locator('.document-tab')).toHaveCount(3);
 assert.match(await page.evaluate(()=>editor.getMarkdown()),/本地新修改/);assert.equal(await fs.readFile(moved,'utf8'),'# 外部程序修改');
 console.log('PASS: multi-file tabs/undo/recovery, autosave and external-write protection, folding outline, table row/column moves/add/delete/alignment, multiline footnotes/roundtrip/export/edit, relative image copy/preview, code text color, unsaved close cancellation');
 }finally{await app.evaluate(({app})=>app.exit(0)).catch(()=>{});}
})().catch(e=>{console.error(e);process.exitCode=1;});
