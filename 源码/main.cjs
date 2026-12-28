const { app, BrowserWindow, Menu, dialog, ipcMain, shell, clipboard, nativeImage } = require('electron');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

if(!app.commandLine.hasSwitch('user-data-dir'))app.setPath('userData',path.join(app.getPath('appData'),'TyporaS-Editor'));
app.setAppUserModelId('com.typoras.editor');
let mainWindow;
let rendererReady=false,openingExternal=false;
const pendingFiles=[];
function fileArguments(argv,cwd=process.cwd()){return argv.filter(v=>typeof v==='string'&&!v.startsWith('-')&&/\.(md|markdown|txt)$/i.test(v)).map(v=>path.resolve(cwd,v));}
async function drainExternal(){
  if(!rendererReady||openingExternal||!mainWindow||mainWindow.isDestroyed())return;
  openingExternal=true;
  try{while(pendingFiles.length&&rendererReady){const filePath=pendingFiles.shift();try{const file=await files.read(filePath,true);mainWindow.webContents.send('desktop:openExternal',file);}catch(error){dialog.showErrorBox('无法打开文档',filePath+'\n'+error.message);}}}finally{openingExternal=false;}
}
function queueExternal(files){pendingFiles.push(...files);if(mainWindow&&!mainWindow.isDestroyed()){if(mainWindow.isMinimized())mainWindow.restore();mainWindow.show();mainWindow.focus();}void drainExternal();}
const primaryInstance=app.requestSingleInstanceLock();
if(!primaryInstance)app.quit();
else{
  pendingFiles.push(...fileArguments(process.argv));
  app.on('second-instance',(_event,argv,cwd)=>queueExternal(fileArguments(argv,cwd)));
  app.on('open-file',(event,filePath)=>{event.preventDefault();queueExternal([path.resolve(filePath)]);});
}
let dirty = false;
const files = require('./desktop-files.cjs').createFileStore(app, dialog, () => mainWindow, handle);
const filters = [{ name: 'Markdown 文档', extensions: ['md', 'markdown', 'txt'] }];

let finishCloseSave;
handle('finishCloseSave', success => { finishCloseSave?.(success === true && !dirty); finishCloseSave = null; });

async function confirmDiscard() {
  if (!dirty) return true;
  const { response } = await dialog.showMessageBox(mainWindow, {
    type: 'warning', title: '尚未保存', message: '文档有尚未保存的更改。',
    detail: '保存所有更改后退出，取消退出，或不保存到磁盘直接退出。恢复草稿会保留。',
    buttons: ['保存', '取消', '不保存'], defaultId: 0, cancelId: 1,
  });
  if (response === 2) return true;
  if (response !== 0 || !rendererReady) return false;
  return new Promise(resolve => {
    finishCloseSave = resolve;
    sendAction('saveBeforeClose');
  });
}

function sendAction(action) {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('desktop:menu', action);
}

function installMenu() {
  const action = (label, value, accelerator) => ({ label, accelerator, click: () => sendAction(value) });
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: '文件', submenu: [
      action('新建', 'new', 'CmdOrCtrl+N'), action('打开…', 'open', 'CmdOrCtrl+O'),
      action('关闭当前标签页', 'closeTab', 'CmdOrCtrl+W'), action('保存全部', 'saveAll', 'CmdOrCtrl+Alt+S'), action('打开文件夹…', 'openFolder'), { type: 'separator' },
      action('保存', 'save', 'CmdOrCtrl+S'), action('另存为…', 'saveAs', 'CmdOrCtrl+Shift+S'),
      { label: '导出', submenu: [action('HTML…', 'exportHTML'), action('PDF…', 'exportPDF')] },
      { type: 'separator' }, { label: '退出', click: () => app.quit() },
    ] },
    { label: '编辑', submenu: [action('撤销', 'undo', 'CmdOrCtrl+Z'), action('重做', 'redo', 'CmdOrCtrl+Shift+Z'),
      { type: 'separator' }, { role: 'cut', label: '剪切' }, { role: 'copy', label: '复制' },
      { role: 'paste', label: '粘贴' }, { role: 'selectAll', label: '全选' },
      { type: 'separator' }, action('查找', 'find', 'CmdOrCtrl+F')] },
    { label: '格式', submenu: [action('加粗', 'bold', 'CmdOrCtrl+B'), action('斜体', 'italic', 'CmdOrCtrl+I'),
      action('链接', 'link', 'CmdOrCtrl+K')] },
    { label: '视图', submenu: [action('侧边栏', 'sidebar', 'CmdOrCtrl+Shift+L'), action('源代码模式', 'source', 'CmdOrCtrl+/'),
      action('专注模式', 'focus', 'F8'), action('打字机模式', 'typewriter', 'F9'),
      action('切换主题', 'theme'), { type: 'separator' }, { role: 'togglefullscreen', label: '全屏' },
      { role: 'resetZoom', label: '实际大小' }, { role: 'zoomIn', label: '放大' }, { role: 'zoomOut', label: '缩小' }] },
  ]));
}

