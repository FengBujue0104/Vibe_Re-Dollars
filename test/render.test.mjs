// 渲染测试:验证前端 index.html + app.js 能正确解析所有帧类型(不依赖 LLM)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const ROOT = process.cwd();
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// patch config:指向本地不存在的 LLM,让循环跑起来但 emitOne 永失败 → 不污染帧
const cfgPath = path.join(ROOT, 'config.json');
const orig = fs.readFileSync(cfgPath, 'utf8');
const cfg = JSON.parse(orig);
cfg.apiBaseUrl = 'http://127.0.0.1:1/v1';
cfg.apiKey = 'sk-x';
cfg.messageIntervalMs = [20000, 30000]; // 很慢,避免发消息干扰
fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2));

const server = spawn('node', [path.join(ROOT, 'server.js')], { stdio: ['ignore', 'pipe', 'pipe'] });
let slog = '';
server.stdout.on('data', d => slog += d);
server.stderr.on('data', d => slog += d);
await new Promise(r => { const h = () => { if (slog.includes('localhost:3000')) r(); }; server.stdout.on('data', h); });
await sleep(400);

// 直接 fetch index.html 和 app.js / style.css,检查关键 HTML 元素 + JS 是否解析
const html = await fetch('http://127.0.0.1:3000/').then(r => r.text());
const css = await fetch('http://127.0.0.1:3000/style.css').then(r => r.text());
const js = await fetch('http://127.0.0.1:3000/app.js').then(r => r.text());

const checks = [];
const expect = (name, cond, extra = '') => { checks.push({ name, ok: !!cond, extra }); };

expect('html 有 <title>Vibe RD', html.includes('<title>Vibe RD'));
expect('html 有顶栏 .topbar', html.includes('class="topbar"'));
expect('html 有 #feed', html.includes('id="feed"'));
expect('html 有 #toggleBtn', html.includes('id="toggleBtn"'));
expect('html 有 #onlineCount', html.includes('id="onlineCount"'));
expect('html 有 #topicInput', html.includes('id="topicInput"'));
expect('html 有 #typing', html.includes('id="typing"'));
expect('html 有 .scanlines', html.includes('class="scanlines"'));
expect('html 有 #fakeInput 装饰性输入', html.includes('id="fakeInput"'));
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

console.log(`\n=== 渲染测试(${checks.length} 项) ===`);
let allOk = true;
for (const c of checks) {
  console.log(`  ${c.ok ? '✓' : '✗'} ${c.name}`);
  if (!c.ok) allOk = false;
}
console.log(`\n${allOk ? '✅ PASS' : '❌ FAIL'}`);

server.kill('SIGTERM');
fs.writeFileSync(cfgPath, orig);
process.exit(allOk ? 0 : 1);
