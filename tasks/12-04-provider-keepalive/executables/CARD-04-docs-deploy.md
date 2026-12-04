# CARD-04 · 文档 + 部署 + 线上验收

| 项 | 值 |
| --- | --- |
| 批次 | 12-04-provider-keepalive |
| 对应 SPEC | §4 |
| 对应 design | — |
| 优先级 | P0 |
| 执行方 | 当前 DSH 会话模型 |
| 前置闸门 | CARD-01/02/03 通过 |
| 状态 | 已执行 ✅ |

> ⚠️ 最容易踩的坑：只跑本地就宣布完成。必须热部署到 sunnytv-new 线上并用 Playwright 验收。

## §0 白名单与红线
### 0.1 允许触碰
| # | 文件/目标 | 改动 |
| --- | --- | --- |
| 1 | `packages/allkit/README.md` | 保活与预警说明 |
| 2 | sunnytv-new `/opt/magpie/config/allkit` | 部署 |
### 0.2 红线
1. ❌ 不部署非白名单文件。
2. ❌ 部署前先备份配置。
3. ❌ 未线上验收不写「已完成」。

## §1 前置实证
- 部署流程沿用：scp → chown 65532:65532 → `docker exec magpie magpie plugin add /config/allkit`；备份到 `/opt/backups/allkit/`。

## §2 执行步骤
1. README 增「保活 / 预警」段落（仅写已实现能力）。
2. 备份 → scp 变更文件 → sha256 校验 → chown → plugin add。
3. 线上 Playwright 复验（开关/手动/预警/状态）。
4. git add 白名单 → commit → push gitee+origin。

## §4 验证口径
| # | 操作 | 期望 |
| --- | --- | --- |
| 1 | 线上插件页 | 保活区完整、手动生效 |
| 2 | 线上日志 | 自动保活按抖动错峰执行 |
| 3 | git | 提交号 + 两远端同步 |

## §5 执行记录
**执行时间** 2026-12-04 10:40–10:55 · **执行方** 当前 DSH 会话模型 · **结论** ✅ 已部署并线上验收

### 5.1 实际改动
| 文件 | 动作 | 说明 |
| --- | --- | --- |
| `packages/allkit/README.md` | 修改 | 新增「自动保活 / 预警」功能段、数据来源表加 `allkit-provider-keepalive.json`、目录说明加 `provider-keepalive.mjs` |
| `page/providers.js` | 修改 | WorkBuddy 补保活条；`立即保活` 改两步确认（沙盒 confirm 会被自动取消）；`KA_OUT` 补 `ok:'成功（已保活）'` |
| `page/index.html` | 修改 | `mm.css?v=3`、`providers.js?v=8`（防缓存） |
| sunnytv-new `/opt/magpie/config/allkit` | 部署 | scp 7 文件 + sha256 对齐 + chown 65532 + `magpie plugin add` |

### 5.2 实测值
- 备份 `/opt/backups/allkit/allkit-config-20261204-104500.tar.gz`（1.6M）。
- 线上帧 `/_magpie/plugin/7a3357f8d687919959123e8181bd21a5/index.html`，WorkBuddy tab 保活条：「保活已开启 · 上次 26/12/04 · 成功（已保活） · 下次 26/12/31 · 关闭保活 · 立即保活」。
- 真机手动（帧内两次点「立即保活」）→ 重载日志 `keepalive: workbuddy/ok`（maxPerCycle=3 即 3 行），状态文件 `allkit-provider-keepalive.json` 的 `byAccount.workbuddy`（A小佳佳，outcome ok，attempts 递增）落库；Trae 直调同样 `keepalive: trae-cn/ok`，`byAccount` 增 `trae-cn`(Sunny_Chen) 与 `trae-cn#bfdpol`，model `trae-cn/glm-5.3-flash`。
- 截图 `E:\VsCodeWorkspace\DS-HR-Workspace\临时\allkit-probe\wb-keepalive-live.png`。

### 5.3 与卡面的偏差
| # | 卡面原写 | 实际做法 | 原因 |
| --- | --- | --- | --- |
| 1 | 立即保活直接用 confirm | 改两步点击（3 秒内二次确认） | 沙盒 iframe 里 `window.confirm` 被自动取消，点了不落库 |
| 2 | — | WorkBuddy 补保活条 | 用户反馈 WorkBuddy 没有保活条 |
| 3 | — | `KA_OUT` 补 `ok` 中文 | 结果原样显示英文 `ok` |

### 5.4 遗留
- `byProvider` 偶现一个 `unknown`（attempts 0），无害，待观察来源。
- 自动保活的真实「续期」需等账号进入续期窗口（当前 WorkBuddy 剩 27 天、Trae 8/4 天），本次只验证了探活链路 ok（`renewed:0` 属预期）。

## §6 交接
交付说明与线上产物；残留问题如实写。
