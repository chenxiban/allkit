# Allkit（packages/allkit）

Magpie 的**聚合签到**插件：一个页面看 WorkBuddy、MiniMax Code、Trae CN 与 Qoder CN 的账号、签到与用量，按 provider 分 tab 切换。

> 版本 `0.1.0` · Magpie 插件 · 零 npm 依赖 · MIT · 作者 sunnychen

## 它做什么

- **provider tab**：顶部「聚合签到」下按 provider 切换（WorkBuddy / MiniMax Code / Trae CN / Qoder CN）。
- **账号概览**：剩余/总额、已用进度、今日所得/消耗、账号可用数、最近到期；总量进度条可在「已用 / 剩余」间切换。
- **登录态**：WorkBuddy / Trae / Qoder 显示令牌剩余天数；MiniMax Code 的访问令牌几小时一换、由刷新令牌自动续期，故显示「登录态：有效（自动续期）」，不报剩余天数。
- **每日签到补位**：WorkBuddy、MiniMax Code、Trae CN 由 Magpie 原生签到；MiniMax、Trae CN、Qoder CN 都支持「立即签到」手动补签。Trae 走官方 `checkin_credits` status/claim 接口，Qoder 走每日 `campaigns` 领取；Qoder 缺设备身份或当前没有活动时会如实回显原因（如「今日暂无每日积分活动，装上 Qoder CN 客户端 / CLI 后可能才会出现」），不伪造成功。
- **账号导入/导出**：WorkBuddy 走 wb-switch；MiniMax Code、Trae CN、Qoder CN 各用本 provider 的 JSON（含令牌，可恢复登录，导出文件落 `$XDG_CONFIG_HOME/magpie/allkit-exports`）。导入先 dry-run 预览「将写多少」，确认无误再点「确认写入」落库，落库前 `plugin-auth.json` 自动备份；Trae/Qoder 只动本 provider 的账号，不碰 WorkBuddy/MiniMax。
- **自动保活 / 预警**：按各账号到期时间自动排期（带 ±抖动、错峰，避免所有账号同一时刻打同一出口 IP），在进入续期窗口前用该账号经 Magpie 网关发一个 1-token 的 `chat/completions`（带该 provider 客户端 UA，不耗额度）触发上游刷新。每个 provider 有「保活」条：开关、上次保活时间与结果、下次计划时间、到期未续上的红字预警，以及「立即保活」手动按钮；默认开启，可在页面关闭。状态落 `allkit-provider-keepalive.json`（不含令牌）。
- **卡片 / 紧凑**：紧凑行可点开看明细。

## 数据来源（只读，不含令牌）

| 数据 | 来源 |
| --- | --- |
| 账号与到期 | `plugin-auth.json` |
| 今日签到（所得 / 连签） | `plugin-checkin.json`（Magpie 原生签到写的） |
| 总额 / 已用 / 剩余 / plan | `quotas.json` |
| 今日消耗 | `credits-daily.json` 的 `days[今天]` |
| 手动签到结果 | `allkit-minimax-checkin.json`（本插件自己发起后记录） |
| 手动签到结果（Trae / Qoder） | `allkit-provider-checkin.json`（本插件自己发起后记录，同名账号按当天覆盖展示） |
| 保活状态 | `allkit-provider-keepalive.json`（本插件按 tick 自检后写，不含令牌） |

页面在 Magpie 沙盒 iframe 里只读快照 `page/data.js`，不联网、不含令牌。

## 工具（前缀 `allkit_`）

```
allkit_pool    --action list|import|export   账号池（默认 MiniMax Code，导入默认 dry-run）
allkit_growth  --action status|task|school|travel|streak|daily
allkit_models                                模型目录/套餐（只读）
allkit_usage   --period 1d|7d|30d [--detail N]
```

## 安装

从 Magpie 插件市场（Plugins 侧栏里的 **Allkit**）一键安装，或在命令行按 npm 包名装：

```bash
magpie plugin add magpie-allkit        # 已发布到 npm 后，市场里显示为 Allkit
magpie plugin add npm:magpie-allkit    # 显式按 npm 包名装
```

本地开发时直接从仓库目录装：

```bash
magpie plugin add ./packages/allkit
```

## 目录

```
index.mjs          插件入口：工具 + 加载时刷新快照（含写盘节流，避免本地插件热重载死循环）
lib/               账号池、签到、用量、MiniMax 与通用 provider 适配（minimax*.mjs / extra-providers.mjs / provider-checkin.mjs：Trae、Qoder 手动签到 / provider-keepalive.mjs：自动保活）、页面快照
page/              index.html / app.js / providers.js（provider tab）/ style.css / mm.css / icon.svg
tools/             命令行：导入、巡检、重生成快照
```

## 许可

MIT © 2026 sunnychen。基于 [wbkit](https://github.com/zseeu1/wbkit)（Copyright © 2026 zseeu1，MIT）改名与扩展；上游及第三方 MIT 署名见 [`NOTICE`](./NOTICE)。
