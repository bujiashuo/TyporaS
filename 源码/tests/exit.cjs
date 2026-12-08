const {_electron:electron}=require('@playwright/test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
(async()=>{
 const root=path.resolve(__dirname,'..'), output=path.join(root,'test-results','exit-'+Date.now());await fs.mkdir(output,{recursive:true});
 const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;
 const executablePath=process.argv[2];
 const app=await electron.launch({executablePath,args:[...(executablePath?[]:[root]),'--user-data-dir='+path.join(output,'profile')],env});
 try {
 const page=await app.firstWindow();await page.waitForFunction(()=>typeof window.editor?.getMarkdown === 'function');
 await page.evaluate(()=>{window.editor.setMarkdown('# exit test',false);});
 await page.waitForTimeout(200);
 async function choice(response){await app.evaluate(({dialog},response)=>{dialog.showMessageBox=async(_window,options)=>{global.closeOptions=options;return {response};};},response);}
 async function close(){await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].close());}
 await choice(1);await close();await page.waitForTimeout(200);assert.equal(page.isClosed(),false);
 assert.deepEqual(await app.evaluate(()=>global.closeOptions.buttons),['保存','取消','不保存']);
 await choice(0);await app.evaluate(({dialog})=>{dialog.showSaveDialog=async()=>({canceled:true});});await close();await page.waitForTimeout(300);assert.equal(page.isClosed(),false);
 await app.evaluate(({dialog})=>{dialog.showSaveDialog=async()=>{throw new Error('test write failure');};});await close();await page.waitForTimeout(300);assert.equal(page.isClosed(),false);
 const file=path.join(output,'saved.md');await app.evaluate(({dialog},file)=>{dialog.showSaveDialog=async()=>({canceled:false,filePath:file});},file);
 const closed=page.waitForEvent('close');await close();await closed;assert.match(await fs.readFile(file,'utf8'),/exit test/);
 console.log('PASS: cancel, save-dialog cancellation, save failure, save and exit; three button labels');
 } finally {try{await app.close();}catch{}}
 const second=await electron.launch({executablePath,args:[...(executablePath?[]:[root]),'--user-data-dir='+path.join(output,'discard')],env});
 try{const page=await second.firstWindow();await page.waitForFunction(()=>typeof window.editor?.getMarkdown === 'function');await page.evaluate(()=>window.editor.setMarkdown('# discard test',false));await page.waitForTimeout(200);await second.evaluate(({dialog})=>{dialog.showMessageBox=async()=>({response:2});});const closed=page.waitForEvent('close');await second.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].close());await closed;console.log('PASS: do not save and exit');}finally{try{await second.close();}catch{}}
})().catch(error=>{console.error(error);process.exitCode=1;});
