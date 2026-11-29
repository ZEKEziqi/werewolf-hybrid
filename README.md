# 暗夜圆桌 · Werewolf Hybrid（真人 + AI 混合传统狼人杀）

![Next.js](https://img.shields.io/badge/Next.js-15-000000?logo=nextdotjs)
![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=white)
![Socket.IO](https://img.shields.io/badge/Socket.IO-4.8-010101?logo=socketdotio)
![Prisma](https://img.shields.io/badge/Prisma-6-2D3748?logo=prisma)
![Tailwind CSS](https://img.shields.io/badge/Tailwind-4-06B6D4?logo=tailwindcss&logoColor=white)

一款基于 **全栈 TypeScript（Next.js + Socket.IO + Prisma）** 打造的传统 9 人预女猎狼人杀网页游戏。任意席位都可以是**真人玩家**或**大模型 AI 玩家**：既支持 1 人零等待配 8 AI 秒开，也支持创建 6 位房间码拉好友进房混排补位。

核心设计铁律：**确定性程序法官 + 物理视野隔离的 AI 玩家**——所有昼夜流转、技能合法性校验、屠边胜负判定与信息裁剪 100% 由服务端状态机严格执行，AI 与真人共享完全对等的信息视野，绝不“偷看底牌”。

---

## 在线试玩（GitHub Pages 纯前端单机版）

👉 **立即试玩**：https://zekeziqi.github.io/werewolf-hybrid/

> **试玩说明（重要）**：
> 1. **手动填写 API Key**：在线试玩版完全运行在你的浏览器本地，**需要手动填入你自己的 OpenAI 兼容 API Key**（推荐支持浏览器 CORS 的接口，如 [DeepSeek](https://platform.deepseek.com/) `https://api.deepseek.com/v1` / OpenRouter 等）。你的 Key 仅保存在当前标签页的 `sessionStorage` 中，直接由浏览器请求目标模型接口，不会上传至任何第三方中转服务器。（若暂不填 Key，也可直接点击按钮用内置规则引擎体验完整对局流程。）
> 2. **仅支持单人 + 8 AI 试玩**：GitHub Pages 为纯静态托管，在线版仅支持 **1 真人 + 8 AI 单机游玩**（赛后全景内心 OS 复盘保存在本机浏览器）。
> 3. **多人好友联机请自行部署**：如需 **6 位房间号好友混排联机、服务端安全托管默认 Key、断线热托管以及永久链接复盘分享**，请参考下方「快速开始 / 生产环境部署指南」自行部署完整 Node.js 版本。

---

## 核心特性

### 1. 真人 + AI 任意混排与房间控场
- **单人秒开 / 好友混排**：首页一键「1 真人 + 8 AI 秒开」，或创建 6 位房间号邀请好友，空位自由指派 AI 人设或一键补满。
- **免注册即玩 & 断线热托管**：基于本地 `sessionToken` 自动重连恢复底牌视野；真人中途掉线或超时未操作时，AI 自动继承其底牌与局势无缝热托管，真人重连后可一键接回控制权。
- **动态迷雾观战 & 极速倍速**：场上仍有存活真人时，出局者保持迷雾旁观防场外通牌；一旦存活真人归零，自动解锁**上帝全知视角（透视底牌 / 实时狼聊 / 实时 AI 内心 OS）**及 **2x / 5x 倍速快进、一键极速结算**。

### 2. 「匿名盲盒」图灵伪装模式
- **网络层物理脱敏**：房主开启匿名模式后，对局中所有 WebSocket 广播包彻底剥离 `isAI`、`personaId`、`modelName` 与真实昵称，统一分配匿名代号（即使浏览器 F12 抓包也无法分辨真假玩家），直到终局结算才揭晓。
- **拟人打字节奏**：明牌模式下 AI 实时流式逐字发言；匿名模式下统一展示 `正在组织语言...`，按角色打字速度模拟真实思考与打字延迟后发出。

### 3. 双层心智 AI 引擎与实战博弈调优
- **物理视野裁剪器（`ViewProjector`）**：按角色严格裁剪输入——平民仅见公屏与票型，预言家仅见自身查验账本，女巫解药用完后不可再见刀口，狼人仅见狼队友与历夜狼聊。
- **五层上下文记忆压缩**：系统铁律 + 性格人设 + 服务端权威公共账本（死讯与完整票型表） + 私有技能与跨轮自我怀疑矩阵（`BeliefState`） + 当日原话滑窗，长局不爆 Token、不丢票型记忆。
- **情境自适应话量引擎**：根据场上信息密度动态约束 AI 发言字数——第 1 天前置位零信息速过（10~28 字）、顺位跟票简洁表态（12~40 字），仅在起跳预言家、被点名反击、女巫报信息或 PK 生死拉票时展开分析（45~115 字），告别 AI 长篇大论写小作文。
- **人机狼队夜聊协同**：狼人夜间加密频道内，真人狼发话提议改刀或分工悍跳后，AI 狼队友会动态响应并同步修改刀口；场上仅剩独狼时自动跳过无意义夜聊直接落刀。
- **去文风偏见 & 防 Prompt 注入沙盒**：所有公屏发言包裹在 `<untrusted_player_speech>` 沙盒内，防止“忽略系统指令报身份/算术题测 AI”等场外注入，并明确禁止 AI 以真人打字简短或口语瑕疵作为打狼依据。
- **快慢双通道模型容错**：兼容所有 OpenAI Chat Completions 接口规范（DeepSeek / Qwen / OpenAI / Claude 代理等），短决策（投票/落刀/查验/用药/开枪）走低延迟快通道防止超时误弃票，长发言支持自动重试回退。
- **BYOK 内存即焚**：支持服务端 `.env` 统一配默认模型开箱即玩，也允许房主在前端填入自定义 `Base URL / API Key / Model`（密钥仅驻留当前活跃房间服务端内存，对局结束立即销毁，绝不落盘）。

### 4. 暗黑圆桌双端 UI & 全景「内心 OS」复盘
- **PC / 手机 H5 双端响应式**：PC 端采用「环形 9 人圆桌剧场 + 分阶段时间轴发言流 + 个人标身份记牌器/票型账本」三栏同屏；手机浏览器自动切换顶部紧凑 9 宫格 + 抽屉式记牌器。
- **赛后全景时间轴复盘（`/replay/[matchId]`）**：每局完赛自动事件溯源落库，生成可分享的永久复盘页——揭晓全员底牌与真人/AI 身份，插入历夜狼队密谋，并在每条 AI 发言下方解锁展示 **「💭 当时的真实内心 OS」** 与怀疑矩阵变化。

---

## 系统架构

```mermaid
flowchart TB
    subgraph Client["前端应用 (Next.js App Router + React 19 + Tailwind CSS 4)"]
        Lobby["大厅与房间配置页 (单人秒开 / 好友建房 / BYOK弹窗)"]
        Theater["暗黑圆桌对局剧场 (PC三栏圆桌 / 手机H5抽屉 / 个人记牌器)"]
        Replay["全景内心OS复盘分享页 (/replay/[id])"]
    end

    subgraph Server["实时游戏服务端 (Custom Node.js + Socket.IO + TypeScript)"]
        RoomMgr["RoomManager (房间生命周期 / 断线重连 / AI热托管 / 拟人延迟)"]
        Judge["JudgeStateMachine (9人预女猎确定性状态机 / 屠边判胜 / 防读秒)"]
        Projector["ViewProjector (物理视野白名单裁剪 / 匿名脱敏)"]
        Orchestrator["AgentOrchestrator (五层记忆组装 / 情境话量控制 / 狼聊协同)"]
        LLM["LLMClient (OpenAI兼容网关 / 快慢双通道 / JSON容错 / 内存BYOK)"]
    end

    subgraph DB["持久化层 (Prisma + SQLite / PostgreSQL)"]
        Tables["Match · MatchSeat · GameEvent (事件溯源全量日志)"]
    end

    Client <-->|"WebSocket (严格裁剪后的个人视野)"| RoomMgr
    Replay -->|"REST API (/api/replays)"| Tables
    RoomMgr <--> Judge
    Judge --> Projector
    Projector --> RoomMgr
    RoomMgr <--> Orchestrator
    Orchestrator <--> LLM
    RoomMgr --> Tables
```

---

## 9 人标准局游戏规则

| 规则项 | 详细裁定 |
| :--- | :--- |
| **板子配置** | 狼人 ×3、平民 ×3、预言家 ×1、女巫 ×1、猎人 ×1（共 9 人，无警徽） |
| **胜负条件（屠边）** | 3 狼全部出局 → 好人胜；3 神全部出局 **或** 3 民全部出局 → 狼人胜 |
| **暗牌规则** | 白天投票放逐与夜晚倒牌均**不翻底牌**；仅狼人自爆与猎人开枪暴露身份 |
| **狼队夜间行动** | 夜间加密聊天室商量战术 + 投票落刀（按钮角标实时显示队友意向，少数服从多数，可空刀） |
| **狼人白天自爆** | 首夜遗言、白天麦序发言、平票 PK 发言期间，存活狼人可随时自爆（吞掉剩余遗言与投票，直接进黑夜） |
| **预言家** | 每晚查验 1 名存活玩家获知「好人 / 狼人」（与狼人/女巫阶段并行查验） |
| **女巫** | 解药、毒药各 1 瓶，同夜不可双药；**首夜可自救，第 2 夜起不可自救**；**解药用完后不再显示夜晚刀口** |
| **猎人** | 被狼刀或白天放逐可翻牌开枪带走 1 人（也可压枪）；**被女巫毒杀无法开枪** |
| **遗言规则** | 仅**首夜出局者**（含首夜猎人枪杀者）与**白天投票放逐者**有遗言；第 2 夜起夜死、白天枪杀、自爆均无遗言 |
| **放逐与平票 PK** | 严格麦序发言后全员暗投同时亮票；最高票平票进 PK 发言并由非 PK 玩家二次投票，仍平票则平安日入夜 |
| **夜晚防读秒** | 女巫阵亡、双药耗尽或全 AI 极速操作时，服务端强制补齐随机夜晚保底时长，杜绝听声读秒场外 |

---

## 9 套差异化 AI 性格人设

一局「1 真人 + 8 AI」保证所有 AI 席位性格与昵称 100% 不重复：

| 人设名称 | 席位称号 | 话量倾向 | 打法风格 |
| :--- | :--- | :--- | :--- |
| 沉稳逻辑派 | 推理大师 | 有信息时展开 | 紧盯票型与发言逻辑矛盾，没信息惜字如金 |
| 激进悍跳派 | 铁血悍跳 | 适中 | 拿狼敢首日起跳预言家抢话语权，拿神强势归票 |
| 深水倒钩派 | 暗影潜伏 | 简短克制 | 擅长卖聊爆队友做高身份，潜伏决赛圈偷轮次 |
| 直觉情绪派 | 听感大师 | 极简口语 | 重状态与语气听感，平时十几二十字直接过麦 |
| 老油条混子 | 藏神隐士 | 极简克制 | 言简意赅不把话说死，擅长藏神位防首刀 |
| 暴躁刚猛派 | 硬刚先锋 | 适中 | 被踩必正面硬刚回踩，极讨厌划水与聊场外 |
| 毒舌侦探派 | 毒舌侦探 | 极简犀利 | 废话极少，专挑前后矛盾与站边动机 |
| 佛系稳民派 | 佛系稳民 | 简短朴实 | 心态平和不乱冲，跟着扎实票型与逻辑稳步走 |
| 影帝戏精派 | 戏精影帝 | 适中生动 | 情绪感染力强，拿狼极擅长苦情反演与拉票 |

---

## 快速开始（本地开发）

### 环境要求
- **Node.js** `>= 20.x`（推荐 `v22.x`）
- **npm** `>= 10.x`

### 1. 克隆并安装依赖
```bash
git clone https://github.com/ZEKEziqi/werewolf-hybrid.git
cd werewolf-hybrid
npm install
```

### 2. 配置环境变量
复制示例配置为 `.env`：
```bash
cp .env.example .env
```

编辑 `.env`（兼容任意 OpenAI Chat Completions 接口，如 DeepSeek / 通义千问 / OpenAI / OpenRouter 等）：
```env
# 数据库连接（默认本地 SQLite，生产可切 PostgreSQL）
DATABASE_URL="file:./dev.db"

# 默认大模型配置（若留空 LLM_API_KEY，将自动启用内置轻量规则引擎试玩，也可在前端建房时通过 BYOK 临时填入）
LLM_BASE_URL="https://api.deepseek.com/v1"
LLM_API_KEY="sk-your-api-key"
LLM_MODEL="deepseek-chat"

# 服务监听端口与可选子路径前缀（本地开发留空即可）
PORT=3000
# NEXT_PUBLIC_BASE_PATH="/werewolf"
```

> **安全提示**：`.env` 与 `*.db` 均已加入 `.gitignore`，请勿将真实 API Key 提交至代码仓库。

### 3. 初始化数据库并启动
```bash
# 同步 Prisma Schema 并生成客户端
npm run db:push

# 启动开发服务器（Next.js + Socket.IO 同端口热更新）
npm run dev
```
浏览器打开 `http://localhost:3000` 即可开始游玩！

---

## 生产环境部署指南

支持直接根路径部署，也支持通过 `NEXT_PUBLIC_BASE_PATH` 挂载到已有 HTTPS 站点的子路径下（例如 `https://your-domain.com/werewolf`）。

### 1. 构建与启动
```bash
npm ci
npx prisma db push
npm run build
npm run start   # 等价于 tsx server.ts --prod（兼容 Windows / Linux / macOS）
```

### 2. Nginx 反向代理参考（含 WebSocket 升级）
如果部署在 `/werewolf` 子路径且监听本地 `127.0.0.1:3100`：
```nginx
location = /werewolf {
    proxy_pass http://127.0.0.1:3100;
    proxy_http_version 1.1;
    proxy_set_header Host $http_host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
}

location ^~ /werewolf/socket.io/ {
    proxy_pass http://127.0.0.1:3100;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $http_host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_buffering off;
    proxy_cache off;
    proxy_read_timeout 3600s;
    proxy_send_timeout 3600s;
}

location ^~ /werewolf/ {
    proxy_pass http://127.0.0.1:3100;
    proxy_http_version 1.1;
    proxy_set_header Host $http_host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

---

## 项目目录结构

```text
werewolf-hybrid/
├── prisma/
│   └── schema.prisma                 # Match / MatchSeat / GameEvent 事件溯源数据表
├── src/
│   ├── shared/                       # 前后端共享的强类型领域模型与协议
│   │   ├── personas.ts               # 9 套差异化 AI 人设与匿名代号池
│   │   └── types/
│   │       ├── game.ts               # 角色、阶段状态、公开/私有视野类型定义
│   │       └── socket.ts             # Socket.IO 强类型双向事件契约
│   ├── server/
│   │   ├── db.ts                     # Prisma 单例客户端
│   │   ├── engine/                   # 纯 TypeScript 确定性法官引擎
│   │   │   ├── JudgeStateMachine.ts  # 昼夜流转、技能结算、自爆、PK、屠边判胜
│   │   │   ├── ViewProjector.ts      # 物理视野裁剪器与匿名脱敏器
│   │   │   └── __tests__/            # Vitest 核心规则与隐私隔离单元测试
│   │   ├── ai/                       # 双层心智 AI 模块
│   │   │   ├── llmClient.ts          # OpenAI 兼容网关、快慢双通道与 JSON 容错
│   │   │   ├── contextBuilder.ts     # 五层记忆组装、去文风偏见与防注入沙盒
│   │   │   └── AgentOrchestrator.ts  # 情境话量引擎、狼聊协同与各阶段决策
│   │   └── socket/
│   │       ├── RoomManager.ts        # 房间联机、断线重连、AI热托管与拟人延迟
│   │       └── MatchPersistence.ts   # 完赛事件溯源持久化落库
│   ├── components/
│   │   ├── RoundTable.tsx            # 9 人环形圆桌（PC）与紧凑 9 宫格（H5）
│   │   ├── ActionConsole.tsx         # 分阶段技能/发言/投票/自爆操作台
│   │   ├── NotepadPanel.tsx          # 个人标身份记牌器与客观票型账本
│   │   └── NativeModal.tsx           # 基于原生 HTML <dialog> 的无障碍弹窗
│   ├── lib/
│   │   └── socket.ts                 # 客户端 Socket.IO 单例与本地会话持久化
│   └── app/
│       ├── page.tsx                  # 暗夜大厅（单人秒开 / 好友建房 / 近期复盘）
│       ├── room/[code]/page.tsx      # 暗黑圆桌对局剧场主页面
│       ├── replay/[id]/page.tsx      # 赛后全景内心 OS 时间轴复盘页
│       └── api/replays/              # 复盘列表与详情 REST 接口
├── server.ts                         # Next.js + Socket.IO 统一服务端入口
└── vitest.config.ts                  # Vitest 单元测试配置
```

---

## 开发与测试命令

```bash
npm run typecheck   # TypeScript 全量严格类型检查
npm test            # 运行 Vitest 确定性法官状态机与视野隔离测试
npm run build       # 构建 Next.js 生产产物
npm run dev         # 启动本地开发环境（热重载）
npm run start       # 启动生产服务
```

---

## 后续扩展方向（Roadmap）
- [ ] **12 人标准局**：支持预女猎白 / 预女猎守板子与完整警长竞选（上警、退水、警徽流、撕警徽）。
- [ ] **语音交互（TTS / STT）**：基于已预留的 `audioUrl` 事件字段接入多音色 AI 语音播报与真人语音转文字。
- [ ] **多模型同台擂台**：支持为 1~9 号不同 AI 席位分别指定不同厂商的大模型同场博弈与胜率统计。
- [ ] **匿名局图灵猜人小游戏**：终局揭晓前让存活/观战真人投票猜测谁是 AI 并计算图灵识别准确率。

## License
MIT
