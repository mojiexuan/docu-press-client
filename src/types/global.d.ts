type Menu = {
  label: string;
  submenu?: Menu[];
  keyboard?: string[];
  checked?: boolean;
  divider?: boolean;
  click?: () => void;
};

type RootType = {
  type: "file" | "directory";
  path: string;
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
    jxt:{
      showContentMenu?:(option:ContentMenuOptionType)=>void;
    }
  }
}

type ContentMenuOptionType = {
  x: number;
  y: number;
  menus: Menu[];
  above?: boolean;
}

export type { Menu,RootType,FileType,CellType,ContentMenuOptionType };
