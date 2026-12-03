# CARD-01 · Trae CN / Qoder CN 手动签到 + 卡片布局修复

| 项 | 值 |
| --- | --- |
| 批次 | 12-03-provider-manual-checkin |
| 对应 SPEC | §2 / §3 / §5 |
| 优先级 | P0 |
| 执行方 | 当前 DSH 会话模型（据实记录，不作为分派或切换依据） |
| 前置闸门 | 无 |
| 状态 | 已执行 ✅ |

> ⚠️ 易踩坑：index.html 里 `mm.css?v=1` 会被浏览器缓存，改完 CSS 必须升版本号（→ `v=2`），否则线上看仍是旧样式。

---

## §0 白名单与红线

### 0.1 允许触碰的文件

| # | 文件 | 允许的改动 |
| --- | --- | --- |
| 1 | `packages/allkit/lib/provider-checkin.mjs` | 新建：Trae/Qoder 手动签到 + pendingCheckin 消费 |
| 2 | `packages/allkit/lib/extra-providers.mjs` | CFG manual 置 true + 读手动结果 overlay |
| 3 | `packages/allkit/index.mjs` | backgroundInit 消费 pendingCheckin |
| 4 | `packages/allkit/page/providers.js` | 非 MiniMax 的「立即签到」按钮写 pendingCheckin |
| 5 | `packages/allkit/page/mm.css` | `.mm-card`/`.card-top` 等防溢出 |
| 6 | `packages/allkit/page/index.html` | `mm.css?v=2` |
| 7 | `packages/allkit/test/provider-checkin.test.mjs` | 新建：11 单测 |
| 8 | `packages/allkit/README.md` | 文档同步 |
| 9 | `tasks/12-03-provider-manual-checkin/*` | 本卡与 SPEC |

### 0.2 红线

1. ❌ 不改 `minimax-checkin.mjs` 与 WorkBuddy 既有签到路径。
2. ❌ 不重造 provider 登录，不修改上游社区插件包。
3. ❌ Qoder 无活动 / 无设备身份时不得记为 claimed，必须如实回显。
4. ❌ 部署前必须备份线上 allkit 目录。

---

## §1 前置实证

1. `extra-providers.mjs` CFG 原 `trae-cn`/`qoder-cn` 为 `manual:false` → 页面无按钮。结论：需置 true 并接按钮。
2. Qoder 账号名 36 位 uuid 把 `.mm-card` grid 轨道撑到 536px，卡宽 365px → scrollWidth 555 溢出。结论：需 min-width:0 + minmax(0,1fr)。
3. 社区插件 trae-auth 0.2.62 / qoder-auth 0.2.87 已给出官方接口（Trae `checkin_credits` status/claim；Qoder `campaigns` CLAIM_BENEFIT）。结论：照此移植调用即可。

## §2 文件结构

- 新增 `lib/provider-checkin.mjs`：协议层（官方接口）+ 状态文件 `allkit-provider-checkin.json` 读写 + pendingCheckin 消费入口。
- 改 `lib/extra-providers.mjs`：manual 开关 + 展示 overlay。
- 改 `index.mjs`：backgroundInit 调 `consumePendingProviderCheckin`。
- 改 `page/providers.js`：按钮分流。
- 改 `page/mm.css` / `page/index.html`：布局 + 缓存版本号。
- 新增 `test/provider-checkin.test.mjs`。

## §3 执行步骤

1. `provider-checkin.mjs`：`runProviderCheckin` 读 `plugin-auth.json` 账号 → 逐账号 `traeCheckinOne`/`qoderCheckinOne` → 写 `allkit-provider-checkin.json`（按 day 覆盖）。
2. `extra-providers.mjs`：`readManualState().byProvider[p]` 用 `manualToday`（同日 claimed/done）覆盖原生 `plugin-checkin.json` 状态。
3. `index.mjs`：`consumePendingProviderCheckin(options)` 按 `at` 去重，调 `runProviderCheckin` 并 log。
4. `providers.js`：p.manual 时按钮，MiniMax 走 `pendingMinimaxCheckin`，其它走 `pendingCheckin:{at,provider}`。
5. `mm.css`：`.mm-card{min-width:0;grid-template-columns:minmax(0,1fr)}` 等；`index.html` `mm.css?v=2`。

