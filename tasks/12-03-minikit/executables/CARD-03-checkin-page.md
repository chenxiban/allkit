# CARD-03 · 签到状态快照与页面

| 项 | 值 |
| --- | --- |
| 批次 | 12-03-minikit |
| 对应 SPEC | §3、§4.3 |
| 优先级 | P0 |
| 执行方 | 当前 DSH 会话模型 |
| 前置闸门 | CARD-01、CARD-02 |
| 状态 | 已执行 ✅ |

> 一句话坑：页面在沙盒 iframe 里，没网络、读不到账号，只能读加载时写好的 `page/data.js` 快照；按钮通过 `magpie.options.set` 回写 options。

---

## §0 白名单与红线
### 0.1 允许触碰的文件
| 序号 | 文件 | 允许的改动 |
| --- | --- | --- |
| 1 | `lib/checkin-read.mjs` | 新建，读 plugin-checkin.json 归一今日状态 |
| 2 | `lib/view.mjs` | 新建，写 page/data.js 快照（白名单字段） |
| 3 | `page/index.html` / `app.js` / `style.css` / `icon.svg` | 新建，状态页 |
| 4 | `index.mjs` | 加载时刷新快照 |

### 0.2 红线
- ❌ 快照里不许出现 `access`/`refresh`/任何令牌。
- ❌ 页面不许发起网络请求。
- ❌ 页面样式必须走 Hallmark Floor（token、focus-visible、reduced-motion 等）。

---

## §1 前置实证
- 1.1 `plugin-checkin.json` 键为 `minimax-code|<账号键>`，字段 `{day,outcome,credit,streak}`。
- 1.2 wbkit 页面：`page/data.js` 设 `globalThis.WBKIT`；`app.js` 用 `magpie.options.set` 回写 `pendingCheckin/pendingImport`。

## §2 文件结构
`lib/checkin-read.mjs` 产状态数组；`lib/view.mjs` 写 `page/data.js`；`page/*` 是静态页。

## §3 执行步骤
1. `checkin-read.mjs`：读 `<config>/plugin-checkin.json`，输出 `{accountKey, outcome, credit, streak, day}`。
2. `view.mjs`：合并「账号（uid/accountId/键/到期）」+「今日签到状态」，写 `page/data.js`，只放白名单字段。
3. 页面：账号卡列表 + 顶部汇总（今日已签数 / 总账号 / 连签）+ 导入导出区；**先走 Hallmark 流程再写 HTML/CSS**。
4. `index.mjs`：加载时调用 `view.writeSnapshot()`。

## §4 验证口径
| # | 命令或操作 | 期望 |
| --- | --- | --- |
| 1 | `node` smoke 指向临时 config 副本 | `data.js` 生成，字段正确、无令牌 |
| 2 | 服务器装插件后打开 3430 页面（获批准后） | 10 账号，今日「已签到」，连签 4–5，与 plugin-checkin.json 一致 |
| 3 | Hallmark `sloplint --render` | FAIL 全修 |

## §5 执行记录
**执行时间** 2026-12-03 · **执行方** 当前 DSH 会话模型 · **结论** 通过

### 5.1 实际改动
| 文件 | 动作 | 内容 |
| --- | --- | --- |
| `lib/checkin-read.mjs` | 新增 | 读 plugin-checkin.json 归一今日签到 |
| `lib/view.mjs` | 新增 | join 账号+签到+quotas+credits，写 page/data.js（白名单，无令牌） |
| `page/index.html / app.js / style.css / icon.svg / data.js` | 新增 | 面包屑+筛选+快照横幅+汇总条+账号卡（剩余/已用/签到/今日明细）+导入导出；卡片/紧凑、紧凑可展开 |

### 5.2 实测值（真实服务器数据 join）
- 快照：`{"total":10,"claimedToday":10,"totalLimit":58200,"totalRemaining":53273.78,"todayEarned":6400,"todayUsed":1032.45,"maxStreak":5}`，`HAS_TOKEN false`
- `sloplint --scope app`：`clean. 0 FAIL, 0 REFLEX, 0 WARN`
- Playwright 真开页面（注入 Magpie 亮色变量）：
  - 卡片视图截图 `codexdata\allkit-probe\shot-final.png`
  - 紧凑视图（已展开一条）截图 `codexdata\allkit-probe\shot-compact.png`
  - 10 账号、剩余/总/今日所得/今日消耗 与 quotas/credits/checkin 一致

### 5.3 与卡面偏差
| # | 卡面原写 | 实际做法 | 原因 |
| --- | --- | --- | --- |
| 1 | 仅展示签到状态 | 追加真实用量：总额/已用/剩余/今日所得/今日消耗 | 用户补充要求 |
| 2 | 页面自定义配色 | 改用 Magpie `--magpie-*` 变量 + color-mix | 用户要求与 Magpie 一致 |
| 3 | — | 紧凑行可展开 | 用户要求紧凑也能打开 |
| 4 | 按 uid join | 按 accountId(小写) join，uid 兜底 | quotas/credits 用 accountId |

### 5.4 git commit
无（Allkit 尚未 `git init`）

### 5.5 越界自检
快照无令牌；页面不联网；未改 magpie 其它配置 ✅

### 5.6 问题
`sloplint --render` 因本机无 puppeteer 未自动跑，改用 MCP Playwright 真开页面兜底验证。

### 5.7 遗留
「立即签到」按钮按 D2 不做（依赖 Magpie 原生每日签到）；手动签到若以后要，再单开卡。

## §6 交接
交付后可选扩展：手动签到（需 D2 拍板）、账号分组。
