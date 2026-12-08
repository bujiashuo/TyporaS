const {_electron,expect}=require('@playwright/test');const fs=require('node:fs/promises'),path=require('node:path'),{spawn}=require('node:child_process'),assert=require('node:assert/strict');
(async()=>{
 const root=path.resolve('test-results/default-open-'+Date.now());await fs.mkdir(root,{recursive:true});
 const first=path.join(root,'中文 空格首次.md'),next=path.join(root,'第二份 文章.markdown'),last=path.join(root,'第三份.md');
 await fs.writeFile(first,'# 首次关联打开');await fs.writeFile(next,'# 多文件冷启动');await fs.writeFile(last,'# 外部新标签');
 const executable=path.resolve(process.argv[2]||'../安装包/TyporaS-0.2.0/win-unpacked/TyporaS.exe'),profile='--user-data-dir='+path.join(root,'profile'),env={...process.env};delete env.ELECTRON_RUN_AS_NODE;
 const app=await _electron.launch({executablePath:executable,args:[profile,first,next],env});
 try{
 const page=await app.firstWindow();await expect.poll(()=>page.evaluate(()=>window.editor?.getMarkdown?.()||'')).toContain('多文件冷启动');await expect(page.locator('.document-tab')).toHaveCount(3);
 await page.evaluate(()=>{const input=document.querySelector('#auto-save');input.checked=false;input.dispatchEvent(new Event('change'));editor.setMarkdown('# 第二份未保存修改',false);});
 async function open(files){const child=spawn(executable,[profile,...files],{env,windowsHide:true,stdio:'ignore'});await new Promise((r,j)=>{child.on('exit',r);child.on('error',j);});}
 await open([last]);await expect.poll(()=>page.evaluate(()=>editor.getMarkdown())).toContain('外部新标签');await expect(page.locator('.document-tab')).toHaveCount(4);
 assert.equal((await app.windows()).length,1);await open([next]);await expect.poll(()=>page.evaluate(()=>editor.getMarkdown())).toContain('第二份未保存修改');await expect(page.locator('.document-tab')).toHaveCount(4);
 await open([first,last]);await expect(page.locator('#document-title')).toHaveText('第三份.md');await expect(page.locator('.document-tab')).toHaveCount(4);
 assert.equal(await fs.readFile(next,'utf8'),'# 多文件冷启动');console.log('PASS: multiple Markdown arguments at cold start, Chinese/spaces, second-instance tabs, duplicate activation, unsaved content preserved');
 }finally{await app.evaluate(({app})=>app.exit(0));}
})().catch(e=>{console.error(e);process.exitCode=1;});
