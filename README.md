# Vibe RD — LLM 驱动的 Dollars 风格实时聊天

## 这是什么

一个 **bgm.tv Dollars** 聊天室的"无人版":房间里 12 个 AI 角色以各自的性格持续聊天,
你可以随时发消息参与对话,系统会立刻让 2 个空闲角色针对性回复你 (`@你`)。

所有聊天内容 **全部由 LLM API 实时生成**(没有真人发消息)。

## 一键启动(用户)

1. 在 [Releases](https://github.com/FengBujue0104/Vibe_Re-Dollars/releases) 页面下载最新的 `release-v*.zip`
2. 解压,编辑 `config.json` 填入你的 **API Key**
3. 双击 `VibeRD.exe` → 服务器启 + 浏览器自动打开 http://localhost:30000
4. 点右上角 "▶ 启动" → AI 自动聊;底部输入框发消息 → 立刻有人回你

改模型 Key:编辑 `config.json` 的 `apiBaseUrl` / `apiKey` / `model` (详见下方字段说明)。

## 三平台 LLM API 兼容

只需改 `config.json` 三个字段,无需改代码:

| 平台   | apiBaseUrl                        | model            |
|--------|-----------------------------------|------------------|
| LongCat   | `https://api.longcat.chat/openai` | `LongCat-2.0`    |
| DeepSeek  | `https://api.deepseek.com/v1`     | `deepseek-chat`  |
| Moonshot  | `https://api.moonshot.cn/v1`      | `moonshot-v1-8k` |
| Qwen      | `https://dashscope.aliyuncs.com/compatible-mode/v1` | `qwen3-8b` |

使用 Qwen3 等小模型时，建议保留示例配置中的 `qwen.enableThinking: false`、
`temperature: 0.7` 和 `roleContextMessages: 10`。它会关闭不适合聊天室短句的思考模式，
并减少多人上下文造成的角色串台。

## 角色一览 (12 人)

| 权重 | 角色 |
|------|------|
| 3 (活跃) | 零の吐槽力 / 低端键盘侠 / 新番全追 |
| 2 (常规) | MoeMoeKyun / 纯爱至上 / 摸鱼永动机 / 作画党 / 声豚 |
| 1 (低频) | TV BT 考古队 / 数据厨 / 原作党 |
| 0.5 (偶尔) | 阴暗爬行者 |

详见 `roster.json`,可自由增删改角色。

## 配置文件字段说明 (config.json)

| 字段 | 类型 | 说明 |
|------|------|------|
| `port` | 整数 | 服务端口,默认 30000；端口被占用时会显示明确提示 |
| `apiBaseUrl` | 字符串 | LLM API 地址 |
| `apiKey` | 字符串 | API Key — **不要泄露** |
| `model` | 字符串 | 模型名称(需与 apiBaseUrl 配套) |
| `topic` | 字符串 | 初始话题 |
| `subTopic` | 字符串 | 话题补充说明(给 AI 的上下文) |
| `topicDrift.everyN` | 整数 | 漂移窗口:每隔 N 条 AI 消息评估一次是否漂移,默认 4 |
| `topicDrift.probability` | 浮点数 0~1 | 漂移触发概率,默认 0.75 |
| `topicDrift.manualCooldownMs` | 整数 | 手动切换话题后的自动漂移暂停时间（毫秒），默认 45000；设为 0 可立即恢复漂移 |
| `selfIdentity.name` | 字符串 | 你在聊天室的名字,默认 "你" |
| `selfIdentity.avatar` | 字符串 | 头像文字,默认 "我" |
| `selfIdentity.color` | hex | 气泡颜色,默认 "#00e59b" |
| `messageIntervalMs[2]` | 整数数组 | AI 自动发言间隔(毫秒区间),默认 [2500, 6000] |
| `typingDelayMs[2]` | 整数数组 | "正在输入..."持续时间(毫秒区间),默认 [800, 2000] |
| `historyWindow` | 整数 | 聊天历史保留条数(= 发给 AI 的上下文大小),默认 50 |
| `temperature` | 浮点数 0~2 | 生成随机性,越高越多样；小模型建议 0.6~0.75，默认 0.7 |
| `roleContextMessages` | 整数 4~20 | 每次发言带给角色的近期消息数；小模型建议 8~12，默认 10 |
| `qwen.enableThinking` | 布尔值 | 仅 `model` 以 `qwen` 开头时生效；关闭 Qwen3 思考模式，默认 `false` |
| `maxChars` | 整数 | AI 单条消息最大字数,默认 80 |
| `llmTimeoutMs` | 整数 | 单次 LLM 调用超时(毫秒),默认 60000 |
| `onlineCount.min` | 整数 | 伪造在线人数下限,默认 80 |
| `onlineCount.max` | 整数 | 伪造在线人数上限,默认 200 |
| `onlineCount.drift` | 整数 | 伪造人数波动幅度(每 5 秒动一次),默认 3 |

## roster.json 字段说明(每个角色一个对象)

| 字段 | 类型 | 说明 |
|------|------|------|
| `id` | 字符串 | 角色唯一标识(不改) |
| `name` | 字符串 | 气泡上的名字 |
| `avatar` | 字符串 | 头像文字 |
| `color` | hex | 气泡颜色 |
| `weight` | 数字 | 发言频次(3=活跃 / 2=常规 / 1=低频 / 0.5=偶尔) |
| `persona` | 字符串 | 性格设定(发给 LLM 的 system prompt) |
| `voiceExamples` | 字符串数组 | 该角色的 1~2 条口吻样例；小模型会以此保持角色区分，不会原样照抄 |

## 开发者:重新打包 VibeRD.exe

需要 Node 22+ :

```bash
npm install              # 安装依赖,含devDependencies (esbuild + postject)
node scripts/build-sea.mjs
# 产物在 release/VibeRD.exe (~85MB,前端已嵌入)
```

构建流程:esbuild bundle server.js → 生成 SEA blob → postject 注入 node.exe → VibeRD.exe

调试模式:`VIBE_NO_BROWSER=1 VIBE_NO_ALIVE=1 VibeRD.exe`(不自动启浏览器/日志静默)

## 技术栈

- 后端:Node.js(SEA 单文件分发)+ Express + ws
- 前端:原生 HTML / CSS / Vanilla JS(零构建)
- AI:OpenAI 兼容接口(LongCat / DeepSeek / Moonshot 均可)
- 构建:esbuild + Node SEA + postject

## License

MIT
