import { getMainWindow } from "../frame/index.js";

/**
 * 打开开发者工具
 */
function windowOpenDevTools(){
    getMainWindow().webContents.openDevTools({
        mode:"detach",
        activate:true,
        title:"码界轩开发者工具"
    });
}

/**
 * 最大化窗口和还原窗口
 */
function windowMaximize() {
    if (windowIsMaximized()) {
        getMainWindow().unmaximize();
    }else{
        getMainWindow().maximize();
    }
}

/**
 * 最小化窗口
 */
function windowMinimize() {
    getMainWindow().minimize();
}

/**
 * 关闭窗口
 */
function windowClose() {
    getMainWindow().close();
}

/**
 * 判断窗口是否最大化
 */
function windowIsMaximized(){
    return getMainWindow().isMaximized();
}

/**
 * 窗口是否置顶
 */
function windowIsAlwaysOnTop(){
    return getMainWindow().isAlwaysOnTop();
}

/**
 * 设置窗口是否置顶
 * @param alwaysOnTop 
 */
function windowSetAlwaysOnTop(alwaysOnTop:boolean){
    getMainWindow().setAlwaysOnTop(alwaysOnTop);
}

export {
    windowOpenDevTools,
    windowClose,
    windowMaximize,
    windowMinimize,
    windowIsMaximized,
    windowIsAlwaysOnTop,
    windowSetAlwaysOnTop
}