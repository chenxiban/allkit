# CARD-01 · 保活触发机制验证 + 核心模块

| 项 | 值 |
| --- | --- |
| 批次 | 12-04-provider-keepalive |
| 对应 SPEC | §3.2 / §1.2 / §1.6 |
| 对应 design | §1.1 / §1.2 / §1.5 |
| 优先级 | P0 |
| 执行方 | 当前 DSH 会话模型（据实记录，不作为分派或切换依据） |
| 前置闸门 | 无 |
| 状态 | 已执行 ✅ |

> ⚠️ 最容易踩的坑：以为能直接调 `auth.refresh`——插件拿不到；也别假设能按账号定向，必须实测（结论见 §5.2）。保活请求还必须戴各家客户端 UA（用户 2026-12-04 追加）。

## §0 白名单与红线
### 0.1 允许触碰
| # | 文件 | 改动 |
| --- | --- | --- |
| 1 | `packages/allkit/lib/provider-keepalive.mjs` | 新建核心模块 |
| 2 | `packages/allkit/test/provider-keepalive.test.mjs` | 新建单测 |
| 3 | `tasks/12-04-provider-keepalive/SPEC.md` | §1.6 UA 实证、§3 契约对齐 |
| 4 | `tasks/12-04-provider-keepalive/executables/CARD-01-keepalive-core.md` | 回填 |

### 0.2 红线
1. ❌ 不改 provider-auth/plugin-auth 令牌。
2. ❌ 保活请求 max_tokens=1、只发免费/最省模型。
3. ❌ 不打印/落盘 token。
4. ❌ 未验证账号定向前，不宣称逐账号保活。
5. ❌ 保活请求必须带该 provider 官方客户端 UA，不许用通用/默认 UA 冒充。

## §1 前置实证
### 1.1 触发链路实测（已做）
- 容器内 `POST 127.0.0.1:3425/v1/chat/completions`，body `{model:"workbuddy/hy4flash-free",messages:[{role:"user",content:"ping"}],max_tokens:1}` → **HTTP 200，无需 Authorization key**，返回 `completion_tokens=1`（成本≈0）。`/v1/models`：3425=200、3430=401（web）、3424=000。
- 结论：网关 OpenAI 兼容入口在 3425，本机回环信任、可无 key 发 1-token 请求触发 provider 插件（进而触发 `auth.refresh`）。

### 1.2 账号定向探测（结论：只能 provider 级）
- 用真实 27 个账号跑一轮 `runOnce`：`accounts_total=27`，`per_provider={workbuddy:13,trae-cn:2,qoder-cn:1,minimax-code:11}`。目标 key=`workbuddy` 发请求后，实际命中的是账号「A小佳佳」，而非按 storeKey 精确指定。
- 结论：magpie 网关按 **provider 路由**，无法把请求钉到某个 storeKey → 保活只能做 **provider 级轮询**，逐账号覆盖率不保证（CARD-02 需按此设计并如实说明）。

### 1.3 各家客户端 UA（从插件源码摘原文，供 §0.2-5）
- WorkBuddy `WorkBuddy/5.9.3`（`"WorkBuddy/"+site.app`，site.app=5.9.3）；MiniMax Code `MiniMaxCode`（global `MiniMaxAgent`）；Trae CN `VSCode 1.107.1 (TRAE SOLO CN)`；Qoder `Qoder`。

## §2 文件结构
```
packages/allkit/
├── lib/provider-keepalive.mjs        # 新建：UA/到期/抖动/排期/probe/runOnce/状态/汇总
└── test/provider-keepalive.test.mjs  # 新建：18 用例（全注入 fetch，不联网）
```

## §3 执行步骤（实际实现）
1. 复用 `lib/pools.mjs` 的 `CONFIG_DIR`、`lib/store.mjs` 的 `atomicJson`；状态文件 `allkit-provider-keepalive.json`。
2. `earliestExpiryAt(account)`：`min(expires, refreshExpiresAt)` 取正。
3. `jitterMs(key, seed, jitterSec)`：sha256 取模 → ±jitterSec 确定性抖动。
4. `nextDueAt(account, settings, now, seed)`：`earliest - lead - safety + jitter`；已过点则 `now+retry`；无到期走 `unknownInterval`。
5. `isDue` / `planDue(accounts, state, settings, now)`：按紧急度排序取前 `maxPerCycle`。
6. `resolveGatewayBase`（settings > ALLKIT_GATEWAY_BASE > MAGPIE_ADDR 端口 > 3425）。
7. `DEFAULT_USER_AGENTS` / `uaFor(provider, settings)`：各家客户端 UA。
8. `pickModel(provider, settings, base, fetchImpl)`：override > 内置首选（workbuddy/hy4flash-free 等）> `/v1/models` 同前缀。
9. `probeOnce({base, model, fetchImpl, ua})`：POST max_tokens=1，带 UA，读 `X-Magpie-Sign-In`。
10. `runOnce(...)`：单步执行并写状态（lastAttemptAt/lastOutcome/attempts/renewals/nextDueAt）。
11. `keepaliveSummary(state)`：provider 级汇总给前端（CARD-03 用）。

