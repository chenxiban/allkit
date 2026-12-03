# SPEC · Trae CN / Qoder CN 手动签到 + extra-provider 卡片布局修复

| 项 | 值 |
| --- | --- |
| 批次 | 12-03-provider-manual-checkin |
| 开工日 | 2026-12-03 |
| 执行方 | 当前 DSH 会话模型（据实记录，不作为分派依据） |

## §0 一页纸结论

给 Allkit 的 Trae CN、Qoder CN 两个 tab 补上「立即签到」手动按钮（与 MiniMax 一致），修复 extra-provider 卡片内容溢出卡片右侧的布局 bug，并（用户追加）补上 Trae/Qoder 账号 JSON 导入导出、修正页头副标。CARD-01 已完成代码、单测、线上部署与真实接口验证（Trae 两账号线上返回 `done`；Qoder 因缺设备身份如实回显 `ineligible`，符合预期，CLI 后再说）；CARD-02 已完成导入导出与副标，单测 8/8、整包 96/91/5（5 项为既有环境失败）。

## §1 现状实证

- `packages/allkit/lib/extra-providers.mjs` 的 `CFG` 里 `trae-cn` / `qoder-cn` 原为 `manual: false`，页面不显示签到按钮，只显示「由 Magpie 每日自动签到」。
- Qoder 卡片账号名是 36 位 uuid，把 `.mm-card` 内部 grid 轨道撑到 536px（卡片实际宽 ~365px），内容溢出到卡片外（用户 2026-12-03 截图红框指出）。
- 社区插件 `@magpie-community/opencode-trae-auth`（0.2.62）/ `opencode-qoder-auth`（0.2.87）已给出官方签到流程；本卡只移植调用，不重造登录。

## §2 目标与边界

**做**：Trae/Qoder 手动签到（读已登录令牌→官方接口→记录结果→页面 overlay）；卡片布局修复；单测；README 同步。

**不做**：不动 WorkBuddy / MiniMax 既有逻辑；不重造登录；不修改上游社区插件；不伪造 Qoder 成功。

## §3 接口 / 数据契约

- 页面按钮：`p.manual` 为 true 时显示「立即签到」，点击写 `options.pendingCheckin = { at, provider }`（MiniMax 仍走 `pendingMinimaxCheckin`）。
- 宿主消费：`consumePendingProviderCheckin(options)` 按 `at` 去重，调 `runProviderCheckin(provider)`。
- 结果文件：`allkit-provider-checkin.json`，结构 `{ at, lastAskedAt, byProvider: { <provider>: { <账号key>: { day, outcome, credit, streak } } } }`。
- 展示 overlay：`extra-providers.mjs` 读该文件，同日 `claimed`/`done` 覆盖原生 `plugin-checkin.json` 的同账号状态。

## §4 风险与红线

- ❌ 不改动 `minimax-checkin.mjs` / WorkBuddy 签到路径。
- ❌ 不在本地伪造「已通过」；线上验证以容器内真实接口返回为准。
- ❌ Qoder 无活动/无身份时必须如实回显，不得记为 claimed。
- 部署前必须备份线上 `/opt/magpie/config/allkit`。

## §5 验收口径

| # | 操作 | 期望 |
| --- | --- | --- |
| 1 | `node --test test/provider-checkin.test.mjs` | 11 项全 pass |
| 2 | 整包 `node --test` | 除 5 项既有环境失败外无新增失败 |
| 3 | 预览页 Qoder/Trae 卡片 scrollWidth | 等于卡片宽（无溢出） |
| 4 | 容器内 `runProviderCheckin('trae-cn')` | 两账号 `done`（当天已签，不重复加分） |
| 5 | 容器内 `runProviderCheckin('qoder-cn')` | `ineligible` + 明确 message |
| 6 | 线上 `data.js` | `trae-cn`/`qoder-cn` `"manual": true`，状态 overlay 正确 |

## §6 分卡索引

- `executables/CARD-01-trae-qoder-manual-checkin.md` —— 签到 + 布局 + 部署，状态：已执行 ✅。
- `executables/CARD-02-trae-qoder-import-export.md` —— Trae/Qoder 账号 JSON 导入导出 + 页头副标更新（用户 m00574/m00665 追加），状态：已执行 ✅。
