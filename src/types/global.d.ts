type Menu = {
  label: string;
  submenu?: Menu[];
  keyboard?:  string[];
  click?: () => void;
};

type RootType = {
  type: "file" | "directory";
  path: string;
}

type ModalType = {
  title: string;
  message: string;
  confirm?: () => void;
  cancel?: () => void;
}

type FileType = {
  name: string;
  path: string;
  type: "file" | "directory";
  ext: string;
  fileName:string;
  children?: FileType[];
}

type CellType = {
  md: string;
  html: string;
}

declare global {
  interface Window {
    electronAPI: {
      windowOpenDevTools: () => void;
      windowClose: () => void;
      windowMinimize: () => void;
      windowMaximize: () => void;
      windowUnmaximize: () => void;
      windowIsMaximized: () => Promise<boolean>;
      windowIsAlwaysOnTop: () => Promise<boolean>;
      windowSetAlwaysOnTop: (alwaysOnTop: boolean) => void;
      windowOpenSettings: () => void;
      windowCloseSettings: () => void;
      webOpenUrl: (url: string) => void;
      openFileSelector: () => Promise<Electron.OpenDialogReturnValue>;
      openDirectorySelector: () => Promise<Electron.OpenDialogReturnValue>;
      readFile: (filePath: string,encoding:BufferEncoding) => Promise<string>;
      readDirectory: (filePath: string) => Promise<string[]>;
      getFileStat: (filePath: string) => Promise<{name:string,ext:string,fileName:string}>;
      showItemInFolder: (filePath: string) => void;
      trashItem: (filePath: string) => Promise<void>;
      showModalHandle:(callback:(value:ShowModalIpcType)=>void)=>void;
      createFile:(fileName:string)=>void;
      createFolder:(folderName:string)=>void;
    };
    jxt:{
      showModal?: (options: ModalType) => void;
      showContentMenu?:(option:ContentMenuOptionType)=>void;
    }
  }
}

type ShowModalIpcType = {
  type: "show-modal";
  data:{
    title: string;
    message: string;
    url?: string;
  }
}

type ContentMenuOptionType = {
  x: number;
  y: number;
  menus: Menu[];
}

export type { Menu,RootType,ModalType,FileType,ShowModalIpcType,CellType,ContentMenuOptionType };