## §4 验证口径

| # | 命令 / 操作 | 期望 | 结果 |
| --- | --- | --- | --- |
| 1 | `node --test test/provider-checkin.test.mjs` | 11 pass | [x] 11 pass 0 fail |
| 2 | 整包 `node --test` | 除 5 项既有环境失败外无新增 | [x] 88/83/5（5 项 stash 复核同样失败） |
| 3 | 预览页 Qoder/Trae 卡 scrollWidth | == 卡片宽 | [x] 365==365 全不溢出 |
| 4 | 容器内 `runProviderCheckin('trae-cn')` | 两账号 done | [x] Sunny_Chen + 用户3611858080823 均 done credit100 |
| 5 | 容器内 `runProviderCheckin('qoder-cn')` | ineligible + message | [x] 如实回显缺设备身份 |
| 6 | 线上 `data.js` | manual:true + overlay 正确 | [x] trae/qoder manual true，状态正确 |

## §5 执行记录

**执行时间**：2026-12-03 15:1x–15:28 / **执行方**：当前 DSH 会话模型 / **结论**：✅ 已完成

### 5.1 实际改动

| 文件 | 动作 | 说明 |
| --- | --- | --- |
| lib/provider-checkin.mjs | 新增 | Trae/Qoder 签到 + pendingCheckin 消费，约 15KB |
| lib/extra-providers.mjs | 修改 | manual:true + 手动结果 overlay |
| index.mjs | 修改 | backgroundInit 调 consumePendingProviderCheckin |
| page/providers.js | 修改 | 按钮分流写 pendingCheckin |
| page/mm.css | 修改 | 卡片防溢出 |
| page/index.html | 修改 | mm.css?v=2 |
| test/provider-checkin.test.mjs | 新增 | 11 用例 |
| README.md | 修改 | 3 处同步 |

### 5.2 实测值

- 单测：`11 pass 0 fail`。
- 线上 trae-cn：`[{"key":"trae-cn","outcome":"done","credit":100},{"key":"trae-cn#bfdpol","outcome":"done","credit":100}]`。
- 线上 qoder-cn：`outcome:"ineligible"`, message「今日暂无每日积分活动；Qoder 按设备发放，装上 Qoder CN 客户端 / CLI 后可能才会出现」。
- 布局：mm.css?v=2 下 minW=0px，所有卡 scrollWidth=365=cardW，overflow:false。
- 部署：备份 `/opt/magpie/allkit-backup-20261203-152525.tgz`；`magpie plugin add /config/allkit` 重载成功。

### 5.3 与卡面的偏差

| # | 卡面原写 | 实际做法 | 原因 |
| --- | --- | --- | --- |
| 1 | 预览页点按钮验 | 改到线上容器内真跑接口验证 | 预览 data.js 为旧 fixture 无 manual，改 index.html 又被 Set-Content 弄乱码；线上真接口更可信 |

### 5.4 遗留

- Qoder 真实领取需装 Qoder CN 客户端 / CLI 提供设备身份（用户已说「然后再说装cli的事」，本卡不处理）。
- 部署重载瞬间出现一次 `Cannot find module './lib/provider-checkin.mjs'` 瞬时错误（scp 分步竞态），后续快照均正常，无需整改。

## §6 交接

改动文件见 §5.1；线上产物 `/opt/magpie/config/allkit`（容器内 `/config/allkit`）+ 状态文件 `/opt/magpie/config/magpie/allkit-provider-checkin.json`。下一卡：无（Qoder CLI 安装待用户另行拍板）。
