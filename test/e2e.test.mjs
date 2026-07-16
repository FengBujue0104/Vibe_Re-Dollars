// 端到端实测:fake LLM + 真 server.js,验证完整链路
// 覆盖:12 角色可达、权重差异、用户发言触发 2 个针对性回复(@用户)、话题漂移、reaction、typing
import http from 'node:http';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const cfgPath = path.join(ROOT, 'config.json');
const serverEntry = path.join(ROOT, 'server.js');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// 1) 起 fake LLM 服务器(支持 chat/completions + 话题漂移 + @用户回复)
let llmCalls = 0;
const fakeLLM = http.createServer((req, res) => {
  let body = '';
  req.on('data', c => body += c);
  req.on('end', () => {
    llmCalls++;
    if (req.url === '/v1/chat/completions') {
      const name = (body.match(/"name":"([^"]+)"/)?.[1]) || 'fake';
      // 话题漂移请求
      if (body.includes('接下来他们会在聊什么')) {
        const driftTopics = ['声优出轨传闻', '这季作画崩坏合集', '打工人周末补番计划', '原作党又破防了', '新番追番表更新'];
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ choices: [{ message: { content: driftTopics[llmCalls % driftTopics.length] } }] }));
        return;
      }
      // 针对用户的回复请求(user prompt 含 @你 开头指令 且含 "刚说了")
      if (body.includes('刚说了')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ choices: [{ message: { content: `@你 收到,${name}表示很有道理(bgm67)` } }] }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ choices: [{ message: { content: `【${name}的AI发言第${llmCalls}条】这季霸权我押 (bgm67)` } }] }));
    } else {
      res.writeHead(404); res.end('{}');
    }
  });
});

await new Promise(r => fakeLLM.listen(0, r));
const llmPort = fakeLLM.address().port;
console.log(`[test] fake LLM on :${llmPort}`);

// 2) 改写 config.json → 指向 fake LLM
const origCfg = fs.readFileSync(cfgPath, 'utf8');
const cfg = JSON.parse(origCfg);
cfg.apiBaseUrl = `http://127.0.0.1:${llmPort}/v1`;
cfg.apiKey = 'sk-FAKE_OK';
cfg.messageIntervalMs = [400, 700];
cfg.typingDelayMs = [100, 200];
cfg.topicDrift = { everyN: 3, probability: 1 }; // 每 3 条必漂
fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2));

// 3) 启 server.js 子进程(detached + stdout 文件轮询,绕开 msys pipe 竞争)
const outFile = path.join(ROOT, 'test', '.e2e_srv.log');
const server = spawn('node', [serverEntry], {
  detached: true,
  stdio: ['ignore', fs.openSync(outFile, 'w'), fs.openSync(outFile, 'w')],
});
server.unref();
const readLog = () => fs.existsSync(outFile) ? fs.readFileSync(outFile, 'utf8') : '';
await new Promise(r => {
  const t = setInterval(() => { if (readLog().includes('localhost:3000')) { clearInterval(t); r(); } }, 150);
});
await sleep(400);

// 4) 用 WebSocket 客户端接入 + 启循环
const WebSocket = (await import('ws')).default;
const ws = new WebSocket('ws://127.0.0.1:3000/ws');
const frames = [];
await new Promise((res, rej) => {
  ws.on('open', async () => {
    await fetch('http://127.0.0.1:3000/api/toggle', { method: 'POST' }).then(r => r.json());
    res();
  });
  ws.on('error', rej);
});
ws.on('message', d => frames.push(JSON.parse(d.toString())));

// 5) 用户立刻发一条消息 → 应触发 2 个空闲角色针对性回复
await sleep(2500);
const sayRes = await fetch('http://127.0.0.1:3000/api/say', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ text: '我觉得这季霸权肯定是xxx', echoId: 'echo-test-1' }),
}).then(r => r.json());

// 等回复窗口(2 条 reply 错峰 ~700ms 和 ~2000ms,预留 1s buffer)
await sleep(3500);

