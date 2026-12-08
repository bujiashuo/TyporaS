const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktop', Object.freeze({
  filePresented:path=>ipcRenderer.invoke('desktop:filePresented',path),
  rendererReady:()=>ipcRenderer.invoke('desktop:rendererReady'),
  onOpenFile:callback=>{const listener=(_event,file)=>callback(file);ipcRenderer.on('desktop:openExternal',listener);return()=>ipcRenderer.removeListener('desktop:openExternal',listener);},
  openFiles: () => ipcRenderer.invoke('desktop:openFiles'),
  restoreDocuments: paths => ipcRenderer.invoke('desktop:restoreDocuments', paths),
  storeImage: options => ipcRenderer.invoke('desktop:storeImage', options),
  chooseImage: options => ipcRenderer.invoke('desktop:chooseImage', options),
  loadImage: options => ipcRenderer.invoke('desktop:loadImage', options),
  copyImage: payload => ipcRenderer.invoke('desktop:copyImage', payload),
  chooseImageRoot: path => ipcRenderer.invoke('desktop:chooseImageRoot', path),
  resetImageRoot: path => ipcRenderer.invoke('desktop:resetImageRoot', path),
  revealImages: path => ipcRenderer.invoke('desktop:revealImages', path),
  openFile: () => ipcRenderer.invoke('desktop:openFile'),
  saveFile: options => ipcRenderer.invoke('desktop:saveFile', options),
  openFolder: () => ipcRenderer.invoke('desktop:openFolder'),
  readFile: path => ipcRenderer.invoke('desktop:readFile', path),
  importTheme: () => ipcRenderer.invoke('desktop:importTheme'),
  exportHTML: options => ipcRenderer.invoke('desktop:exportHTML', options),
  exportPDF: options => ipcRenderer.invoke('desktop:exportPDF', options),
  setTitle: title => ipcRenderer.invoke('desktop:setTitle', title),
  setDirty: dirty => ipcRenderer.invoke('desktop:setDirty', dirty),
  finishCloseSave: success => ipcRenderer.invoke('desktop:finishCloseSave', success),
  confirmClose: () => ipcRenderer.invoke('desktop:confirmClose'),
  onMenu: callback => {
    if (typeof callback !== 'function') return () => {};
    const listener = (_event, action) => callback(action);
    ipcRenderer.on('desktop:menu', listener);
    return () => ipcRenderer.removeListener('desktop:menu', listener);
  },
}));