function handle(channel, callback) {
  ipcMain.handle(`desktop:${channel}`, async (event, ...args) => {
    if (!mainWindow || event.sender !== mainWindow.webContents || event.senderFrame !== mainWindow.webContents.mainFrame) {
      throw new Error('无权访问桌面接口');
    }
    return callback(...args);
  });
}

handle('filePresented',async filePath=>{if(!files.known(filePath))throw new Error('未知文档');await fs.mkdir(app.getPath('userData'),{recursive:true});await fs.writeFile(path.join(app.getPath('userData'),'last-open.json'),JSON.stringify({version:app.getVersion(),executable:process.execPath,path:filePath,time:new Date().toISOString()},null,2));return true;});
handle('rendererReady',()=>{rendererReady=true;void drainExternal();return true;});
handle('copyImage', ({ bytes, html, text } = {}) => {
  const source = Buffer.isBuffer(bytes) || bytes instanceof Uint8Array ? bytes : Array.isArray(bytes) ? bytes : null;
  if (!source) throw new Error('无法复制图片');
  const buffer = Buffer.from(source);
  if (!buffer.length || buffer.length > 20 * 1024 * 1024) throw new Error('图片超过 20 MB');
  const image = nativeImage.createFromBuffer(buffer);
  if (image.isEmpty()) throw new Error('无法复制图片');
  clipboard.write({ image, html: typeof html === 'string' ? html : '', text: typeof text === 'string' ? text : '' });
  return true;
});

async function openDocuments(multiple) {
  const result = await dialog.showOpenDialog(mainWindow, { properties: multiple ? ['openFile', 'multiSelections'] : ['openFile'], filters });
  if (result.canceled) return multiple ? [] : null;
  const resultFiles = []; for (const file of result.filePaths) resultFiles.push(await files.read(file, true));
  return multiple ? resultFiles : resultFiles[0];
}
handle('openFile', () => openDocuments(false));
handle('openFiles', () => openDocuments(true));
handle('saveFile', async ({ path: requestedPath, content, saveAs, automatic, expected, otherPaths, imageUrls, imageFolder } = {}) => {
  if (typeof content !== 'string') throw new Error('文档内容无效');
  let filePath = requestedPath && path.resolve(requestedPath), authorize = false;
  const knownPath = !saveAs && filePath ? await files.approvedPath(filePath) : null;
  if (knownPath) filePath = knownPath;
  else {
    if (automatic) throw new Error('未命名文档需要先保存');
    const result = await dialog.showSaveDialog(mainWindow, { defaultPath: filePath || '未命名.md', filters });
    if (result.canceled || !result.filePath) return null;
    filePath = result.filePath; authorize = true;
  }
  if (Array.isArray(otherPaths) && otherPaths.some(other => typeof other === 'string' && path.resolve(other).toLowerCase() === path.resolve(filePath).toLowerCase())) throw new Error('目标文件已在其他标签页中打开，请选择其他文件名');
  let replacements = {};
  if (requestedPath && path.resolve(requestedPath).toLowerCase() !== path.resolve(filePath).toLowerCase()) {
    replacements = await files.relocateImages(requestedPath, filePath, imageUrls, imageFolder);
    content = require('./markdown-assets.cjs').replaceImageUrls(content, replacements);
  }
  return { ...await files.write(filePath, content, { expected, authorize }), replacements };
});

handle('openFolder', async () => {
  const result = await dialog.showOpenDialog(mainWindow, { properties: ['openDirectory'] });
  if (result.canceled) return null;
  const root = result.filePaths[0];
  const found = [];
  async function scan(folder, depth) {
    const entries = await fs.readdir(folder, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (entry.name.startsWith('.') || entry.isSymbolicLink()) continue;
      const filePath = path.join(folder, entry.name);
      if (entry.isDirectory() && depth < 3) await scan(filePath, depth + 1);
      else if (entry.isFile() && /\.(md|markdown|txt)$/i.test(entry.name)) {
        const approvedPath = await files.approve(filePath);
        found.push({ name: path.relative(root, filePath), path: approvedPath });
      }
    }
  }
  await scan(root, 0);
  return { path: root, files: found };
});

