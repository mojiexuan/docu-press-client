import { BrowserWindow } from "electron";

// 主窗口
let _mainWindow:BrowserWindow;
// 设置窗口
let _settingWindow:BrowserWindow;

/**
 * 设置主窗口
 * @param win 
 */
function setMainWindow(win:BrowserWindow){
    _mainWindow = win;
}

/**
 * 获取主窗口
 * @returns 
 */
function getMainWindow(){
    return _mainWindow;
}

/**
 * 设置设置窗口
 * @param win 
 */
function setSettingWindow(win:BrowserWindow){
    _settingWindow = win;
}


/**
 * 获取设置窗口
 * @returns 
 */
function getSettingWindow(){
    return _settingWindow;
}

export {
    setMainWindow,
    getMainWindow,
    setSettingWindow,
    getSettingWindow
}