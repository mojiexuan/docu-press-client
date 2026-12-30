import { isolateHistory } from '@codemirror/commands';
import { Prec, Text, type Extension } from '@codemirror/state';
import { dropCursor, ViewPlugin, type ViewUpdate } from '@codemirror/view';

const extension = /\.(png|jpe?g|webp|gif|avif|svg|bmp)$/i;
const mime = /^image\/(x-png|png|pjpeg|jpe?g|webp|gif|avif|svg\+xml|bmp|x-ms-bmp)$/i;

function markdown(file: File, path: string) {
  const name = file.name.split(/[\\/]/).pop()!.replace(extension, '').replace(/[\r\n]+/g, ' ').trim();
  const alt = !name || /^image$/i.test(name) ? '图片' : name.replace(/[\\[\]*_`~!|]/g, '\\$&');
  const url = path.replaceAll('\\', '/').replace(/[\s%#?<>]/gu, encodeURIComponent)
    .replaceAll('(', '%28').replaceAll(')', '%29');
  return `![${alt}](${url})`;
}

type Insertion = { files: File[]; from: number; to: number; drop: boolean };

export function imageInput(save: (files: File[]) => Promise<string[]>, report: (message: string) => void): Extension {
  const plugin = ViewPlugin.define(view => {
    const queue: Insertion[] = [];
    let destroyed = false;

    async function insertImages() {
      while (queue.length) {
        const batch = queue[0];
        try {
          const paths = await save(batch.files);
          if (destroyed) return;
          if (paths.length && !view.state.readOnly) {
            if (paths.length !== batch.files.length) throw new Error('图片保存结果不完整');
            const insert = Text.of(paths.map((path, i) => markdown(batch.files[i], path)));
            view.dispatch({
              changes: { from: batch.from, to: batch.to, insert },
              selection: { anchor: batch.from + insert.length },
              scrollIntoView: true,
              userEvent: batch.drop ? 'input.drop' : 'input.paste',
              annotations: isolateHistory.of('full'),
            });
          }
        } catch (error) {
          if (!destroyed) report(error instanceof Error ? error.message : String(error));
        }
        queue.shift();
      }
    }

    function receive(data: DataTransfer | null, drop?: DragEvent) {
      if (!data) return false;
      const incoming = Array.from(data.files ?? []);
      if (!incoming.length) {
        for (const item of Array.from(data.items ?? [])) {
          const file = item.kind === 'file' && item.getAsFile();
          if (file) incoming.push(file);
        }
      }
      if (!incoming.length) return data.types?.includes('Files') ?? false;
      if (view.state.readOnly) return true;
      const files = incoming.filter(file => mime.test(file.type) || extension.test(file.name));
      if (files.length !== incoming.length) report('仅支持 PNG、JPEG、WebP、GIF、AVIF、SVG 和 BMP 图片');
      if (files.length) {
        const pos = drop && view.posAtCoords({ x: drop.clientX, y: drop.clientY }, false);
        const { from, to } = view.state.selection.main;
        queue.push({ files, from: pos ?? from, to: pos ?? to, drop: !!drop });
        if (drop) view.focus();
        if (queue.length === 1) void insertImages();
      }
      return true;
    }

    // 组件、行号区等位置的拖放可能被 CodeMirror 跳过，避免 WebView 打开文件。
    function dragover(event: DragEvent) {
      if (event.dataTransfer?.types?.includes('Files')) event.preventDefault();
    }
    function drop(event: DragEvent) {
      if (!event.defaultPrevented && receive(event.dataTransfer, event)) event.preventDefault();
    }
    view.dom.addEventListener('dragover', dragover);
    view.dom.addEventListener('drop', drop);

    return {
      receive,
      update({ changes }: ViewUpdate) {
        if (changes.empty) return;
        for (const job of queue) {
          // 等待写盘期间若原选区有新输入，保留它并在其后插图。
          const end = changes.mapPos(job.to, 1);
          job.from = changes.touchesRange(job.from, job.to) ? end : changes.mapPos(job.from, 1);
          job.to = end;
        }
      },
      destroy() {
        destroyed = true;
        queue.length = 0;
        view.dom.removeEventListener('dragover', dragover);
        view.dom.removeEventListener('drop', drop);
      },
    };
  }, {
    eventHandlers: {
      paste(event) { return this.receive(event.clipboardData); },
      drop(event) { return this.receive(event.dataTransfer, event); },
    },
  });
  return [dropCursor(), Prec.highest(plugin)];
}
