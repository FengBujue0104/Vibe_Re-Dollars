// 端到端实测：fake LLM + 真 server.js。不修改项目中的 config.json。
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const ROOT = process.cwd();
const serverEntry = path.join(ROOT, 'server.js');
const port = 32000 + Math.floor(Math.random() * 1000);
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vibe-rd-e2e-'));
const cfgPath = path.join(tempDir, 'config.json');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let llmCalls = 0;
let regularGenerationCalls = 0;
const llmRequests = [];
const fakeLLM = http.createServer((req, res) => {
  let body = '';
  req.on('data', c => body += c);
  req.on('end', () => {
    llmCalls++;
    try { llmRequests.push(JSON.parse(body)); } catch {}
    if (req.url !== '/v1/chat/completions') { res.writeHead(404); res.end('{}'); return; }
    if (body.includes('接下来他们会在聊什么')) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ choices: [{ message: { content: '{"topic":"这季反派塑造怎么样"}' } }] }));
      return;
    }
    if (body.includes('刚说了')) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ choices: [{ message: { content: `@你 收到，这个观点有意思 ${llmCalls} (bgm67)` } }] }));
      return;
    }
    if (body.includes('上一条候选与最近聊天重复')) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ choices: [{ message: { content: `换个角度的全新发言第 ${llmCalls} 条` } }] }));
      return;
    }
    regularGenerationCalls++;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    const content = regularGenerationCalls <= 2 ? '固定重复的测试发言' : `AI 发言第 ${llmCalls} 条 (bgm67)`;
    res.end(JSON.stringify({ choices: [{ message: { content } }] }));
  });
});

let server;
try {
  await new Promise(resolve => fakeLLM.listen(0, resolve));
  const llmPort = fakeLLM.address().port;
  const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'config.json'), 'utf8'));
  Object.assign(cfg, {
    port,
    model: 'Qwen3-8B',
    apiBaseUrl: `http://127.0.0.1:${llmPort}/v1`,
    apiKey: 'sk-FAKE_OK',
    messageIntervalMs: [100, 150],
    typingDelayMs: [20, 40],
    topicDrift: { everyN: 3, probability: 1 },
  });
  fs.writeFileSync(cfgPath, JSON.stringify(cfg));

  let serverLog = '';
  server = spawn('node', [serverEntry], {
    env: { ...process.env, VIBE_CONFIG_PATH: cfgPath, VIBE_NO_BROWSER: '1', VIBE_NO_ALIVE: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  await new Promise((resolve, reject) => {
    const finish = (fn, value) => {
      clearTimeout(timer);
      server.stdout.off('data', onData);
      server.stderr.off('data', onData);
      server.off('exit', onExit);
      fn(value);
    };
    const onData = (data) => {
      serverLog += data.toString();
      if (serverLog.includes(`localhost:${port}`)) finish(resolve);
    };
    const onExit = (code) => finish(reject, new Error(`server exited before ready (${code}): ${serverLog}`));
    const timer = setTimeout(() => finish(reject, new Error(`server startup timed out: ${serverLog}`)), 5000);
    server.stdout.on('data', onData);
    server.stderr.on('data', onData);
    server.once('exit', onExit);
  });

  const WebSocket = (await import('ws')).default;
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
  const frames = [];
  await new Promise((resolve, reject) => {
    ws.once('open', resolve);
    ws.once('error', reject);
  });
  ws.on('message', d => frames.push(JSON.parse(d.toString())));

  const base = `http://127.0.0.1:${port}`;
  const toggle = await fetch(`${base}/api/toggle`, { method: 'POST' }).then(r => r.json());
  const sayRes = await fetch(`${base}/api/say`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: '我觉得这季霸权肯定是 xxx', echoId: 'echo-test-1' }),
  }).then(r => r.json());
  // 两个定向回复分别在约 700ms / 2000ms 后开始，先完整收齐再测试手动换话题。
  await sleep(2700);

  const countBeforeTopicChange = frames.filter(f => f.type === 'new_message').length;
  const topicRes = await fetch(`${base}/api/topic`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ topic: '测试换话题' }),
  }).then(r => r.json());
  await sleep(1200);
  const countAfterTopicChange = frames.filter(f => f.type === 'new_message').length;
  const stateAfterTopicChange = await fetch(`${base}/api/state`).then(r => r.json());
  ws.close();

  const byType = {};
  const authors = new Set();
  const selfMsg = frames.find(f => f.type === 'new_message' && f.payload.self);
  const replies = frames.filter(f => f.type === 'new_message' && f.payload.replyToUser);
  for (const f of frames) {
    byType[f.type] = (byType[f.type] || 0) + 1;
    if (f.type === 'new_message' && !f.payload.self && !f.payload.replyToUser) authors.add(f.payload.name);
  }

  const repliesOk = replies.length === 2 && replies.every(r => r.payload.text.startsWith('@你'));
  const loopSurvivesTopicChange = countAfterTopicChange > countBeforeTopicChange;
  const manualTopicHeld = stateAfterTopicChange.topic === '测试换话题';
  const qwenThinkingDisabled = llmRequests.length > 0 && llmRequests.every(r => r.enable_thinking === false);
  const identityAnchored = llmRequests.some(r => r.messages?.[0]?.content?.includes('【身份锁定】'));
  const voiceAnchored = llmRequests.some(r => r.messages?.[0]?.content?.includes('【本角色口吻样例】'));
  const topicFirst = llmRequests.some(r => r.messages?.[0]?.content?.includes('【任务优先级】')
    && r.messages?.[1]?.content?.includes('【本轮任务】'));
  const aiTexts = frames.filter(f => f.type === 'new_message' && !f.payload.self).map(f => f.payload.text);
  const noDuplicateAiTexts = new Set(aiTexts).size === aiTexts.length;
  const ok = toggle.running === true
    && llmCalls >= 5
    && (byType.new_message || 0) >= 5
    && (byType.typing_start || 0) >= 1
    && (byType.topic_change || 0) >= 1
    && authors.size >= 3
    && sayRes.ok === true
    && topicRes.ok === true
    && !!selfMsg
    && repliesOk
    && loopSurvivesTopicChange
    && manualTopicHeld
    && qwenThinkingDisabled
    && identityAnchored
    && voiceAnchored
    && topicFirst
    && noDuplicateAiTexts;

  console.log('\n=== E2E 结果 ===');
  console.log('LLM 调用次数:', llmCalls);
  console.log('帧统计:', JSON.stringify(byType));
  console.log('独立 AI 角色数:', authors.size);
  console.log('针对性回复数:', replies.length, '(期望 2)');
  console.log('Qwen 思考模式已关闭:', qwenThinkingDisabled);
  console.log('角色身份锚点已发送:', identityAnchored);
  console.log('角色口吻样例已发送:', voiceAnchored);
  console.log('话题优先指令已发送:', topicFirst);
  console.log('重复候选已被过滤:', noDuplicateAiTexts);
  console.log('[loop 存活]' + (loopSurvivesTopicChange ? ' ✅' : ' ❌'));
  console.log('手动话题保持:', manualTopicHeld);
  console.log(ok ? '\n✅ PASS' : '\n❌ FAIL');
  if (!ok) process.exitCode = 1;
} finally {
  if (server?.exitCode === null) {
    server.kill('SIGTERM');
    await new Promise(resolve => server.once('exit', resolve));
  }
  await new Promise(resolve => fakeLLM.close(resolve));
  fs.rmSync(tempDir, { recursive: true, force: true });
}
