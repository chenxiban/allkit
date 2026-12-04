# CARD-02 · 保活调度接入 + 状态持久化

| 项 | 值 |
| --- | --- |
| 批次 | 12-04-provider-keepalive |
| 对应 SPEC | §3.1 / §3.2 |
| 对应 design | §2 / §3 |
| 优先级 | P0 |
| 执行方 | 当前 DSH 会话模型 |
| 前置闸门 | CARD-01 通过 |
| 状态 | 待执行 |

> ⚠️ 最容易踩的坑：所有账号同一时刻触发。必须走 planNextDue 的抖动/错峰，别用统一 cron 点。

## §0 白名单与红线
### 0.1 允许触碰
| # | 文件 | 改动 |
| --- | --- | --- |
| 1 | `packages/allkit/index.mjs` | backgroundInit 接入 keepaliveTick + 消费手动触发 |
### 0.2 红线
1. ❌ 不让账号集中同一分钟保活。
2. ❌ 失败不重试风暴（指数退避）。
3. ❌ 不加超过现有 20s 加载预算的同步阻塞（放后台）。

## §1 前置实证
- 参考 `index.mjs` 现有 checkinTick / transferTick 的调度写法（后台跑、try/catch、不打 token）。

## §2 文件结构
`index.mjs` 仅加：import、backgroundInit 内一次调度接线、定时 tick。

## §3 执行步骤
1. import `keepaliveTick, consumePendingKeepalive`。
2. backgroundInit：先 `consumePendingKeepalive({client})`（手动触发优先），再 `keepaliveTick()`。
3. 定时：沿用插件既有 tick 机制（或 setInterval 分钟级）在后台执行 keepaliveTick。
4. 日志：`keepalive provider=X account=Y result=renewed next=...`（不含 token）。

## §4 验证口径
| # | 操作 | 期望 |
| --- | --- | --- |
| 1 | `node --check index.mjs` | OK |
| 2 | 部署后看线上日志 | 各账号分布不同分钟，无同刻集中 |
| 3 | 状态文件 | allkit-provider-keepalive.json 有 lastRun/nextDue/lastResult |

## §5 执行记录
（执行后回填）

## §6 交接
自动保活可跑；交 CARD-03 做前端展示与手动按钮。
