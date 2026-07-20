// 验证端口占用时服务提供可读错误，而不是未捕获异常或静默退出。
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const root = process.cwd();
const blocker = http.createServer();
await new Promise(resolve => blocker.listen(0, resolve));
const port = blocker.address().port;
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vibe-rd-port-'));
const cfgPath = path.join(tempDir, 'config.json');
const cfg = JSON.parse(fs.readFileSync(path.join(root, 'config.json'), 'utf8'));
cfg.port = port;
fs.writeFileSync(cfgPath, JSON.stringify(cfg));

try {
  const child = spawn('node', ['server.js'], {
    cwd: root,
    env: { ...process.env, VIBE_CONFIG_PATH: cfgPath, VIBE_NO_DIALOG: '1', VIBE_NO_BROWSER: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  child.stdout.on('data', d => output += d);
  child.stderr.on('data', d => output += d);
  const code = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => { child.kill('SIGTERM'); reject(new Error('startup conflict test timed out')); }, 5000);
    child.once('exit', exitCode => { clearTimeout(timer); resolve(exitCode); });
  });
  assert.equal(code, 1, `expected exit code 1, got ${code}; output: ${output}`);
  assert.match(output, new RegExp(`端口 ${port} 已被其他程序占用`));
  console.log('✅ 端口占用提示通过');
} finally {
  await new Promise(resolve => blocker.close(resolve));
  fs.rmSync(tempDir, { recursive: true, force: true });
}
