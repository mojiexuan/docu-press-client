import process from 'node:process';
import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';
import pkg from '../package.json' with { type: 'json' };
import updateConfig from '../src-tauri/tauri.update.conf.json' with { type: 'json' };
import { signedVersion } from './release-version.mjs';

// 从没有加载终端配置的 IDE 启动时，也能找到 rustup 安装的 Cargo。
const cargoHome = process.env.CARGO_HOME || join(homedir(), '.cargo');
process.env.PATH = [process.env.PATH, join(cargoHome, 'bin')].join(delimiter);

const args = process.argv.slice(2);
if (args[0] === 'build:update') {
  const config = { ...updateConfig, version: signedVersion(pkg) };
  args.splice(0, 1, 'build', '--config', JSON.stringify(config));
}
const { default: cli } = await import('@tauri-apps/cli');
await cli.run(args, 'pnpm tauri');
