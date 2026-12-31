import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import pkg from '../package.json' with { type: 'json' };

const source = resolve('src-tauri/windows-setup');
const icons = resolve('src-tauri/icons');
const marker = 'DocuPress.Setup.NSIS';

// Keep Tauri's NSIS installation logic, uninstaller, registry and WebView2 checks intact.
// The outer executable supplies the interactive UI and the native folder picker.
function compile(output, arch, megabytes, payload) {
  const root = join(process.env.SystemRoot, 'Microsoft.NET', 'Framework64', 'v4.0.30319');
  const compiler = join(root, 'csc.exe');
  assert.ok(existsSync(compiler), '构建 Windows 安装向导需要 .NET Framework 4.8');
  assert.match(pkg.version, /^\d+\.\d+\.\d+$/);
  assert.ok(['x64', 'arm64'].includes(arch));
  const metadata = output + '.cs';
  writeFileSync(metadata, `using System.Reflection;
[assembly: AssemblyTitle("DocuPress Setup")]
[assembly: AssemblyProduct("DocuPress")]
[assembly: AssemblyVersion("${pkg.version}.0")]
[assembly: AssemblyFileVersion("${pkg.version}.0")]
internal static class Build {
  internal const string Version = "${pkg.version}";
  internal const string Arch = "${arch === 'arm64' ? 'ARM64' : 'x64'}";
  internal const long Megabytes = ${megabytes};
}`);
  execFileSync(compiler, [
    '/nologo', '/optimize+', '/platform:anycpu', '/codepage:65001',
    '/out:' + output, '/win32icon:' + join(icons, 'icon.ico'),
    '/win32manifest:' + join(source, 'Setup.manifest'),
    ...['PresentationCore', 'PresentationFramework', 'WindowsBase'].map(
      name => '/reference:' + join(root, 'WPF', name + '.dll')),
    '/reference:System.Xaml.dll',
    '/resource:' + join(source, 'Setup.xaml') + ',Setup.xaml',
    '/resource:' + join(source, 'lake.png') + ',Lake',
    '/resource:' + join(icons, 'icon.png') + ',Logo',
    ...(payload ? ['/target:winexe', '/resource:' + payload + ',' + marker]
      : ['/target:exe', '/main:DocuPress.Setup.Wizard', '/define:PREVIEW', join(source, 'Preview.cs')]),
    metadata, join(source, 'Setup.cs'), join(source, 'FolderPicker.cs'),
  ], { stdio: 'inherit', windowsHide: true });
}

export function windowsBundle(args) {
  if (!['build', 'bundle'].includes(args[0]) || args.some(a =>
    ['--help', '-h', '--version', '--no-bundle'].includes(a))) return;
  const flags = args.slice(0, args.includes('--') ? args.indexOf('--') : args.length).join(' ');
  if (/(?:^| )(?:--bundles|-b)[ =]/.test(flags) && !/(?:^|[ ,=])nsis(?:$|[ ,])/.test(flags)) return;
  const target = flags.match(/(?:^| )(?:--target|-t)[ =]([^ ]+)/)?.[1];
  if (target && !target.endsWith('-windows-msvc')) return;
  const arch = target ? target.split('-')[0] : process.arch;
  assert.ok(['x64', 'x86_64', 'aarch64', 'arm64'].includes(arch), '不支持的 Windows 安装包架构');
  return {
    arch: ['aarch64', 'arm64'].includes(arch) ? 'arm64' : 'x64',
    dir: resolve('src-tauri/target', target || '', /(?:^| )(-d|--debug)( |$)/.test(flags) ? 'debug' : 'release'),
  };
}

export function wrapSetup({ dir, arch }) {
  const installer = join(dir, 'bundle', 'nsis', `DocuPress_${pkg.version}_${arch}-setup.exe`);
  const binary = readFileSync(installer);
  assert.ok(binary.includes('NullsoftInst'), '未找到有效的 NSIS 安装包');
  assert.ok(!binary.includes(marker), '拒绝对同一安装包重复封装');
  assert.ok(!existsSync(installer + '.sig'), '请先清理旧的签名安装包');
  const megabytes = Math.ceil(statSync(join(dir, 'docu-press-client.exe')).size / 1048576) + 1;
  const output = join(dir, 'DocuPress-Setup.exe');
  compile(output, arch, megabytes, installer);
  assert.ok(readFileSync(output).includes(marker), '安装向导未包含 NSIS 安装包');
  renameSync(output, installer);
  console.log('DocuPress Windows Setup: ' + installer);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  assert.equal(process.platform, 'win32');
  const build = windowsBundle(['build', ...process.argv.slice(2)]);
  if (process.argv.includes('--preview')) {
    const output = resolve('artifacts/setup');
    mkdirSync(output, { recursive: true });
    const preview = join(output, 'Preview.exe');
    const binary = join(build.dir, 'docu-press-client.exe');
    compile(preview, build.arch, existsSync(binary) ? Math.ceil(statSync(binary).size / 1048576) + 1 : 26);
    execFileSync(preview, [output], { stdio: 'inherit', windowsHide: true });
  } else {
    wrapSetup(build);
  }
}
