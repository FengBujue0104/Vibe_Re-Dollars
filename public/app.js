// Vibe RD 前端 —— Dollars 风格 bubble grouping + Vibe 美学 + 用户参与
(() => {
  const feed = document.getElementById('feed');
  const dot = document.getElementById('statusDot');
  const onlineEl = document.getElementById('onlineCount');
  const toggleBtn = document.getElementById('toggleBtn');
  const topicDisplay = document.getElementById('topicDisplay');
  const typingEl = document.getElementById('typing');
  const sysline = document.getElementById('syslineText');
  const composer = document.getElementById('composerForm');
  const msgInput = document.getElementById('msgInput');
  const sendBtn = document.getElementById('sendBtn');

  // ── 状态 ──
  let running = false;
  const MSG_GROUP_WINDOW = 300;
  const reactions = new Map();
  let currentTopic = '';

  // ── 工具 ──
  const esc = (s) => String(s).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[c]);
  const pad = (n) => String(n).padStart(2, '0');
  const fmtTime = (ts) => `${pad(new Date(ts * 1000).getHours())}:${pad(new Date(ts * 1000).getMinutes())}`;
  const fmtDay = (ts) => {
    const d = new Date(ts * 1000);
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const diff = (today - d) / 86400000;
    if (diff < 1) return '今天';
    if (diff < 2) return '昨天';
    return ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][d.getDay()];
  };
  const scrollToBottom = () => { feed.scrollTop = feed.scrollHeight; };
  const isNearBottom = () => feed.scrollHeight - feed.scrollTop - feed.clientHeight < 120;

  // ── BBCode 轻量解析 ──
  function toSafeHttpUrl(value) {
    try {
      const url = new URL(String(value).trim());
      return /^https?:$/.test(url.protocol) ? url.href : null;
    } catch {
      return null;
    }
  }

  function renderInlineBBcode(text) {
    const links = [];
    // 先把合法的 BBCode 链接替换为占位符，再整体转义，避免把未校验的 href 拼进 HTML。
    const source = String(text).replace(/\[url=([^\]]*)\]([\s\S]*?)\[\/url\]/gi, (_all, href, label) => {
      const safeHref = toSafeHttpUrl(href);
      if (!safeHref) return label;
      const marker = `@@VIBE_LINK_${links.length}@@`;
      links.push(`<a href="${esc(safeHref)}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>`);
      return marker;
    });
    let out = esc(source)
      .replace(/\[b\](.*?)\[\/b\]/g, '<b>$1</b>')
      .replace(/\[i\](.*?)\[\/i\]/g, '<i>$1</i>')
      .replace(/\[u\](.*?)\[\/u\]/g, '<u>$1</u>')
      .replace(/\[s\](.*?)\[\/s\]/g, '<s>$1</s>')
      .replace(/\[quote\](.*?)\[\/quote\]/g, '<em class="quote">⟫ $1</em>');
    out = out.replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>');
    links.forEach((link, index) => { out = out.replace(`@@VIBE_LINK_${index}@@`, link); });
    return out;
  }

  // ── 渲染一条消息 ──
  function renderMessage(msg, opts = {}) {
    // 话题切换/漂移的居中系统提示(不进 bubble grouping)
    if (msg.notice) {
      const div = document.createElement('div');
      div.className = 'notice-row';
      div.innerHTML = `<span class="notice-line"></span><span class="notice-text">${esc(msg.text)}</span><span class="notice-line"></span>`;
      feed.appendChild(div);
      if (isNearBottom()) scrollToBottom();
      return;
    }
    const nearBottom = isNearBottom();
    const lastRow = feed.querySelector('.msg-row:last-child');
    const lastMsg = lastRow?._msg;
    const isSelf = msg.self === true || msg.usrId === 'self';
    const groupWithLast = !isSelf && lastMsg
      && lastMsg.usrId === msg.usrId
      && (msg.ts - lastMsg.ts) < MSG_GROUP_WINDOW;

    let row, bubble;
    if (groupWithLast) {
      row = lastRow;
      const head = row.querySelector('.bubble-head');
      if (head) head.style.display = 'none';
      bubble = document.createElement('div');
      bubble.className = 'bubble just-in';
      if (lastMsg.usrId === row._lastUsrIdOfRow) bubble.classList.add('group-mid');
      row.appendChild(bubble);
      const tsEl = row.querySelector('.time-stamp');
      if (tsEl) tsEl.textContent = fmtTime(msg.ts);
    } else {
      row = document.createElement('div');
      const replyCls = msg.replyToUser ? ' reply-to-user' : '';
      row.className = isSelf ? 'msg-row self' : ('msg-row other' + replyCls);
      row.innerHTML = `
        <div class="bubble-head">
          <span class="avatar" style="background:${msg.color || '#444'}">${esc(msg.avatar || '?')}</span>
          <span class="bubble-name" style="color:${msg.color || '#aaa'}">${esc(msg.name)}</span>
        </div>
        <div class="bubble just-in"></div>
        <div class="time-stamp">${fmtTime(msg.ts)}</div>
      `;
      bubble = row.querySelector('.bubble');
      if (lastMsg && fmtDay(lastMsg.ts) !== fmtDay(msg.ts)) {
        const divider = document.createElement('div');
        divider.className = 'day-divider';
        divider.textContent = fmtDay(msg.ts);
        feed.appendChild(divider);
      }
      feed.appendChild(row);
    }

    bubble.innerHTML = renderInlineBBcode(msg.text);
    bubble._msg = msg;
    row._msg = msg;
    row._lastUsrIdOfRow = msg.usrId;
    if (msg.echo) bubble.setAttribute('data-echo', msg.echoId);

    if (reactions.has(msg.id)) appendReactions(row, msg.id);
    if (nearBottom || opts.forceScroll) scrollToBottom();
  }

  function appendReactions(row, msgId) {
    const list = reactions.get(msgId);
    if (!list || list.length === 0) return;
    let wrap = row.querySelector('.reactions');
    if (!wrap) { wrap = document.createElement('div'); wrap.className = 'reactions'; row.appendChild(wrap); }
    wrap.innerHTML = '';
    for (const r of list) {
      const chip = document.createElement('span');
      chip.className = 'reaction';
      chip.innerHTML = `${esc(r.emoji)} <span style="opacity:.6">${esc(r.byName)}</span>`;
      wrap.appendChild(chip);
    }
  }

  // ── 用户发送 ──
  // 方案:前端先本地渲染一条「发送中」占位,broadcast 推回真实消息后替换。
  // 用 localEchoId 匹配,避免双渲染。
  const localEchoIds = new Set();

  async function sendSelfMessage(text) {
    // 1) 本地立即渲染
    const echoId = 'echo-' + Date.now();
    localEchoIds.add(echoId);
    const echoMsg = {
      id: echoId, ts: Math.floor(Date.now() / 1000),
      usrId: 'self', name: '你', avatar: '我', color: '#00e59b',
      text, self: true, echo: true,
    };
    msgInput.value = '';
    msgInput.focus();
    renderMessage(echoMsg, { forceScroll: true });

    // 2) 询问服务器服务器的历史上下文注入
    const r = await fetch('/api/say', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, echoId }),
    }).then(r => r.json());
    if (!r.ok) {
      setSysline(`[warn] 发送失败: ${r.error || ''}`);
      // 标记失败
      const row = feed.querySelector(`[data-echo="${CSS.escape(echoId)}"]`)?.closest?.('.msg-row');
      if (row) row.classList.add('failed');
      return;
    }
    // 服务器广播的真实消息会把 echo 替换掉(下面 ws 处理)
    // echoId 携带在服务器消息上,前端收到后用真实消息替换占位
  }
  composer.addEventListener('submit', (e) => {
    e.preventDefault();
    const t = msgInput.value.trim();
    if (!t) return;
    sendSelfMessage(t);
  });

  // 暴露给调试
  window.__vibe_echoIds = localEchoIds;

  // ── 打字指示 ──
  let typingTimer = null;
  function showTyping({ name, avatar, color }) {
    typingEl.hidden = false;
    typingEl.innerHTML = `<span class="typing-tag" style="color:${color || '#00b8ff'}">${esc(avatar || '?')} ${esc(name)}</span> 正在输入...`;
    if (typingTimer) clearTimeout(typingTimer);
    typingTimer = setTimeout(hideTyping, 10000);
  }
  function hideTyping() {
    typingEl.hidden = true;
    if (typingTimer) clearTimeout(typingTimer);
  }

  // ── 系统行 + 雪花屏 ──
  function setSysline(text) {
    sysline.textContent = text;
    if (Math.random() < 0.18) {
      feed.classList.add('snow-flick');
      setTimeout(() => feed.classList.remove('snow-flick'), 180);
    }
  }

  // ── 话题显示 ──
  function updateTopicDisplay(topic, flash = false) {
    currentTopic = topic;
    topicDisplay.textContent = topic;
    if (flash) {
      topicDisplay.classList.add('fresh');
      setTimeout(() => topicDisplay.classList.remove('fresh'), 1000);
    }
  }

  // ── WebSocket ──
  let ws;
  function connect() {
    ws = new WebSocket(`ws://${location.host}/ws`);
    ws.onopen = () => dot.classList.add('live');
    ws.onclose = () => { dot.classList.remove('live'); setTimeout(connect, 1500); };
    ws.onmessage = (e) => {
      let frame;
      try { frame = JSON.parse(e.data); } catch { return; }
      const { type, payload } = frame;
      switch (type) {
        case 'history':
          feed.innerHTML = '';
          for (const m of payload) renderMessage(m, { forceScroll: false });
          scrollToBottom();
          break;
        case 'new_message':
          // 如果是自己发的 echo 被服务器广播回来,替换占位
          if (payload.echoId && localEchoIds.has(payload.echoId)) {
            localEchoIds.delete(payload.echoId);
            // 找到占位消息的行,用真实消息替换
            const echoEl = feed.querySelector(`[data-echo="${payload.echoId}"]`);
            if (echoEl) {
              const row = echoEl.closest('.msg-row');
              // 清除 echo 标记,按真实消息重绘
              row._msg = payload;
              row._lastUsrIdOfRow = payload.usrId;
              const bubble = row.querySelector('.bubble');
              bubble.innerHTML = renderInlineBBcode(payload.text);
              bubble.classList.remove('just-in');
              bubble.style.opacity = '1';
              const ts = row.querySelector('.time-stamp');
              if (ts) ts.textContent = fmtTime(payload.ts);
            }
            break;
          }
          renderMessage(payload, { forceScroll: true });
          break;
        case 'typing_start': showTyping(payload); break;
        case 'typing_stop': hideTyping(); break;
        case 'reaction_add': {
          if (!reactions.has(payload.messageId)) reactions.set(payload.messageId, []);
          reactions.get(payload.messageId).push(payload);
          const rows = feed.querySelectorAll('.msg-row');
          for (const r of rows) if (r._msg?.id === payload.messageId) appendReactions(r, payload.messageId);
          break;
        }
        case 'online_count':
          onlineEl.textContent = payload.count;
          break;
        case 'system_line':
          setSysline(payload.text);
          break;
        case 'topic_change':
          updateTopicDisplay(payload.topic, true);
          setSysline(`[drift] 话题漂向: ${payload.topic}`);
          break;
      }
    };
  }
  connect();

  // ── 启停 ──
  async function toggle() {
    const r = await fetch('/api/toggle', { method: 'POST' }).then(r => r.json());
    running = r.running;
    toggleBtn.textContent = running ? '■ 暂停' : '▶ 启动';
    toggleBtn.classList.toggle('running', running);
    dot.classList.toggle('live', running);
    dot.classList.toggle('paused', !running);
    setSysline(`[cmd] stream ${running ? 'RESUMED' : 'PAUSED'}`);
  }
  toggleBtn.onclick = toggle;

  // ── 话题手动切换(点击顶栏话题) ──
  topicDisplay.addEventListener('click', async () => {
    const t = prompt('换话题:', currentTopic);
    if (!t || !t.trim()) return;
    const r = await fetch('/api/topic', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ topic: t.trim() }),
    }).then(r => r.json());
    if (r.ok) { updateTopicDisplay(r.topic, true); setSysline(`[topic] manual → "${r.topic}"`); }
  });

  // ── 初始状态 ──
  fetch('/api/state').then(r => r.json()).then(s => {
    onlineEl.textContent = s.online || '--';
    updateTopicDisplay(s.topic || '(未设置)');
    setSysline(`[init] topic="${(s.topic || '').slice(0, 24)}" roster=12`);
  });
})();
