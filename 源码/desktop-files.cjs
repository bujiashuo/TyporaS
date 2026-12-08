const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');

function createFileStore(app, dialog, getWindow, handle) {
  const approved = new Map(), versions = new Map(), roots = new Map(), queues = new Map();
  const sessionFile = () => path.join(app.getPath('userData'), 'approved-documents.json');
  const pathId = file => { const resolved = path.resolve(String(file)); return process.platform === 'win32' ? resolved.toLowerCase() : resolved; };
  let remembering = Promise.resolve();
  function remember() {
    remembering = remembering.catch(() => {}).then(async () => {
      await fs.mkdir(app.getPath('userData'), { recursive: true });
      await fs.writeFile(sessionFile(), JSON.stringify({ paths: [...new Set(approved.values())].slice(-5000), roots: [...roots] }));
    });
    return remembering;
  }
  // Windows paths differ by case and by folder junctions such as 桌面/Desktop.
  // Remember both forms so an opened file saves back to itself.
  async function canonical(file, create = false) {
    const resolved = path.resolve(String(file || ''));
    let actual = resolved;
    try { actual = await fs.realpath(resolved); } catch { /* A new file has no canonical path until it is written. */ }
    const known = approved.get(pathId(actual)) || approved.get(pathId(resolved));
    if (!create && !known) return null;
    const chosen = actual === resolved && known ? known : actual;
    approved.set(pathId(resolved), chosen);
    approved.set(pathId(chosen), chosen);
    return chosen;
  }
  function known(file) { try { return approved.has(pathId(file)); } catch { return false; } }
  async function restore() {
    try {
      const data = JSON.parse(await fs.readFile(sessionFile(), 'utf8'));
      for (const file of data.paths || []) if (typeof file === 'string' && path.isAbsolute(file)) await canonical(file, true);
      for (const [file, root] of data.roots || []) {
        const actual = approved.get(pathId(file));
        if (actual && typeof root === 'string' && path.isAbsolute(root)) roots.set(actual, root);
      }
    } catch { /* First run has no approved paths. */ }
  }
  async function read(file, authorize = false) {
    file = await canonical(file, authorize);
    if (!file) throw new Error('请先通过打开文件或文件夹选择此文档');
    const stat = await fs.stat(file); if (!stat.isFile()) throw new Error('所选路径不是文件');
    const content = await fs.readFile(file, 'utf8'); versions.set(file, content);
    await remember(); return { path: file, content, imageRoot: roots.get(file) || null };
  }
  function serialize(file, operation) {
    const task = (queues.get(file) || Promise.resolve()).catch(() => {}).then(operation);
    queues.set(file, task); task.finally(() => { if (queues.get(file) === task) queues.delete(file); }).catch(() => {});
    return task;
  }
  async function write(file, content, { expected, authorize = false } = {}) {
    file = await canonical(file, authorize);
    if (!file) throw new Error('请先另存为此文件');
    return serialize(file, async () => {
      if (!authorize) {
        let current;
        try { current = await fs.readFile(file, 'utf8'); } catch (error) { throw new Error('磁盘文件无法读取，已停止保存：' + error.message); }
        const normalize = value => String(value ?? '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
        if (normalize(current) !== normalize(expected ?? versions.get(file))) throw new Error('文件已被其他程序修改，已停止覆盖。请另存为，或重新打开磁盘版本。');
      }
      const temporary = path.join(path.dirname(file), '.' + path.basename(file) + '.' + crypto.randomUUID() + '.tmp');
      try { await fs.writeFile(temporary, content, { encoding: 'utf8', flag: 'wx' }); await fs.rename(temporary, file); }
      finally { await fs.unlink(temporary).catch(() => {}); }
      versions.set(file, content); await remember();
      return { path: file, content };
    });
  }

  const imageTypes = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.bmp': 'image/bmp' };
  function documentPath(file) {
    const actual = approved.get(pathId(file));
    if (!actual) throw new Error('请先保存或打开 Markdown 文件');
    return actual;
  }
  function inside(root, file) { const relative = path.relative(root, file); return relative === '' || (!relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative)); }
  async function loadImage({ documentPath: file, url }) {
    file = documentPath(file);
    if (typeof url !== 'string' || /^[/\\]{2}/.test(url)) throw new Error('不支持网络共享图片路径');
    const base = roots.get(file) || path.dirname(file);
    let decoded; try { decoded = decodeURIComponent(url); } catch { decoded = url; }
    if (/^file:/i.test(decoded)) decoded = require('node:url').fileURLToPath(decoded);
    const target = path.resolve(base, decoded.replaceAll('/', path.sep));
    const mime = imageTypes[path.extname(target).toLowerCase()]; if (!mime) throw new Error('不支持的图片格式');
    const real = await fs.realpath(target);
    const directories = await Promise.all([base, path.dirname(file)].map(dir => fs.realpath(dir)));
    if (!directories.some(dir => inside(dir, real))) throw new Error('图片位于文档目录外，请设置图片根目录');
    const stat = await fs.stat(real); if (stat.size > 20 * 1024 * 1024) throw new Error('图片超过 20 MB');
    return `data:${mime};base64,${(await fs.readFile(real)).toString('base64')}`;
  }
  async function storeImage({ documentPath: file, name, bytes, mode = 'copy', folder = '' }) {
    const buffer = Buffer.from(bytes || []);
    if (!buffer.length || buffer.length > 20 * 1024 * 1024) throw new Error('请选择 20 MB 以内的图片');
    const extension = path.extname(String(name || '')).toLowerCase(), mime = imageTypes[extension];
    if (!mime || require('electron').nativeImage.createFromBuffer(buffer).isEmpty()) throw new Error('图片格式无效');
    if (mode === 'embed' || !file) return { url: `data:${mime};base64,${buffer.toString('base64')}`, embedded: true };
    file = documentPath(file);
    const directory = path.dirname(file), folderName = folder.trim() || path.basename(file, path.extname(file)) + '.assets';
    if (!/^[^<>:"/\\|?*\x00-\x1f]+$/.test(folderName) || /^\.+$/.test(folderName) || /[ .]$/.test(folderName)) throw new Error('图片文件夹名称无效');
    const destination = path.join(directory, folderName);
    await fs.mkdir(destination, { recursive: true });
    if (!inside(await fs.realpath(directory), await fs.realpath(destination))) throw new Error('图片目录不能指向文档目录外');
    const safeName = path.basename(String(name)).replace(/[^\p{L}\p{N}._-]/gu, '_').slice(0, 80).replace(/\.[^.]+$/, '') || 'image';
    const filename = `${safeName}-${crypto.randomUUID().slice(0, 8)}${extension}`;
    await fs.writeFile(path.join(destination, filename), buffer, { flag: 'wx' });
    const relative = path.relative(roots.get(file) || directory, path.join(destination, filename)).split(path.sep).join('/');
    return { url: relative.split('/').map(part => encodeURIComponent(part)).join('/'), embedded: false };
  }
  handle('restoreDocuments', async paths => {
    const result = [];
    for (const file of Array.isArray(paths) ? paths.slice(0, 100) : []) {
      try { if (typeof file === 'string' && await canonical(file)) result.push(await read(file)); } catch { /* Missing files remain recoverable drafts. */ }
    }
    return result;
  });
  handle('storeImage', storeImage);
  handle('chooseImage', async options => {
    const result = await dialog.showOpenDialog(getWindow(), { properties: ['openFile'], filters: [{ name: '图片', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp'] }] });
    if (result.canceled) return null;
    const file = result.filePaths[0], stat = await fs.stat(file); if (stat.size > 20 * 1024 * 1024) throw new Error('图片超过 20 MB');
    return storeImage({ ...options, name: path.basename(file), bytes: await fs.readFile(file) });
  });
  handle('loadImage', loadImage);
  handle('chooseImageRoot', async file => {
    file = documentPath(file);
    const result = await dialog.showOpenDialog(getWindow(), { properties: ['openDirectory'] }); if (result.canceled) return null;
    roots.set(file, result.filePaths[0]); await remember(); return result.filePaths[0];
  });
  handle('resetImageRoot', async file => { file = documentPath(file); roots.delete(file); await remember(); return true; });
  handle('revealImages', async file => {
    file = documentPath(file); const directory = roots.get(file) || path.dirname(file);
    const error = await require('electron').shell.openPath(directory); if (error) throw new Error(error); return true;
  });
  async function relocateImages(from, to, urls, folder) {
    from = documentPath(from); to = await canonical(to, true);
    const replacements = {};
    for (const url of [...new Set(Array.isArray(urls) ? urls : [])]) {
      if (typeof url !== 'string' || /^(https?:|data:)/i.test(url)) continue;
      const data = await loadImage({ documentPath: from, url });
      const result = await storeImage({ documentPath: to, name: path.basename(decodeURIComponent(url)), bytes: Buffer.from(data.slice(data.indexOf(',') + 1), 'base64'), mode: 'copy', folder });
      replacements[url] = result.url;
    }
    return replacements;
  }
  async function approvedPath(file) {
    const chosen = await canonical(file, false);
    if (!chosen) return null;
    try { const stat = await fs.stat(chosen); return stat.isFile() ? chosen : null; } catch { return null; }
  }
  return { known, approve: file => canonical(file, true), approvedPath, restore, read, write, relocateImages };
}
module.exports = { createFileStore };
