# CARD-03 · 保活前端展示 + 手动按钮 + 预警

| 项 | 值 |
| --- | --- |
| 批次 | 12-04-provider-keepalive |
| 对应 SPEC | §2.1 |
| 对应 design | §2 |
| 优先级 | P0 |
| 执行方 | 当前 DSH 会话模型 |
| 前置闸门 | CARD-01/02 通过 |
| 状态 | 待执行 |

> ⚠️ 最容易踩的坑：前端自己算到期，和后台不一致。前端只读 keepaliveSummary，不重复算。

## §0 白名单与红线
### 0.1 允许触碰
| # | 文件 | 改动 |
| --- | --- | --- |
| 1 | `packages/allkit/page/providers.js` | 每 provider 卡加保活区 |
| 2 | `packages/allkit/page/mm.css` | 保活区样式（走 token，无字面色值） |
| 3 | `packages/allkit/page/index.html` | providers.js 版本号 +1 |
### 0.2 红线
1. ❌ 颜色/字体只用 :root token。
2. ❌ 无动画 width/height；交互元素有 :focus-visible。
3. ❌ 不编造数据（上次/下次/结果全部来自真实 summary）。

## §1 前置实证
- 读 `lib/provider-keepalive.mjs` 的 `keepaliveSummary()` 输出结构。
- 读现有 `buildTransferBlock` / `mmCard` 结构，保活区沿用同一套 card 样式。

## §2 文件结构 / 落点
- `renderProvider` 里每 provider 头部加「保活」开关 + 汇总；
- `detailBlock`/`mmCard` 内加：上次保活时间+结果徽标、下次计划时间、到期预警（<3 天黄 / 掉登录红）、「立即保活」按钮（写 `pendingKeepalive:{at,provider,account}`）；
- 顶部概览加保活汇总（开启数 / 今日已保活 / 下次最近）。

## §3 执行步骤
1. 读 summary → 渲染开关（写 `pendingKeepaliveToggle`）。
2. 每账号行渲染 lastRun/lastResult/nextDue + 预警徽标。
3. 按钮写 `pendingKeepalive`，带二次确认（confirm）。
4. styles 走 token。

## §4 验证口径
| # | 操作 | 期望 |
| --- | --- | --- |
| 1 | `node --check page/providers.js` | OK |
| 2 | MCP Playwright 开线上插件页 | 开关/上次/下次/预警/按钮齐全、无溢出 |
| 3 | 点「立即保活」 | 状态更新为 renewed/kept，上次时间刷新 |
| 4 | 截图存证 | 截图路径贴 §5.2 |

## §5 执行记录
（执行后回填）

## §6 交接
前端可开关/手动/看状态；交 CARD-04 部署+验收。
