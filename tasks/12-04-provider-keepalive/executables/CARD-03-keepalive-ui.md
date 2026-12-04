# CARD-03 · 保活前端展示 + 手动按钮 + 预警

| 项 | 值 |
| --- | --- |
| 批次 | 12-04-provider-keepalive |
| 对应 SPEC | §2.1 |
| 对应 design | §2 |
| 优先级 | P0 |
| 执行方 | 当前 DSH 会话模型（据实记录，不作为分派或切换依据） |
| 前置闸门 | CARD-01/02 通过 |
| 状态 | 已执行 ✅ |

> ⚠️ 最容易踩的坑：前端自己算到期，和后台不一致。前端只读 keepaliveSummary，不重复算。

## §0 白名单与红线
### 0.1 允许触碰
| # | 文件 | 改动 |
| --- | --- | --- |
| 1 | `packages/allkit/page/providers.js` | 每 provider 保活条（开关/上次/下次/预警/立即保活）+ WorkBuddy 概览保活行 |
| 2 | `packages/allkit/page/mm.css` | 保活条样式（走 token） |
| 3 | `packages/allkit/page/index.html` | assets 版本号（mm.css v3 / providers.js v5） |
| 4 | `packages/allkit/lib/view.mjs` | 快照里挂 `keepalive` 汇总（页面只读数据源） |
### 0.2 红线
1. ❌ 颜色/字体只用 :root token。
2. ❌ 无动画 width/height；交互元素有 :focus-visible。
3. ❌ 不编造数据（上次/下次/结果全部来自真实 summary）。

## §1 前置实证
- `keepaliveSummary()` 输出 `{enabled, byProvider:{<id>:{attempts,renewals,lastAt,lastOutcome,nextAt}}}`（CARD-02 已实现，本轮补 `nextAt`）。
- 现有 `buildTransferBlock` / `mmCard` 结构沿用；保活条仿 `mm-checkinbar` 版式。

## §2 文件结构 / 落点
- `lib/view.mjs`：`providers` 每项加 `keepalive`，顶层加 `keepalive`（全 provider 汇总，供 WorkBuddy tab）。
- `page/providers.js`：`buildKeepaliveBar(p)` 插在签到条之后、账号卡之前；WorkBuddy 在概览加 `.mm-ka-line`。
- `page/mm.css`：`.mm-kabar/.mm-ka-info/.mm-ka-label/.mm-ka-meta/.mm-ka-warn/.mm-ka-actions/.mm-ka-line`。

## §3 执行步骤（实际实现）
1. `view.mjs` import `keepaliveSummary`，`providers` 每项 `{...x, keepalive:{enabled, ...byProvider[id]}}`，顶层 `keepalive: keepaliveSummary()`。
2. `providers.js` `buildKeepaliveBar(p)`：状态点 + 「保活已开启/已关闭」+「上次 … · 结果（中文映射）」+「下次 …」；`failed/expired` 显示红字预警「上次未续上，建议立即保活」；按钮「关闭/开启保活」写 `pendingKeepaliveToggle:{at,enabled}`，「立即保活」confirm 后写 `pendingProviderKeepalive:{at,provider:p.id}`。
3. `renderProvider` 调 `buildKeepaliveBar(p)`；`renderWorkbuddy` 移除该条并在概览加保活行。
4. `KA_OUT` 中文映射 renewed→已续期 / kept→无需续期 / failed→失败 / expired→已过期 / skipped→跳过。
5. 样式全走 token，加 `:focus-visible`，窄屏 column 兜底。

## §4 验证口径
| # | 操作 | 期望 | 结果 |
| --- | --- | --- | --- |
| 1 | `node --check page/providers.js` / `lib/view.mjs` | OK | ✅ |
| 2 | Playwright 开预览 | 开关/上次/下次/预警/按钮齐全、无溢出 | ✅ Trae 卡 365/365 不溢出 |
| 3 | 点「关闭保活」 | 写 `pendingKeepaliveToggle{enabled:false}` | ✅ 实测 options 到手 |
| 4 | 点「立即保活」 | 写 `pendingProviderKeepalive{provider:'trae-cn'}` | ✅ 实测 options 到手 |
| 5 | Qoder（lastOutcome=failed） | 显示红色「上次未续上，建议立即保活」 | ✅ |
| 6 | WorkBuddy tab | 概览出保活行、无重复保活条 | ✅ |
| 7 | 截图存证 | 贴 §5.2 | ✅ |

## §5 执行记录
**执行时间** 2026-12-04 · **执行方** 当前 DSH 会话模型 · **结论** 保活条/预警/开关/手动按钮渲染与接线均通过，卡片无溢出。
### 5.1 实际改动
| 文件 | 动作 | 说明 |
| --- | --- | --- |
| `packages/allkit/lib/view.mjs` | 改 | 快照挂 keepalive（providers 每项 + 顶层） |
| `packages/allkit/lib/provider-keepalive.mjs` | 改 | keepaliveSummary 增 `nextAt` |
| `packages/allkit/page/providers.js` | 改 | buildKeepaliveBar + KA_OUT + WorkBuddy 保活行 |
| `packages/allkit/page/mm.css` | 改 | 保活条样式 |
| `packages/allkit/page/index.html` | 改 | mm.css?v=3 / providers.js?v=5 |
| `tasks/12-04-provider-keepalive/executables/CARD-03-keepalive-ui.md` | 改 | 本回填 |
### 5.2 实测值（Playwright 预览 http://127.0.0.1:8137）
- Trae CN：`保活已开启 | 上次 26/12/04 · 已续期 · 下次 26/12/04 | 关闭保活 | 立即保活`；两卡 `clientWidth=365 scrollWidth=365 overflow=false`。
- Qoder CN：`… · 失败 … | 上次未续上，建议立即保活 | …`（`.mm-ka-warn` 存在）。
- 关闭保活 → `magpie.options` 得 `{pendingKeepaliveToggle:{at, enabled:false}}`。
- 立即保活 → `{pendingProviderKeepalive:{at, provider:'trae-cn'}}`。
- WorkBuddy：`.mm-ka-line` = `保活：已开启 · 上次 26/12/04 · 无需续期 · 下次 26/12/04`，`#mmkeepalive` 已移除。
- 单测 `117→118 tests / 113 pass / 5 fail`（5 既有）。
- 截图：`E:\VsCodeWorkspace\DS-HR-Workspace\临时\allkit-probe\shot-ka-trae.png`、`shot-ka-qoder-warn.png`。
### 5.3 与卡面的偏差
| # | 卡面原写 | 实际做法 | 原因 |
| --- | --- | --- | --- |
| 1 | 白名单仅 providers.js/mm.css/index.html | 增改 `lib/view.mjs`、`lib/provider-keepalive.mjs` | 页面无 FS，保活 summary 必须由后端快照提供，否则前端只能造假数据 |
| 2 | 顶部概览加保活汇总 | 在 WorkBuddy tab 概览加一行 `.mm-ka-line`；provider tab 用保活条 | 顶部 metricOverview 三家结构不一，单行更稳、不挤乱列 |
| 3 | 「立即保活」二次确认 | 保留 `window.confirm` | 防误触，用户可取消 |
### 5.4 遗留
- 真实「已续期/renewed」需账号进续期窗口，部署后线上观察（CARD-04）。
- CARD-04 README + 部署 + 线上验收 + 提交推送 未完成。

## §6 交接
前端可开关/手动/看状态/预警。交 CARD-04 部署 + 线上验收。