## §4 验证口径
| # | 命令 / 操作 | 期望 | 结果 |
| --- | --- | --- | --- |
| 1 | `node --check lib/provider-keepalive.mjs` | OK | ✅ |
| 2 | `node --test test/provider-keepalive.test.mjs` | 全绿 | ✅ 18 pass / 0 fail |
| 3 | 全包 `node --test` | 除 5 个既有失败外全绿 | ✅ 112 tests / 107 pass / 5 fail（与改前一致） |
| 4 | 真机容器内跑 `run.mjs` | 200、attempted 1 条、写状态 | ✅ outcome=ok、attempts=1、nextDueAt 已写 |
| 5 | UA 头 | probeOnce 带 provider UA | ✅ 单测断言 `User-Agent: Qoder` |
| 6 | 账号定向 | 结论明确写 §1.2 | ✅ provider 级 |

## §5 执行记录
**执行时间** 2026-12-04 · **执行方** 当前 DSH 会话模型 · **结论** 触发链路通、核心模块完成、UA 已带、定向只能 provider 级。
**git commit** `04a07b8` · "feat(allkit): 保活核心模块 CARD-01（UA/到期/抖动/排程/probe/runOnce）" · 已推 gitee+origin（`ecb4f7d..04a07b8`）。
### 5.1 实际改动
| 文件 | 动作 | 说明 |
| --- | --- | --- |
| `packages/allkit/lib/provider-keepalive.mjs` | 新增 | 核心模块（约 300 行，含 UA 表） |
| `packages/allkit/test/provider-keepalive.test.mjs` | 新增 | 18 用例 |
| `tasks/12-04-provider-keepalive/SPEC.md` | 改 | §1.6 UA 实证 + §3 契约对齐实际 API |
| `tasks/12-04-provider-keepalive/executables/CARD-01-keepalive-core.md` | 改 | 本回填 |
### 5.2 实测值
- 真机 `run.mjs`：`accounts_total 27`；`per_provider {"workbuddy":13,"trae-cn":2,"qoder-cn":1,"minimax-code":11}`；`RESULT {"ran":true,"attempted":[{"key":"workbuddy","provider":"workbuddy","outcome":"ok","model":"workbuddy/hy4flash-free"}],"renewed":0}`；`STATE` 中 `workbuddy.lastOutcome=ok, attempts=1, nextDueAt 已写`。
- `renewed:0` 原因：该账号 access 剩约 27 天，不在续期窗口（WorkBuddy access<10 天才续）；请求 200 走通即证明链路成立，续期由插件在窗口内触发（窗口内会返回 `renewed`）。
- 单测：`test/provider-keepalive.test.mjs` 18 pass；全包 112 tests / 107 pass / 5 fail（5 既有：adopt×2、config-path、importer-rename、view）。
### 5.3 与卡面的偏差
| # | 卡面原写 | 实际做法 | 原因 |
| --- | --- | --- | --- |
| 1 | API `listKeepaliveAccounts/planNextDue/runKeepalive/keepaliveTick/consumePendingKeepalive` | 实现为 `earliestExpiryAt/jitterMs/nextDueAt/isDue/planDue/runOnce/keepaliveSummary/pickModel/probeOnce` | 更贴近「纯函数 + 单步可测」；tick/手动消费留 CARD-02 |
| 2 | 状态 schema `{version:2,providers:{...}}` | 扁平 `{settings,byAccount,events}` | 单实例够用，扁平更好读、更省事 |
| 3 | 未提 UA | 增加 `DEFAULT_USER_AGENTS`/`uaFor`，probeOnce 带 UA | 用户 m01431 追加「请求头要用各自客户端 UA」 |
| 4 | 预设可用 `Sunny-Key` | 实测网关 3425 回环无需 key | 减少密钥分发 |
### 5.4 遗留
- 账号定向无法精确到 storeKey（仅 provider 级），CARD-02 调度按 provider 轮询设计，并在 UI 如实说明覆盖率。
- CARD-02（index.mjs 定时 tick + 手动 `consumePendingKeepalive` + 退避）、CARD-03（前端）、CARD-04（README+部署+线上验收）未开始。

## §6 交接
交付 `lib/provider-keepalive.mjs` + 18 单测；关键结论：网关 3425 无 key 可发 1-token 请求、**只能 provider 级轮询**、保活请求带各家客户端 UA。下一卡 CARD-02 据此接定时调度。
