import { dialog, shell,app } from 'electron';
import fs from 'fs';
import path from 'path';

// 获取安装目录路径
const installDir = app.getAppPath();
// docs 目录路径
const docsDir = path.join(installDir, 'docs');

/**
 * 初始化 docs 目录
 */
function initDocsDir(){
  if (!fs.existsSync(docsDir)) {
    fs.mkdirSync(docsDir);
  }
}

/**
 * 创建文件
 * @param fileName 文件名
 */
function createFile(fileName:string){
  const filePath = path.join(docsDir, fileName);
  if (!fs.existsSync(filePath)) {
    fs.writeFileSync(filePath, '');
  }
}

/**
 * 创建文件夹
 * @param folderName 文件夹名
 */
function createFolder(folderName:string){
  const folderPath = path.join(docsDir, folderName);
  if (!fs.existsSync(folderPath)) {
    fs.mkdirSync(folderPath);
  }
}

/**
 * 选择文件
 * @returns Promise 文件路径
 */
function openFileSelector() {
  return dialog.showOpenDialog({
    title: '选择文件',
    buttonLabel: '选择',
    properties: ['openFile'],
    filters: [
      { name: '所有文件', extensions: ['md'] },
      { name: 'Markdown', extensions: ['md'] },
    ],
  });
}

/**
 * 选择文件夹
 * @returns Promise 文件夹路径
 */
function openDirectorySelector() {
  return dialog.showOpenDialog({
    title: '选择文件夹',
    buttonLabel: '选择',
    properties: ['openDirectory'],
  });
}

/**
 * 读取文件
 * @param filePath 文件路径
 * @returns Promise 文件内容
 */
function readFile(filePath: string, encoding: BufferEncoding = 'utf8') {
  if (!fs.existsSync(filePath)) {
    return Promise.reject('文件不存在');
  }
  return fs.promises.readFile(filePath, encoding);
}

/**
 * 读取文件夹
 * @param filePath 文件夹路径
 * @returns Promise 文件夹内容
 */
function readDirectory(filePath: string) {
  if (!fs.existsSync(filePath)) {
    return Promise.reject('文件夹不存在');
  }
  return fs.promises.readdir(filePath);
}

/**
 * 获取文件状态
 * @param filePath 文件路径
 * @returns Promise 文件状态
 */
function getFileStat(filePath: string) {
  if (!fs.existsSync(filePath)) {
    return Promise.reject('文件不存在');
  }
  const fileName = path.basename(filePath);
  const ext = path.extname(filePath).substring(1).toLocaleLowerCase();
  const fileNameWithoutExt = path.basename(filePath, ext);

  return Promise.resolve({
    name: fileNameWithoutExt,
    ext: ext,
    fileName: fileName,
  });
}

/**
 * 在文件管理器中显示指定的文件。 如果可能，请选择文件。
 * @param filePath 文件路径
 */
function showItemInFolder(filePath: string) {
  shell.showItemInFolder(filePath);
}

/**
 * 移动文件到回收站。
 * @param filePath 文件路径
 */
function trashItem(filePath: string) {
  shell.trashItem(filePath);
}

export {
  openFileSelector,
  openDirectorySelector,
  readFile,
  readDirectory,
  getFileStat,
  showItemInFolder,
  trashItem,
  initDocsDir,
  createFile,
  createFolder
};
