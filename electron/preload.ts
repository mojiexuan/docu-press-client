import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { contextBridge, ipcRenderer } = require('electron/renderer');

contextBridge.exposeInMainWorld('electronAPI',{
    windowOpenDevTools:()=>ipcRenderer.send('window-open-dev-tools'),
    windowClose:()=>ipcRenderer.send('window-close'),
    windowMaximize:()=>ipcRenderer.send('window-maximize'),
    windowMinimize:()=>ipcRenderer.send('window-minimize'),
    windowIsMaximized:()=>ipcRenderer.invoke('window-is-maximize'),
    windowIsAlwaysOnTop:()=>ipcRenderer.invoke('window-is-always-on-top'),
    windowSetAlwaysOnTop:(alwaysOnTop:boolean)=>ipcRenderer.send('window-set-always-on-top',alwaysOnTop),
    windowOpenSettings:()=>ipcRenderer.send('window-open-settings'),
    windowCloseSettings:()=>ipcRenderer.send('window-close-settings'),
    webOpenUrl:(url:string)=>ipcRenderer.send('web-open-url',url),
    openFileSelector:()=>ipcRenderer.invoke('dialog:file-selector-open'),
    openDirectorySelector:()=>ipcRenderer.invoke('dialog:directory-selector-open'),
    readFile:(filePath:string,encoding:BufferEncoding = "utf8")=>ipcRenderer.invoke('read-file',filePath,encoding),
    readDirectory:(filePath:string)=>ipcRenderer.invoke('read-directory',filePath),
    getFileStat:(filePath:string)=>ipcRenderer.invoke('get-file-stat',filePath),
    showItemInFolder:(filePath:string)=>ipcRenderer.send('file:show-item-in-folder',filePath),
    trashItem:(filePath:string)=>ipcRenderer.invoke('file:trash-item',filePath),
    showModalHandle:(callback:(value:ShowModalIpcType)=>void)=>ipcRenderer.on('show-modal',(_event:object,value:ShowModalIpcType)=>callback(value)),
    createFile:(fileName:string)=>ipcRenderer.send('file:create-file',fileName),
    createFolder:(folderName:string)=>ipcRenderer.send('file:create-folder',folderName),
});
