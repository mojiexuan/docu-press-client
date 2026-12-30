import { watch } from 'vue';
import { activeDialog, finishDialog } from '../src/dialog.ts';

// 使用真实的应用内对话框队列，测试指定点击的按钮。系统对话框只处理路径。
let stop;
export function answerDialogs(answers, errors) {
  stop?.();
  stop = watch(activeDialog, options => {
    if (!options) return;
    if (options.action) finishDialog(answers.shift() === options.action);
    else {
      errors.push(options.message);
      finishDialog(true);
    }
  }, { flush: 'sync' });
}
