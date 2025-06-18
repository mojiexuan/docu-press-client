import { shell } from "electron";

/**
 * 打开浏览器
 * @param url 
 */
function webOpenUrl(url: string){
    shell.openExternal(url);
}

export { webOpenUrl };