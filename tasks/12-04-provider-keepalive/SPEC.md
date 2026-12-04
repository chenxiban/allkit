# SPEC · Provider 账号保活 + 到期预警（Allkit 插件）

| 项 | 值 |
| --- | --- |
| 批次 | 12-04-provider-keepalive |
| 状态 | 已批准并执行中（用户 2026-12-04「两种都做 继续干吧」；CARD-01 已执行，CARD-02/03/04 待做） |
| 执行方 | 当前 DSH 会话模型（据实记录，不作为分派或切换依据） |

## §0 一页纸结论

用户要的是：插件里给 WorkBuddy / MiniMax Code / Trae CN / Qoder CN 的登录账号做**保活**——快到期时由插件按各账号到期时间**自动发一个最小请求**把令牌续上，同时能**手动**触发，并且**预警 + 保活状态对用户可见**。两种机制都做（自动定时 + 手动立即），且每个账号的保活时间要有**正负抖动、错峰**，不能所有账号同一时刻打（都是同一台服务器 IP，集中请求易被上游判异常）。

本批次做：读各账号到期 → 排期（含抖动/错峰）→ 到期前/定时用最小请求触发上游 `auth.refresh` → 用 `X-Magpie-Sign-In` 判定结果 → 页面展示开关/上次/下次/结果/预警 + 手动按钮 → 线上部署验收。

本批次不做：不自建登录、不直接改 token、不调用 `auth.refresh`（拿不到）、不动 provider 插件源码。

线上产物：Allkit 插件新增 `lib/provider-keepalive.mjs`、`index.mjs` 调度接入、`page/providers.js` / `page/mm.css` 展示、`test/provider-keepalive.test.mjs`；部署到 sunnytv-new `/opt/magpie/config/allkit`。

## §1 现状实证（已完成，可直接采信）

### 1.1 四个 provider 都有自动续期，靠插件 `auth.refresh`
- WorkBuddy：`LEAD_MS=5min`、`AHEAD_MS=10天`；access 28 天 / refresh 30 天；`ahead` 逻辑在 access 剩 10 天内、**有请求**时提前续，每次刷新滚新 30 天。
- Trae：`LEAD_MS=10min`；响应头 `X-Magpie-Sign-In: renewed|kept|expired`。
- Qoder：`REFRESH_LEAD=5min`、`RENEW_LEAD=10min`；refresh 一次性，换完即存。
- MiniMax：`LEAD_MS=10min`；refresh 一次性，换完即存。
- 各插件 README 一致：magpie 通过 `auth.refresh` 在「requests、models and usage 需要它」之前续期。→ **有请求就会触发续期**。

### 1.2 插件拿不到 refresh 口子，只能「发请求」
- 插件入参 `input.client` 只有 `client.auth.set({path:{id},body})`（写 auth）与 `client.app?.log?.()`；全仓插件内 `client.*` 仅 `auth`/`app`，**无 `client.auth.refresh`、无 chat 调用方法**。
→ 结论：保活只能经 **本地 Magpie 网关发一次真实请求**，让核心去调该 provider 的 `auth.refresh`。

### 1.3 网关与鉴权
- 网关监听 `[::]:3425`（不同 run 端口会变，实现时从 `gateway.json` / `settings.json` 读，不写死）。
- `caller-keys.json` 有可用 key（`Sunny-Key` 无模型限制；另有若干限模型 key）。
- `/v1/models` 无有效 key 返回 401，说明网关存在 OpenAI 兼容入口。

### 1.4 各 provider 最省/免费模型（保活用，尽量 0 成本）
- `workbuddy/hy4flash-free`（免费）、`trae-cn/glm-5.3-flash`、`qoder-cn/qfmodel|dfmodel`、`minimax-code/MiniMax-M3.1-Flash`。
→ 结论：保活可发 1 token 到最省模型，成本近乎 0。

### 1.5 账号粒度
- `plugin-auth.json` 按账号键存（如 `trae-cn`/`trae-cn#suffix`、`qoder-cn#…`、workbuddy 手机号键）。
- 上游是否支持「把网关请求钉到指定账号」尚未确认 → 列为 CARD-01 必须先验证的点（决定能否做到逐账号；否则降级为 provider 级轮询并如实说明覆盖率）。

