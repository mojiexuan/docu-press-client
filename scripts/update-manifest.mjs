import { Buffer } from 'node:buffer';
import { readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { parseArgs } from 'node:util';
import pkg from '../package.json' with { type: 'json' };
import config from '../src-tauri/tauri.conf.json' with { type: 'json' };
import { signedVersion } from './release-version.mjs';

const usage = 'pnpm run update:manifest --input <目录> [--notes <文件>] [--base-url <HTTPS 下载根地址>]';
const installers = {
  windows: { nsis: '.exe', msi: '.msi' },
  darwin: { app: '.app.tar.gz' },
  linux: { appimage: '.AppImage', deb: '.deb', rpm: '.rpm' },
};

function downloadRoot(override) {
  const endpoint = config.plugins?.updater?.endpoints?.[0];
  if (!override && !endpoint?.endsWith('/latest.json')) {
    throw new Error('请配置 Tauri 的 latest.json 地址或指定 --base-url');
  }
  const root = new URL(override || endpoint.slice(0, -'/latest.json'.length));
  if (root.protocol !== 'https:' || root.username || root.password || root.search || root.hash) {
    throw new Error('下载根地址需要使用 HTTPS，且不能包含凭据、查询参数或片段');
  }
  return root.href.replace(/\/+$/, '');
}

// 只校验 Tauri .sig 的结构和版本。下载时由 Tauri 使用内置公钥验证包内容和签名。
function readSignature(path) {
  const signature = readFileSync(path, 'utf8').trim();
  const raw = Buffer.from(signature, 'base64');
  const lines = raw.toString('utf8').trimEnd().split(/\r?\n/);
  const [comment, data = '', trusted, globalSignature = ''] = lines;
  const packet = Buffer.from(data, 'base64');
  const proof = Buffer.from(globalSignature, 'base64');
  if (raw.toString('base64') !== signature || lines.length !== 4 ||
      !comment.startsWith('untrusted comment: signature ') ||
      packet.length !== 74 || packet.toString('base64') !== data ||
      !['ED', 'Ed'].includes(packet.toString('utf8', 0, 2)) ||
      !trusted.startsWith('trusted comment: ') ||
      proof.length !== 64 || proof.toString('base64') !== globalSignature) {
    throw new Error(`签名格式无效，请使用 Tauri 构建生成的 ${path}`);
  }
  const version = trusted.slice('trusted comment: '.length).split('\t')
    .find(field => field.startsWith('version:'))?.slice('version:'.length);
  if (version?.replace(/^v/, '') !== signedVersion(pkg)) {
    throw new Error(`签名中的版本或构建号与 ${signedVersion(pkg)} 不一致，请用 pnpm run build:update 重新构建 ${path}`);
  }
  return signature;
}

function platformEntry(dir, target, root) {
  const match = /^(windows|darwin|linux)-(?:x86_64|aarch64|i686|armv7|riscv64)(?:-([a-z]+))?$/.exec(target);
  if (!match) throw new Error(`不支持的平台目录 ${target}`);
  const [, os, installer] = match;
  const files = readdirSync(dir, { withFileTypes: true }).filter(file => !file.name.startsWith('.'));
  const artifact = files.find(file => !file.name.endsWith('.sig'))?.name;
  const valid = Object.entries(installers[os]).some(([key, suffix]) =>
    (!installer || installer === key) && artifact?.endsWith(suffix));
  if (!valid || files.length !== 2 || !files.every(file => file.isFile()) ||
      !files.some(file => file.name === artifact + '.sig')) {
    throw new Error(`${target} 目录需要一个对应平台的更新包及其同名 .sig 文件`);
  }
  const url = `${root}/releases/${pkg.code}/${target}/${encodeURIComponent(artifact)}`;
  return { url, signature: readSignature(join(dir, artifact + '.sig')) };
}

function readNotes(path) {
  if (!path) return '';
  const notes = readFileSync(path, 'utf8').trim();
  if (/\.(key|pem|sig)$/i.test(path) || /PRIVATE KEY|secret key|\0/i.test(notes) ||
      Buffer.from(notes, 'base64').toString('utf8').startsWith('untrusted comment: ')) {
    throw new Error('请使用公开的纯文本更新说明');
  }
  return notes;
}

function main() {
  const { values } = parseArgs({ options: {
    input: { type: 'string' }, notes: { type: 'string' },
    'base-url': { type: 'string' }, help: { type: 'boolean', short: 'h' },
  } });
  if (values.help) return console.log(usage);
  const { input } = values;
  if (!input) throw new Error(usage);
  const root = downloadRoot(values['base-url']);
  const platforms = {};
  for (const entry of readdirSync(input, { withFileTypes: true })) {
    if (entry.isDirectory() && !entry.name.startsWith('.')) {
      platforms[entry.name] = platformEntry(join(input, entry.name), entry.name, root);
    }
  }
  if (!Object.keys(platforms).length) throw new Error('输入目录下未找到更新包的平台子目录');
  const manifest = {
    version: pkg.version, code: pkg.code, notes: readNotes(values.notes), pub_date: new Date().toISOString(), platforms,
  };
  const output = join(input, 'latest.json');
  const temp = `${output}.${process.pid}.tmp`;
  writeFileSync(temp, JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' });
  renameSync(temp, output);
  console.log(`已生成 ${output}，共 ${Object.keys(platforms).length} 个平台`);
}

try {
  main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
