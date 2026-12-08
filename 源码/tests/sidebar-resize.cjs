const {_electron:electron}=require('@playwright/test');
const assert=require('node:assert/strict');
const path=require('node:path');
(async()=>{
 const root=path.resolve(__dirname,'..'),env={...process.env};delete env.ELECTRON_RUN_AS_NODE;
 const app=await electron.launch({args:[root,'--user-data-dir='+path.join(root,'test-results','sidebar-'+Date.now())],env});
 try{
 const page=await app.firstWindow();await page.waitForFunction(()=>typeof window.editor?.getMarkdown==='function');
 const width=()=>page.locator('#sidebar').evaluate(e=>e.getBoundingClientRect().width);
 const initial=await width();assert.equal(initial,246);
 const box=await page.locator('#sidebar-resizer').boundingBox();await page.mouse.move(box.x+4,box.y+200);await page.mouse.down();await page.mouse.move(box.x+154,box.y+200,{steps:10});await page.mouse.up();assert.equal(await width(),396);
 await page.reload();await page.waitForFunction(()=>typeof window.editor?.getMarkdown==='function');assert.equal(await width(),396);
 await page.locator('#sidebar-resizer').focus();await page.keyboard.press('ArrowLeft');assert.equal(await width(),386);
 await page.keyboard.press('Home');assert.equal(await width(),246);
 const b=await page.locator('#sidebar-resizer').boundingBox();await page.mouse.move(b.x+4,b.y+200);await page.mouse.down();await page.mouse.move(10,b.y+200,{steps:10});await page.mouse.up();assert.equal(await width(),200);
 assert.equal(await page.locator('body').evaluate(e=>e.classList.contains('sidebar-resizing')),false);
 await page.locator('#sidebar-resizer').dblclick();assert.equal(await width(),246);
 await page.locator('[data-action="sidebar"]').first().click();assert.equal(await page.locator('#sidebar-resizer').isVisible(),false);
 console.log('PASS: mouse resize, saved width after reload, minimum width, keyboard adjustment, reset, hidden sidebar');
 }finally{await app.evaluate(({app})=>app.exit(0));}
})().catch(e=>{console.error(e);process.exitCode=1;});