handle('readFile', requestedPath => files.read(requestedPath));
handle('importTheme', async () => {
  const result = await dialog.showOpenDialog(mainWindow, { properties: ['openFile'], filters: [{ name: 'CSS 主题', extensions: ['css'] }] });
  if (result.canceled || !result.filePath) return null;
  const filePath = result.filePath;
  let css = await fs.readFile(filePath, 'utf8');
  if (css.length > 1500000) throw new Error('主题文件超过 1.5 MB');
  const folder = path.dirname(filePath);
  css = css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (match, quote, target) => {
    const value = target.trim();
    if (/^(?:data:|https?:|file:|#)/i.test(value)) return match;
    return `url("${pathToFileURL(path.resolve(folder, value)).href}")`;
  });
  return { name: path.basename(filePath, path.extname(filePath)), css };
});

function exportName(name, extension) {
  return `${path.basename(String(name || '未命名')).replace(/\.[^.]+$/, '')}.${extension}`;
}

handle('exportHTML', async ({ html, name } = {}) => {
  if (typeof html !== 'string') throw new Error('导出内容无效');
  const result = await dialog.showSaveDialog(mainWindow, { defaultPath: exportName(name, 'html'),
    filters: [{ name: 'HTML 网页', extensions: ['html'] }] });
  if (result.canceled || !result.filePath) return null;
  await fs.writeFile(result.filePath, html, 'utf8');
  return { path: result.filePath };
});

handle('exportPDF', async ({ html, name } = {}) => {
  if (typeof html !== 'string') throw new Error('导出内容无效');
  const result = await dialog.showSaveDialog(mainWindow, { defaultPath: exportName(name, 'pdf'),
    filters: [{ name: 'PDF 文档', extensions: ['pdf'] }] });
  if (result.canceled || !result.filePath) return null;
  const printWindow = new BrowserWindow({ show: false, webPreferences: {
    sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: false,
  } });
  let tempDir;
  try {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'typoras-pdf-'));
    const tempFile = path.join(tempDir, 'document.html');
    await fs.writeFile(tempFile, html, 'utf8');
    await printWindow.loadFile(tempFile);
    const pdf = await printWindow.webContents.printToPDF({ printBackground: true, pageSize: 'A4', preferCSSPageSize: true });
    await fs.writeFile(result.filePath, pdf);
    return { path: result.filePath };
  } finally {
    try { if (!printWindow.isDestroyed()) printWindow.destroy(); }
    finally { if (tempDir) await fs.rm(tempDir, { recursive: true, force: true }); }
  }
});

handle('setDirty', value => {
  dirty = Boolean(value);
  return dirty;
});
handle('setTitle', title => {
  mainWindow.setTitle(`${String(title || '未命名').slice(0, 240)} — TyporaS ${app.getVersion()}`);
});
handle('confirmClose', confirmDiscard);

function openSafeExternal(rawURL) {
  try {
    const url = new URL(rawURL);
    if ((url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password) {
      shell.openExternal(url.href).catch(error => console.error('无法打开链接:', error.message));
    }
  } catch { /* Invalid and local URLs are deliberately ignored. */ }
}

async function createWindow() {
  const entry = path.join(__dirname, 'dist', 'index.html');
  try { await fs.access(entry); } catch {
    dialog.showErrorBox('请先构建 TyporaS', '未找到 dist/index.html。\n请在项目目录运行 npm install，然后运行 npm run build，再运行 npm start。');
    app.quit();
    return;
  }
  mainWindow = new BrowserWindow({ width: 1280, height: 900, minWidth: 900, minHeight: 650,
    icon:path.join(__dirname,'icons/icon-256.png'),backgroundColor: '#ffffff', title: 'TyporaS '+app.getVersion(), autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true,
      nodeIntegration: false, sandbox: true },
  });
  const window = mainWindow;
  window.setMenuBarVisibility(false);
  window.webContents.setWindowOpenHandler(({ url }) => {
    openSafeExternal(url);
    return { action: 'deny' };
  });
  window.webContents.on('will-navigate', (event, url) => {
    event.preventDefault();
    openSafeExternal(url);
  });
  let closing = false;
  window.on('close', event => {
    if (!dirty || closing) return;
    event.preventDefault();
    if (window.closePromptOpen) return;
    window.closePromptOpen = true;
    confirmDiscard().then(ok => { if (ok && !window.isDestroyed()) { closing = true; window.close(); } })
      .catch(error => console.error('关闭确认失败:', error.message))
      .finally(() => { if (!window.isDestroyed()) window.closePromptOpen = false; });
  });
  window.on('closed', () => { finishCloseSave?.(false); finishCloseSave = null; if (mainWindow === window) mainWindow = null; dirty = false; });
  installMenu();
  rendererReady=false;window.webContents.on('did-start-loading',()=>{rendererReady=false;});
  await files.restore();
  await window.loadFile(entry);
}

if(primaryInstance)app.whenReady().then(createWindow);
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
