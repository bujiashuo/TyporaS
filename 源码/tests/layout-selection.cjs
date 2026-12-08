const { _electron: electron } = require('@playwright/test');
const assert = require('node:assert/strict');
const path = require('node:path');
(async()=>{
 const root=path.resolve(__dirname,'..'),env={...process.env}; delete env.ELECTRON_RUN_AS_NODE;
 const app=await electron.launch({args:[root,'--user-data-dir='+path.join(root,'test-results','layout-'+Date.now())],env});
 try {
 const page=await app.firstWindow();await page.waitForFunction(()=>typeof window.editor?.setMarkdown === 'function');
 await page.evaluate(()=>window.editor.setMarkdown('# 排版测试\n\n'+('正文宽度和鼠标拖选测试。'.repeat(35))+'\n\n'+('第二段跨段选区测试。'.repeat(35)),false));
 const resize=async(width)=>{await app.evaluate(({BrowserWindow},w)=>BrowserWindow.getAllWindows()[0].setSize(w,900),width);await page.waitForTimeout(250);return page.locator('.toastui-editor-ww-container .ProseMirror').evaluate(e=>({width:e.getBoundingClientRect().width,scroll:e.scrollWidth,client:e.clientWidth}));};
 const narrow=await resize(1100),wide=await resize(1900);assert.ok(wide.width>narrow.width+200,JSON.stringify({narrow,wide}));assert.ok(wide.scroll<=wide.client+1);
 await resize(1200);
 async function drag(){
  const boxes=await page.locator('.toastui-editor-ww-container .ProseMirror p').evaluateAll(es=>es.slice(0,2).map(e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height};}));
  await page.mouse.move(boxes[0].x+15,boxes[0].y+12);await page.mouse.down();await page.mouse.move(boxes[1].x+150,boxes[1].y+12,{steps:30});await page.waitForTimeout(300);
  const during=await page.evaluate(()=>getSelection().toString());assert.ok(during.length>40,'drag selection lost');await page.mouse.up();await page.waitForTimeout(300);assert.equal(await page.evaluate(()=>getSelection().toString()),during);
 }
 await drag();
 // Check mode-specific selection handlers as well as the ordinary editing path.
 await app.evaluate(({Menu})=>{const menu=Menu.getApplicationMenu();menu.items.find(i=>i.label==='视图').submenu.items.find(i=>i.label==='专注模式').click();});await drag();
 await app.evaluate(({Menu})=>{const menu=Menu.getApplicationMenu();menu.items.find(i=>i.label==='视图').submenu.items.find(i=>i.label==='打字机模式').click();});await drag();
 await page.screenshot({path:path.join(root,'test-results','layout-selection.png')});
 console.log('PASS: responsive widths, no horizontal overflow, cross-paragraph drag remains selected during and after drag in normal/focus/typewriter modes');
 }finally{await app.evaluate(({app})=>app.exit(0));}
})().catch(e=>{console.error(e);process.exitCode=1;});

