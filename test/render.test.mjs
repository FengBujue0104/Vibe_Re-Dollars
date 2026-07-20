// 渲染测试：验证前端资源与关键帧处理。不修改真实 config.json。
import path from 'node:path';
import { spawn } from 'node:child_process';

const ROOT = process.cwd();
const port = 31000 + Math.floor(Math.random() * 1000);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const server = spawn('node', [path.join(ROOT, 'server.js')], {
  env: { ...process.env, PORT: String(port), VIBE_NO_BROWSER: '1', VIBE_NO_ALIVE: '1' },
  stdio: ['ignore', 'pipe', 'pipe'],
});

function waitForServer(timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    let output = '';
    const finish = (fn, value) => {
      clearTimeout(timer);
      server.stdout.off('data', onData);
      server.stderr.off('data', onData);
      server.off('exit', onExit);
      fn(value);
    };
    const onData = (data) => {
      output += data.toString();
      if (output.includes(`localhost:${port}`)) finish(resolve);
    };
    const onExit = (code) => finish(reject, new Error(`server exited before ready (${code}): ${output}`));
    const timer = setTimeout(() => finish(reject, new Error(`server startup timed out: ${output}`)), timeoutMs);
    server.stdout.on('data', onData);
    server.stderr.on('data', onData);
    server.once('exit', onExit);
  });
}

try {
  await waitForServer();
  await sleep(100);

  const base = `http://127.0.0.1:${port}`;
  const html = await fetch(`${base}/`).then(r => r.text());
  const css = await fetch(`${base}/style.css`).then(r => r.text());
  const js = await fetch(`${base}/app.js`).then(r => r.text());

  const checks = [];
  const expect = (name, cond) => checks.push({ name, ok: !!cond });

  expect('html 有 <title>Vibe RD', html.includes('<title>Vibe RD'));
  expect('html 有顶栏 .topbar', html.includes('class="topbar"'));
  expect('html 有 #feed', html.includes('id="feed"'));
  expect('html 有 #toggleBtn', html.includes('id="toggleBtn"'));
  expect('html 有 #onlineCount', html.includes('id="onlineCount"'));
  expect('html 有 #topicDisplay', html.includes('id="topicDisplay"'));
  expect('html 有 #typing', html.includes('id="typing"'));
  expect('html 有 .scanlines', html.includes('class="scanlines"'));
  expect('html 有 #msgInput 消息输入', html.includes('id="msgInput"'));
  expect('css 含 --accent', css.includes('--accent'));
  expect('css 含 @keyframes glitch-in', css.includes('@keyframes glitch-in'));
  expect('css 含 @keyframes breathe', css.includes('@keyframes breathe'));
  expect('css 含 scanlines 渐变', css.includes('repeating-linear-gradient'));
  expect('js 解析 new_message', js.includes("'new_message'"));
  expect('js 解析 typing_start', js.includes("'typing_start'"));
  expect('js 解析 reaction_add', js.includes("'reaction_add'"));
  expect('js 含 shouldGroup (300s 分组)', js.includes('MSG_GROUP_WINDOW'));
  expect('js 含 renderInlineBBcode', js.includes('renderInlineBBcode'));
  expect('js 含 fetch /api/toggle', js.includes('/api/toggle'));
  expect('js 含 WebSocket 连接', js.includes('new WebSocket'));
  expect('js 限制 BBCode 链接协议', js.includes('toSafeHttpUrl'));

  console.log(`\n=== 渲染测试(${checks.length} 项) ===`);
  let allOk = true;
  for (const c of checks) {
    console.log(`  ${c.ok ? '✓' : '✗'} ${c.name}`);
    if (!c.ok) allOk = false;
  }
  console.log(`\n${allOk ? '✅ PASS' : '❌ FAIL'}`);
  if (!allOk) process.exitCode = 1;
} finally {
  if (server.exitCode === null) {
    server.kill('SIGTERM');
    await new Promise(resolve => server.once('exit', resolve));
  }
}
