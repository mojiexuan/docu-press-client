import { documentDir, join } from '@tauri-apps/api/path';
import { mkdir } from '@tauri-apps/plugin-fs';

export async function storageDirectory(): Promise<string> {
  const directory = localStorage.getItem('defaultDirectory');
  return directory?.trim() ? directory : join(await documentDir(), 'docupress');
}

// 设置窗口只读取路径。由拥有文件系统权限的主窗口在使用前创建目录。
export async function ensureStorageDirectory(): Promise<string> {
  const directory = await storageDirectory();
  await mkdir(directory, { recursive: true });
  return directory;
}
