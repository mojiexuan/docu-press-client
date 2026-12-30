import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import process from 'node:process';
import { setTimeout as delay } from 'node:timers/promises';
import pkg from '../package.json' with { type: 'json' };
import { endpoint, prepareRelease, publishRelease } from './desktop-release.mjs';

const env = process.env;
const latest = 'artifacts/latest.json';
const release = prepareRelease('artifacts', pkg, env.GITHUB_SHA);
console.log(`Verified 8 installers for DocuPress ${pkg.version} (code ${pkg.code})`);

function s3(operation, key, args, immutable = false) {
  const result = spawnSync('aws', ['s3api', operation,
    '--endpoint-url', `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    '--region', 'auto', '--output', 'json', '--bucket', env.R2_BUCKET, '--key', key, ...args], {
    encoding: 'utf8',
    env: {
      PATH: env.PATH, HOME: env.HOME, AWS_PAGER: '',
      AWS_ACCESS_KEY_ID: env.R2_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY: env.R2_SECRET_ACCESS_KEY,
      AWS_REQUEST_CHECKSUM_CALCULATION: 'when_required', AWS_RESPONSE_CHECKSUM_VALIDATION: 'when_required',
    },
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    // 断点重试只允许复用内容完全一致的对象，随后仍需通过公网 SHA256 校验。
    if (immutable && result.stderr.includes('(PreconditionFailed)')) return;
    const reason = result.stderr.match(/\(([A-Za-z0-9]+)\) when calling/)?.[1] || 'AWS CLI error';
    throw new Error(`R2 ${operation} ${key} 失败 (${reason})`);
  }
  return JSON.parse(result.stdout);
}

async function checkPublic(url, check) {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(120000) });
      assert.equal(response.status, 200, `${url} HTTP ${response.status}`);
      await check(response);
      return;
    } catch (error) {
      if (attempt >= 3) throw error;
      await delay(2000 * attempt);
    }
  }
}

const r2 = {
  readLatest() {
    // 现有域名已配置初始清单。桶名错误或清单不可读时停止，不猜测为首次发布。
    const { ETag } = s3('get-object', 'latest.json', [latest]);
    return { current: JSON.parse(readFileSync(latest, 'utf8')), etag: ETag };
  },
  upload(key, file) {
    const text = file.name === 'SHA256SUMS';
    s3('put-object', key, [
      '--body', file.path, '--if-none-match', '*', '--cache-control', 'public, max-age=31536000, immutable',
      '--content-type', text ? 'text/plain; charset=utf-8' : 'application/octet-stream',
      '--content-disposition', text ? 'inline' : `attachment; filename="${file.name}"`,
    ], true);
  },
  async verify(key, file) {
    const url = new URL(key, endpoint);
    await checkPublic(url, async response => {
      const hash = createHash('sha256');
      let size = 0;
      for await (const chunk of response.body) {
        size += chunk.length;
        assert.ok(size <= file.size, `${key} 文件大小异常`);
        hash.update(chunk);
      }
      assert.equal(size, file.size);
      assert.equal(hash.digest('hex'), file.sha256, `${key} 公开下载校验失败`);
    });
    console.log(`Verified ${url.href}`);
  },
  switchLatest(manifest, etag) {
    writeFileSync(latest, JSON.stringify(manifest, null, 2) + '\n');
    s3('put-object', 'latest.json', [
      '--body', latest, '--if-match', etag, '--cache-control', 'no-store, max-age=0',
      '--content-type', 'application/json; charset=utf-8',
    ]);
  },
  verifyLatest(manifest) {
    return checkPublic(endpoint, async response => {
      assert.deepEqual(await response.json(), manifest, '公开清单尚未同步，请检查 latest.json 的缓存规则');
    });
  },
};

try {
  const push = env.GITHUB_EVENT_NAME === 'push' && env.GITHUB_REF === 'refs/heads/main';
  const manual = env.GITHUB_EVENT_NAME === 'workflow_dispatch' && env.PUBLISH_REQUESTED === 'true'
    && ['refs/heads/dev', 'refs/heads/main'].includes(env.GITHUB_REF);
  assert.ok(env.GITHUB_ACTIONS === 'true' && (push || manual), '本次构建未请求发布');
  const missing = ['R2_ACCOUNT_ID', 'R2_BUCKET', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY']
    .filter(name => !env[name]?.trim());
  if (missing.length) throw new Error(`请在 GitHub Actions Secrets 配置 ${missing.join(', ')} 后重试`);
  assert.ok(/^[0-9a-f]{32}$/.test(env.R2_ACCOUNT_ID), 'R2_ACCOUNT_ID 应为 Cloudflare 账户 ID');
  assert.ok(/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(env.R2_BUCKET), 'R2_BUCKET 应为存储桶名称');
  await publishRelease(release, r2);
  const links = Object.entries(release.manifest.downloads).map(([key, d]) => `- [${key}](${d.url})`);
  const summary = [
    `## DocuPress ${pkg.version} (${pkg.code})`, '',
    `[latest.json](${endpoint}) · [SHA256SUMS](${release.manifest.checksums})`, '', ...links, '',
  ].join('\n');
  console.log(summary);
  if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, summary);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