### 1.6 保活请求必须戴各家客户端 UA（用户 2026-12-04 追加要求）
- 从各家 `opencode-*-auth` 插件源码摘到的真实 UA 原文：WorkBuddy `WorkBuddy/5.9.3`（`"WorkBuddy/" + site.app`，site.app=5.9.3）；MiniMax Code `MiniMaxCode`（global 用 `MiniMaxAgent`）；Trae CN `VSCode 1.107.1 (TRAE SOLO CN)`；Qoder `Qoder`。
- 说明：请求经 magpie 网关转发时，真正打给 provider 的 UA 由 provider 插件自己设置（已是各家客户端 UA）；本插件在「发给网关的这一跳」也带同样 UA，保证整条链路指纹一致。陌生 UA 会被上游当异常流量（Trae 曾对 Bun 的 UA 回 9074）。→ 已落地 `lib/provider-keepalive.mjs` 的 `DEFAULT_USER_AGENTS` / `uaFor()`。

## §2 目标与边界

### 2.1 目标
- 自动保活：按每账号到期时间 + 抖动错峰，到期前/定时触发最小请求续期。
- 手动保活：单账号 / 单 provider / 全部「立即保活」。
- 预警：到期前 N 天（默认 3）黄色提醒；已掉登录红色。
- 可见：每账号显示保活开关、上次时间+结果、下次计划时间。

### 2.2 非目标
- 不实现新的登录方式；不代用户重登。
- 不改任何 provider 插件的 refresh 实现。
- 不做跨服务器的分布式调度（单 Magpie 实例内即可）。

## §3 接口与数据契约

### 3.1 状态文件 `allkit-provider-keepalive.json`
```
{ "settings": { "enabled":false, "jitterSec":600, "maxPerCycle":3, "userAgents":{}, ... },
  "byAccount": { "<storeKey>": { "provider","accountId","lastAttemptAt","lastOutcome",
    "lastSignIn","lastError","attempts","renewals","nextDueAt" } },
  "events": [ { "at":<ms>, "attempted":[{"key","provider","outcome","model"}] } ],
  "updatedAt": <ms> }
```

### 3.2 核心模块 API（lib/provider-keepalive.mjs，CARD-01 已实现）
- `readKeepaliveState(file?)` / `writeKeepaliveState(state, file?)`
- `earliestExpiryAt(account)`：access/refresh 取较小非零
- `jitterMs(key, seed, jitterSec)`：确定性 ±抖动
- `nextDueAt(account, settings, now, seed)` / `isDue(account, state, settings, now)`
- `planDue(accounts, state, settings, now)`：按紧急度取前 maxPerCycle
- `resolveGatewayBase(settings, env?)` / `pickModel(provider, settings, base, fetchImpl)`
- `uaFor(provider, settings)` + `DEFAULT_USER_AGENTS`（各家客户端 UA）
- `probeOnce({base, model, fetchImpl, ua})`：POST 1-token，读 `X-Magpie-Sign-In`
- `runOnce({accounts, settings, state, now, fetchImpl, modelFor, base, file})`：单步保活
- `keepaliveSummary(state)`：给前端的 provider 级汇总
- （CARD-02 再接：定时 tick、手动 `consumePendingKeepalive`）

## §4 验证口径

| # | 命令 / 操作 | 期望 |
| --- | --- | --- |
| 1 | `node --test test/provider-keepalive.test.mjs` | 全绿（含 renewed/kept/failed/退避/抖动分布） |
| 2 | 线上对某账号手动保活一次 | 响应 `X-Magpie-Sign-In: renewed` 或 plugin-auth.json 令牌/时间更新 |
| 3 | 检查当日消耗 | 每账号 1 次、max_tokens=1，额度变化可忽略 |
| 4 | 线上日志看 due 执行 | 各账号分布在不同分钟，无同刻集中 |
| 5 | Playwright 开线上插件页 | 保活开关/上次/下次/结果/预警齐全，手动按钮点后状态更新 |
| 6 | `git status` | 仅白名单文件，提交并推 gitee+origin 成功 |

## §5 风险与红线
1. ❌ 不读写改任何 token（只读到期判断）。
2. ❌ 保活请求不得超 `max_tokens=1`；不得命中高价模型。
3. ❌ 不打印/落盘 token、refresh。
4. ❌ 不让所有账号同时保活；必须抖动+错峰。
5. ❌ 不把「未验证的账号定向」写成已支持，CARD-01 结论如实。
6. 保活依赖网关可用；网关不可用时降级为「跳过并记录 failed」，不阻塞。

## §6 分卡索引
- CARD-01 触发机制验证 + 核心模块 `lib/provider-keepalive.mjs`（含账号定向可行性结论）
- CARD-02 调度接入 `index.mjs` + 状态持久化 + 退避
- CARD-03 前端展示（开关/上次/下次/预警/手动）
- CARD-04 README + 落卡回填 + 部署 + 线上验收

## §7 遗留 / 待用户拍板
见 design.md §4 的开放问题（默认值已给，用户可改）。
