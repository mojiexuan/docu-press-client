import { renderWriting } from './render';

export type PreviewResult = ReturnType<typeof renderWriting> | { error: string };

self.onmessage = ({ data }: MessageEvent<string>) => {
  try {
    self.postMessage(renderWriting(data));
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : String(error) });
  }
};
