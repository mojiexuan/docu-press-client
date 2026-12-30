import { onUnmounted, reactive, readonly, ref, watch } from 'vue';
import { Channel, invoke } from '@tauri-apps/api/core';
import { emit, listen, type UnlistenFn } from '@tauri-apps/api/event';
import { openUrl } from '@tauri-apps/plugin-opener';
import { preferences } from './preferences';
import {
  createUpdateController, initialUpdateState, type DownloadProgress, type UpdateAction,
  type UpdateInfo, type UpdateState,
} from './updateController';

const state = reactive(initialUpdateState());
export const updateState = readonly(state);
export const settingsOpen = ref(false);
const skippedKey = 'docupress.skippedUpdateCode';
const actionEvent = 'docupress-update-action';
const stateEvent = 'docupress-update-state';
let host: ReturnType<typeof createUpdateController> | undefined;

function subscribe(listener: Promise<UnlistenFn>) {
  onUnmounted(() => void listener.then(stop => stop()));
  return listener;
}

// 主窗口负责发起请求和检查未保存的笔记。设置窗口仅展示快照、转发操作。
export function useUpdateHost(blocked: () => string) {
  const controller = createUpdateController(state, {
    check: () => invoke<UpdateInfo>('check_update'),
    openDownload: url => openUrl(url),
    install(version, code, onProgress) {
      const progress = new Channel<DownloadProgress>();
      progress.onmessage = onProgress;
      return invoke('install_update', { version, code, progress });
    },
    restart: () => invoke('restart_updated_app'),
    blocked,
    skipped() {
      try { return Number(localStorage.getItem(skippedKey)); } catch { return 0; }
    },
    skip: code => localStorage.setItem(skippedKey, String(code)),
  });
  host = controller;
  onUnmounted(() => { host = undefined; });

  function sync() {
    if (settingsOpen.value) void emit(stateEvent, { ...state });
  }
  watch(state, sync);
  subscribe(listen('settings-closed', () => { settingsOpen.value = false; }));
  subscribe(listen<UpdateAction | 'connect'>(actionEvent, ({ payload }) => {
    if (payload === 'connect') {
      settingsOpen.value = true;
      sync();
    } else {
      void controller.action(payload);
    }
  }));
  return () => controller.startup(preferences.autoCheckUpdates);
}

export function useUpdateClient() {
  const ready = subscribe(listen<UpdateState>(stateEvent, ({ payload }) => Object.assign(state, payload)));
  void ready.then(() => emit(actionEvent, 'connect'));
}

export function updateAction(action: UpdateAction) {
  if (host) void host.action(action);
  else void emit(actionEvent, action);
}
