# CARD-02 · 保活调度接入 + 状态持久化

| 项 | 值 |
| --- | --- |
| 批次 | 12-04-provider-keepalive |
| 对应 SPEC | §3.1 / §3.2 |
| 对应 design | §2 / §3 |
| 优先级 | P0 |
| 执行方 | 当前 DSH 会话模型（据实记录，不作为分派或切换依据） |
| 前置闸门 | CARD-01 通过 |
| 状态 | 已执行 ✅ |

> ⚠️ 最容易踩的坑：所有账号同一时刻触发。必须走抖动/错峰，别用统一 cron 点。

## §0 白名单与红线
### 0.1 允许触碰
| # | 文件 | 改动 |
| --- | --- | --- |
| 1 | `packages/allkit/index.mjs` | 接入 `keepaliveStep`：backgroundInit 一次 + tickLater 5 分钟节流链 |
| 2 | `packages/allkit/lib/provider-keepalive.mjs` | 加 `listKeepaliveAccounts` / `keepaliveTick` / lastPendingAt 持久化 |
| 3 | `packages/allkit/test/provider-keepalive.test.mjs` | 加 3 用例（列表/manual/去重） |
### 0.2 红线
1. ❌ 不让账号集中同一分钟保活（沿用 `nextDueAt` 的 ±抖动）。
2. ❌ 失败不重试风暴（`retryMs` 5 分钟；同 tick 内不重试）。
3. ❌ 不阻塞加载（`backgroundInit` 里跑，`ALLKIT_LOAD_SYNC` 才同步）。
4. ❌ 日志不打 token。

## §1 前置实证
- `index.mjs` 现有 `checkinTick` / `travelTick` 都走 `tickLater`（5 分钟节流、`ALLKIT_LOAD_SYNC` 可同步），保活照抄这套写法。
- 网关 `POST 127.0.0.1:3425/v1/chat/completions` 无 key 返回 200（CARD-01 实证）。

## §2 文件结构
`index.mjs`：import `keepaliveTick`、`keepaliveStep` 函数、`tickLater` 链尾追加、`backgroundInit` 调一次、`_internal` 导出。

## §3 执行步骤（实际实现）
1. `index.mjs` import `keepaliveTick`；新增 `keepaliveStep(options)`（try/catch，日志 `keepalive: provider/outcome renewed=N`）。
2. `tickLater` 链尾 `.then(() => keepaliveStep(options))`，与签到/旅行同样 5 分钟节流。
3. `backgroundInit` 在 provider export 之后、`refreshPage` 之前 `await keepaliveStep(opts)`（手动触发+加载时一次）。
4. `keepaliveTick` 里消费手动触发 `options.pendingProviderKeepalive = {at, all?, provider?, account?}`：把选中账号 `nextDueAt=t-1` 强制本轮执行，用 `lastPendingAt` 去重。
5. 状态持久化：`writeKeepaliveState` 写 `settings/byAccount/events(≤50)/lastPendingAt/updatedAt`。
6. 默认 `enabled:true`（用户明确要自动保活），页面开关（CARD-03）可关。

## §4 验证口径
| # | 操作 | 期望 | 结果 |
| --- | --- | --- | --- |
| 1 | `node --check index.mjs` | OK | ✅ |
| 2 | `node --test test/provider-keepalive.test.mjs` | 全绿 | ✅ 21 pass / 0 fail |
| 3 | 全包 `node --test` | 除 5 既有失败外全绿 | ✅ 117 tests / 112 pass / 5 fail |
| 4 | 手动触发同 at 连调两次 | 第二次不重复发 | ✅ 单测覆盖 |
| 5 | 状态文件字段 | settings/byAccount/lastPendingAt 齐 | ✅ 单测往返覆盖 |
| 6 | 部署后线上日志 | 各账号分布不同分钟 | ⏳ CARD-04 部署后验（本轮未部署） |

## §5 执行记录
**执行时间** 2026-12-04 · **执行方** 当前 DSH 会话模型 · **结论** 调度接线完成，默认开启，手动触发+去重+状态持久化到位。
### 5.1 实际改动
| 文件 | 动作 | 说明 |
| --- | --- | --- |
| `packages/allkit/index.mjs` | 改 | import、keepaliveStep、tickLater 链、backgroundInit、_internal |
| `packages/allkit/lib/provider-keepalive.mjs` | 改 | listKeepaliveAccounts / keepaliveTick / lastPendingAt / enabled 默认 true |
| `packages/allkit/test/provider-keepalive.test.mjs` | 改 | +3 用例 |
| `tasks/12-04-provider-keepalive/executables/CARD-02-keepalive-scheduler.md` | 改 | 本回填 |
### 5.2 实测值
- `node --check index.mjs` OK；`node --test test/provider-keepalive.test.mjs` → 21 pass；全包 `117 tests / 112 pass / 5 fail`（5 既有：adopt×2、config-path、importer-rename、view）。
- 手动触发同 `at` 连调：第二次 `attempted.length=0`（`lastPendingAt` 去重 + nextDueAt 前移）。
### 5.3 与卡面的偏差
| # | 卡面原写 | 实际做法 | 原因 |
| --- | --- | --- | --- |
| 1 | import `consumePendingKeepalive` 单独函数 | 把手动触发消费并入 `keepaliveTick(options)`（读 `options.pendingProviderKeepalive`） | 少一个函数、少一处状态，逻辑内聚 |
| 2 | 定时用 setInterval/独立 tick | 复用现有 `tickLater`（chat 请求时 5 分钟节流）+ 加载时一次 | 不加新计时器，跟现有调度一致 |
| 3 | 未提默认开关 | `enabled` 默认 `true` | 用户明确要「自动保活」；页面可关 |
### 5.4 遗留
- 真实「续上」需账号进入续期窗口（access 剩 <10 天或 lead 内）才可见 `renewed`；部署后由 CARD-04 观察。
- CARD-03 前端、CARD-04 README+部署+线上验收 未开始。

## §6 交接
自动保活可跑（加载时 + 5 分钟节流 + 手动触发）。交 CARD-03 做前端开关/上次/下次/预警/手动按钮。
