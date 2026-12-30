type Phase = 'idle' | 'checking' | 'current' | 'available' | 'downloading' | 'installing'
  | 'error' | 'blocked' | 'installed';
export type UpdateAction = 'check' | 'dismiss' | 'skip' | 'download' | 'install' | 'restart';
export type DownloadProgress = { received: number; total: number | null } | { installing: true };
export interface UpdateInfo {
  currentVersion: string;
  currentCode: number;
  version?: string;
  code?: number;
  notes?: string;
  canInstall?: boolean;
  downloadUrl?: string;
  message?: string;
}

interface UpdateServices {
  check(): Promise<UpdateInfo>;
  openDownload(url: string): Promise<void>;
  install(version: string, code: number, progress: (event: DownloadProgress) => void): Promise<void>;
  restart(): Promise<void>;
  blocked(): string;
  skipped(): number;
  skip(code: number): void;
}

function validCode(code: unknown): code is number {
  return typeof code === 'number' && Number.isInteger(code) && code > 0 && code <= 0xffff_ffff;
}

export function initialUpdateState() {
  return {
    phase: 'idle' as Phase, visible: false, currentVersion: '', currentCode: 0,
    version: '', code: 0, notes: '', message: '', downloadUrl: '',
    canInstall: false, received: 0, total: null as number | null, manualCheck: false,
  };
}
export type UpdateState = ReturnType<typeof initialUpdateState>;

export function createUpdateController(state: UpdateState, services: UpdateServices) {
  let checking: Promise<void> | undefined;
  let manual = false;
  let installed = false;

  function report(error: unknown, visible = true) {
    state.phase = 'error';
    state.message = typeof error === 'string' ? error : '更新服务暂时不可用，请稍后重试。';
    state.visible = visible;
  }

  async function check() {
    Object.assign(state, initialUpdateState(), { phase: 'checking', manualCheck: manual });
    try {
      const info = await services.check();
      const { currentVersion, currentCode, version, code } = info;
      const hasRelease = code !== undefined || version !== undefined;
      if (!validCode(currentCode) || (hasRelease && (!validCode(code) || !version?.trim()))) {
        report('更新版本信息不完整或构建号无效。', manual);
        return;
      }
      if (code === undefined || code <= currentCode) {
        Object.assign(state, { currentVersion, currentCode, phase: 'current', visible: manual });
        return;
      }
      Object.assign(state, info);
      state.phase = 'available';
      state.visible = manual || code !== services.skipped();
    } catch (error) {
      report(error, manual);
    }
  }

  function request(isManual: boolean) {
    if (installed) {
      state.phase = 'installed';
      state.visible = true;
      return;
    }
    if (checking) {
      manual ||= isManual;
      state.manualCheck = manual;
      return checking;
    }
    manual = isManual;
    checking = check().finally(() => { checking = undefined; });
    return checking;
  }

  async function action(name: UpdateAction) {
    if (state.phase === 'downloading' || state.phase === 'installing') return;
    if (name === 'check') return request(true);
    if (!state.visible) return;
    if (name === 'dismiss') {
      state.visible = false;
      return;
    }
    if (name === 'skip' && state.phase === 'available') {
      try {
        services.skip(state.code);
        state.visible = false;
      } catch {
        report('无法保存跳过的版本，请稍后重试。');
      }
      return;
    }
    if (name === 'download' && state.phase === 'available' && !state.canInstall && state.downloadUrl) {
      const url = state.downloadUrl;
      state.visible = false;
      try {
        await services.openDownload(url);
      } catch {
        if (state.downloadUrl === url) report('无法打开浏览器，请检查默认浏览器设置。');
      }
      return;
    }
    const install = name === 'install' && state.phase === 'available' && state.canInstall;
    const restart = name === 'restart' && state.phase === 'installed' && installed;
    if (!install && !restart) return;
    const reason = services.blocked();
    if (reason) {
      state.message = reason;
      state.phase = 'blocked';
      return;
    }
    try {
      if (restart) return await services.restart();
      state.phase = 'downloading';
      await services.install(state.version, state.code, event => {
        if (state.phase !== 'downloading') return;
        if ('installing' in event) state.phase = 'installing';
        else Object.assign(state, event);
      });
      installed = true;
      state.phase = 'installed';
    } catch (error) {
      report(error);
    }
  }

  return { action, startup: (enabled: boolean) => enabled && state.phase === 'idle' ? request(false) : undefined };
}