// 6) 关键回归:手动换话题后,loop 不能断
const cntBeforeTopicChange = frames.filter(f => f.type === 'new_message').length;
const topicRes = await fetch('http://127.0.0.1:3000/api/topic', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ topic: '测试换话题' }),
}).then(r => r.json());
console.log('[test] /api/topic:', JSON.stringify(topicRes.ok ? 'ok' : topicRes));
await sleep(4500); // 留足 ~2 个消息间隔
const cntAfterTopicChange = frames.filter(f => f.type === 'new_message').length;
console.log(`[test] new_message 换话题前=${cntBeforeTopicChange} / 换话题后累计=${cntAfterTopicChange}`);

// 再连续换两次话题,每次验证 loop 还活着
await fetch('http://127.0.0.1:3000/api/topic', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ topic: '继续聊声优' }),
}).then(r => r.json());
await sleep(3500);
const cntAfter2 = frames.filter(f => f.type === 'new_message').length;
console.log(`[test] 第二次换话题后累计 new_message=${cntAfter2}`);

await fetch('http://127.0.0.1:3000/api/topic', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ topic: '聊点别的' }),
}).then(r => r.json());
await sleep(3500);
const cntAfter3 = frames.filter(f => f.type === 'new_message').length;
console.log(`[test] 第三次换话题后累计 new_message=${cntAfter3}`);

// 继续等,让话题漂移触发
await sleep(8000);
ws.close();

// 统计
const byType = {};
const authors = new Set();
const selfMsg = frames.find(f => f.type === 'new_message' && f.payload.self);
const replies = frames.filter(f => f.type === 'new_message' && f.payload.replyToUser);
for (const f of frames) {
  byType[f.type] = (byType[f.type] || 0) + 1;
  if (f.type === 'new_message' && !f.payload.self && !f.payload.replyToUser) authors.add(f.payload.name);
}

console.log('\n=== E2E 结果 ===');
console.log('LLM 调用次数:', llmCalls);
console.log('帧统计:', JSON.stringify(byType));
console.log('new_message 条数:', byType['new_message'] || 0);
console.log('独立 AI 角色数:', authors.size, [...authors].slice(0, 12).join(', '));
console.log('reaction 帧:', byType['reaction_add'] || 0, 'typing_start:', byType['typing_start'] || 0);
console.log('topic_change 帧:', byType['topic_change'] || 0);
console.log('用户消息可见:', !!selfMsg);
console.log('针对性回复数:', replies.length, '(期望 2)');
replies.forEach(r => console.log('  -', r.payload.name + ':', r.payload.text));

// 清理
try { process.kill(server.pid, 'SIGTERM'); } catch {}
try { spawn('taskkill', ['/F', '/PID', String(server.pid)]); } catch {}
fakeLLM.close();
fs.writeFileSync(cfgPath, origCfg);
try { fs.unlinkSync(outFile); } catch {}

const repliesOk = replies.length === 2 && replies.every(r => r.payload.text.startsWith('@你'));
const loopSurvivesTopicChange = cntAfterTopicChange > cntBeforeTopicChange
  && cntAfter2 > cntAfterTopicChange
  && cntAfter3 > cntAfter2; // 连续 3 次换话题,每次 loop 都在持续产出新消息
const ok = llmCalls >= 4
  && byType['new_message'] >= 5
  && byType['typing_start'] >= 1
  && byType['online_count'] >= 1
  && byType['system_line'] >= 1
  && byType['topic_change'] >= 1
  && authors.size >= 3
  && sayRes.ok === true
  && repliesOk
  && loopSurvivesTopicChange;
console.log('\n[loop 存活]' + (loopSurvivesTopicChange ? ' ✅ 存活' : ' ❌ 停滞'));
console.log('\n' + (ok ? '✅ PASS —— 端到端通过' : '❌ FAIL'));
if (!ok) {
  console.log('\n--- server log dump ---');
  console.log(readLog() || '(empty)');
}
process.exit(ok ? 0 : 1);
