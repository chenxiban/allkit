# Allkit

Magpie 的**聚合签到**插件：一个页面看 WorkBuddy、MiniMax Code、Trae CN 与 Qoder CN 的账号、签到与用量，按 provider 分 tab 切换。

> 版本 `0.1.1` · Magpie 插件 · 零 npm 依赖 · MIT · 作者 sunnychen

## 长什么样

卡片视图（顶部按 provider 切 tab，大号余额 + 每个积分包的进度条）：

![卡片视图（Trae CN）](docs/shot-trae.png)

每个 provider 有独立的「立即签到」与「保活」条，保活显示上次结果和下次计划时间：

![Qoder CN](docs/shot-qoder.png)

MiniMax Code 的访问令牌几小时一换、由刷新令牌自动续期，登录态显示「有效（自动续期）」：

![MiniMax Code](docs/shot-minimax.png)

## 它做什么

- **provider tab**：顶部「聚合签到」下按 provider 切换（WorkBuddy / MiniMax Code / Trae CN / Qoder CN）。
- **账号概览**：剩余/总额、已用进度、今日所得/消耗、账号可用数、最近到期；总量进度条可在「已用 / 剩余」间切换。
- **登录态**：WorkBuddy / Trae / Qoder 显示令牌剩余天数；MiniMax Code 的访问令牌几小时一换、由刷新令牌自动续期，故显示「登录态：有效（自动续期）」，不报剩余天数。
- **每日签到补位**：WorkBuddy、MiniMax Code、Trae CN 由 Magpie 原生签到；MiniMax、Trae CN、Qoder CN 都支持「立即签到」手动补签。Trae 走官方 `checkin_credits` status/claim 接口，Qoder 走每日 `campaigns` 领取；Qoder 缺设备身份或当前没有活动时会如实回显原因，不伪造成功。
- **账号导入/导出**：WorkBuddy 走 wb-switch；MiniMax Code、Trae CN、Qoder CN 各用本 provider 的 JSON（含令牌，可恢复登录，导出文件落 `$XDG_CONFIG_HOME/magpie/allkit-exports`）。导入先 dry-run 预览「将写多少」，确认无误再点「确认写入」落库，落库前 `plugin-auth.json` 自动备份；Trae/Qoder 只动本 provider 的账号，不碰 WorkBuddy/MiniMax。
- **自动保活 / 预警**：按各账号到期时间自动排期（带 ±抖动、错峰，避免所有账号同一时刻打同一出口 IP），在进入续期窗口前用该账号经 Magpie 网关发一个 1-token 的 `chat/completions`（带该 provider 客户端 UA，不耗额度）触发上游刷新。每个 provider 有「保活」条：开关、上次保活时间与结果、下次计划时间、到期未续上的红字预警，以及「立即保活」手动按钮；默认开启，可在页面关闭。状态落 `allkit-provider-keepalive.json`（不含令牌）。
- **卡片 / 紧凑**：紧凑行可点开看明细。

## 它不做什么

- **不注册 provider、不接管登录**。账号的登录与令牌刷新由各 provider 的社区插件（`@magpie-community/opencode-workbuddy-auth`、`opencode-minimax-auth`、`opencode-trae-auth`、`opencode-qoder-auth`）负责，Allkit 只是后面补上的那一半。
- **不替换 Magpie 原生签到**。WorkBuddy / MiniMax / Trae 的每日签到仍由 Magpie 原生执行；Allkit 只补手动签到入口和状态展示，手动签到前会先看原生记录，已签过就不重复请求。
- **不把令牌带到页面**。页面在 Magpie 沙盒 iframe 里只读快照 `page/data.js`，不联网、不含任何令牌；账号与令牌只在插件进程里读写。

## 配置项

在 Magpie 的插件设置里改（写入插件 options，刷新页面即生效）：

| 选项 | 类型 | 默认 | 说明 |
| --- | --- | --- | --- |
| `autoCheckin` | 布尔 | `false` | 每日签到补位开关 |
| `checkinAt` | 时间字符串 | `09:05` | 每日签到时间（±3 分钟防风控） |
| `autoTravel` | 布尔 | `false` | 猫猫旅行开关 |
| `travelEveryMin` | 数字 | `30` | 旅行间隔（分钟，±20%） |
| `autoTasks` | 布尔 | `false` | 自动成长任务开关 |
| `taskAt` | 时间字符串 | — | 成长任务执行时间 |
| `density` | `card` / `compact` | `card` | 账号视图密度 |

自动保活默认开启，开关在页面每个 provider 的「保活」条里，状态存 `allkit-provider-keepalive.json`。

## 数据来源（只读，不含令牌）

| 数据 | 来源 |
| --- | --- |
| 账号与到期 | `plugin-auth.json` |
| 今日签到（所得 / 连签） | `plugin-checkin.json`（Magpie 原生签到写的） |
| 总额 / 已用 / 剩余 / plan | `quotas.json` |
| 今日消耗 | `credits-daily.json` 的 `days[今天]` |
| 手动签到结果 | `allkit-minimax-checkin.json`、`allkit-provider-checkin.json`（本插件发起后记录，同名账号按当天覆盖展示） |
| 保活状态 | `allkit-provider-keepalive.json`（本插件按 tick 自检后写，不含令牌） |

## 常见问题

**Q：改了开关，刷新页面后没变回来？**
开关的值写在插件 options 里，页面加载时会读实时 options 回显；若仍不对，多半是浏览器缓存了旧的 `app.js`，强制刷新（Ctrl+F5）一次即可。

**Q：点「立即签到」提示今日暂无活动 / 缺设备身份？**
Qoder CN 的每日积分需要该账号的设备身份，服务器上没有 Qoder 客户端 / CLI 时会如实回报；装上 Qoder CN 客户端或 CLI 后再试，或当日本就没有活动。Trae CN 同理，已签过会显示「今日已签」。

**Q：导入会不会把别的 provider 的账号弄丢？**
不会。Trae / Qoder 的导入只动本 provider 的账号；导入先 dry-run 预览，确认写入前 `plugin-auth.json` 会自动备份。

**Q：自动保活会不会耗额度？**
不会。保活只是发一个 `max_tokens: 1` 的极小请求去触发上游刷新，成本约等于 0，而且只在进入续期窗口前发。

**Q：页面上的余额和用量是从哪来的？**
全部来自 Magpie 写下的本地文件（见上表），页面只读快照，不联网、不含令牌。

## 工具（前缀 `allkit_`）

```
allkit_pool    --action list|import|export   账号池（默认 MiniMax Code，导入默认 dry-run）
allkit_growth  --action status|task|school|travel|streak|daily
allkit_models                                模型目录/套餐（只读）
allkit_usage   --period 1d|7d|30d [--detail N]
```

## 安装

从 Magpie 插件市场（Plugins → Discover → Unofficial 里的 **Allkit**）一键安装，或在命令行装：

```bash
magpie plugin add chenxiban/allkit      # 从 GitHub 仓库装（仓库根即插件）
magpie plugin add magpie-allkit         # 已发布到 npm 后按包名装
magpie plugin add npm:magpie-allkit     # 显式按 npm 包名装
```

本地开发时直接从仓库目录装：

```bash
magpie plugin add .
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
