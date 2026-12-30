import { shallowRef } from 'vue';

interface Dialog {
  kind: 'trash' | 'discard' | 'overwrite' | 'link' | 'error' | 'info';
  title: string;
  message: string;
  detail?: string;
  // 未指定操作时只需确认阅读，不提供多余的取消按钮。
  action?: string;
}

type Request = { options: Dialog; resolve: (accepted: boolean) => void };

// 每个 WebView 各有一条队列。文件确认期间到达的异步错误不能挤掉已有的询问。
const queue: Request[] = [];
export const activeDialog = shallowRef<Dialog>();

export function showDialog(options: Dialog): Promise<boolean> {
  return new Promise(resolve => {
    queue.push({ options, resolve });
    if (queue.length === 1) activeDialog.value = options;
  });
}

export function showError(title: string, error: unknown) {
  return showDialog({ kind: 'error', title, message: error instanceof Error ? error.message : String(error) });
}

export function finishDialog(accepted: boolean) {
  const current = queue.shift();
  if (!current) return;
  activeDialog.value = queue[0]?.options;
  current.resolve(accepted);
}

export function cancelDialogs() {
  activeDialog.value = undefined;
  for (const request of queue.splice(0)) request.resolve(false);
}
