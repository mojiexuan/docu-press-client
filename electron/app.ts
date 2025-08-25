import { app, BrowserWindow, ipcMain, globalShortcut } from "electron";
import {
  setMainWindow,
  getMainWindow,
  setSettingWindow,
  getSettingWindow,
} from "./frame/index.js";
import {
  windowOpenDevTools,
  windowClose,
  windowMaximize,
  windowMinimize,
  windowIsMaximized,
  windowIsAlwaysOnTop,
  windowSetAlwaysOnTop,
} from "./ipc/window.js";
import { webOpenUrl } from "./ipc/web.js";
import {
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
} from "./ipc/file.js";
import path from "path";
import { dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
process.env["ELECTRON_DISABLE_SECURITY_WARNINGS"] = "true";

/**
 * 创建主窗口
 */
const createWindow = () => {
  const win = new BrowserWindow({
    width: 1360,
    height: 750,
    minWidth: 800,
    minHeight: 600,
    icon: "./favicon.ico",
    titleBarStyle: "hidden",
    webPreferences: {
      spellcheck: false,
      nodeIntegration: true,
      nodeIntegrationInWorker: true,
      contextIsolation: true,
      preload: path.join(__dirname, "preload.js"),
      webSecurity: false,
    },
  });
  setMainWindow(win);

  // 拦截打开新的窗口
  getMainWindow().webContents.setWindowOpenHandler((details) => {
    getMainWindow().webContents.send("show-modal", {
      type: "open-window",
      data: {
        title: "安全提示",
        message: "将启动默认浏览器打开" + details.url,
        url: details.url,
      },
    } as ShowModalIpcType);
    return { action: "deny" };
  });

  if (process.env.ELECTRON_ENV_VITE_URL) {
    getMainWindow().loadURL(process.env.ELECTRON_ENV_VITE_URL);
  } else {
    getMainWindow().loadFile("index.html");
  }
};

/**
 * 监听ipc通信
 */
function listenIpc() {
  ipcMain.on("window-open-dev-tools", windowOpenDevTools);
  ipcMain.on("window-close", windowClose);
  ipcMain.on("window-minimize", windowMinimize);
  ipcMain.on("window-maximize", windowMaximize);
  ipcMain.handle("window-is-maximize", windowIsMaximized);
  ipcMain.handle("window-is-always-on-top", windowIsAlwaysOnTop);
  ipcMain.on("window-set-always-on-top", (_, isTop: boolean) =>
    windowSetAlwaysOnTop(isTop)
  );
  ipcMain.on("window-open-settings", () => getSettingWindow().show());
  ipcMain.on("web-open-url", (_, url: string) => webOpenUrl(url));
  ipcMain.on("window-close-settings", () => getSettingWindow().hide());
  ipcMain.handle("dialog:file-selector-open", openFileSelector);
  ipcMain.handle("dialog:directory-selector-open", openDirectorySelector);
  ipcMain.handle(
    "read-file",
    (_, filePath: string, encoding: BufferEncoding = "utf8") =>
      readFile(filePath, encoding)
  );
  ipcMain.handle("read-directory", (_, filePath: string) =>
    readDirectory(filePath)
  );
  ipcMain.handle("get-file-stat", (_, filePath: string) =>
    getFileStat(filePath)
  );
  ipcMain.on("file:show-item-in-folder", (_, filePath: string) =>
    showItemInFolder(filePath)
  );
  ipcMain.handle("file:trash-item", (_, filePath: string) =>
    trashItem(filePath)
  );
  ipcMain.on("file:create-file", (_, fileName: string) =>
    createFile(fileName)
  );
  ipcMain.on("file:create-folder", (_, folderName: string) =>
    createFolder(folderName)
  );
}

app.whenReady().then(() => {
  // 监听ipc通信
  listenIpc();

  createWindow();
  createSettingWindow();
  keyboardShortcuts();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

/**
 * 创建设置窗口
 */
function createSettingWindow() {
  const settingWin = new BrowserWindow({
    width: 800,
    height: 600,
    icon: "./favicon.ico",
    titleBarStyle: "hidden",
    parent: getMainWindow(),
    modal: true,
    show: false,
    webPreferences: {
      spellcheck: false,
      nodeIntegration: true,
      nodeIntegrationInWorker: true,
      contextIsolation: true,
      preload: path.join(__dirname, "preload.js"),
      webSecurity: false,
    },
  });
  setSettingWindow(settingWin);

  if (process.env.ELECTRON_ENV_VITE_URL) {
    getSettingWindow().loadURL(
      process.env.ELECTRON_ENV_VITE_URL + "/settings.html"
    );
  } else {
    getSettingWindow().loadFile("settings.html");
  }
}

/**
 * 监听键盘快捷键，让一些系统自定义快捷键 失效
 */
function keyboardShortcuts() {
  // 需要无效化的键位    全屏     开发者工具
  const keysDisabled = ["f11", "ctrl+shift+i"];
  keysDisabled.map((key) => {
    globalShortcut.register(key, () => {});
  });
}

// 监听所有窗口关闭后退出应用
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

// 初始化 docs 目录
initDocsDir();
