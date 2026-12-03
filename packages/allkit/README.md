# Allkit

**Magpie 的聚合签到插件。** 一个页面把 WorkBuddy、MiniMax Code 等 provider 的账号、签到与用量放在一起，按 provider 分 tab 切换。

> 版本 `0.1.0` · magpie 插件 · 零 npm 依赖 · MIT · 作者 sunnychen

## 它是什么

Allkit 补在社区登录插件后面：供应商与登录交给社区插件（`@magpie-community/opencode-workbuddy-auth`、`@magpie-community/opencode-minimax-auth`），Allkit 负责它们没做的那半——

| 模块 | 说明 |
| --- | --- |
| 账号页 | 每个 provider 一个 tab，列出账号、剩余/总额、已用进度、今日所得/消耗、签到状态、连签、登录态剩余时长 |
| 每日签到补位 | 执行前先看 magpie 原生签到记录，已签过就不重复请求；支持「立即签到」手动补签 |
| 账号池 | 导入 / 导出 / 列表 / 探活，把导出 JSON 一次写进 magpie 多账号登录态 |
| 官方用量 | 按天 / 模型汇总请求与积分消耗（只读，不含提示词内容） |

## 长什么样

- **聚合 tab**：顶部标题「聚合签到」，下面一排 provider tab（WorkBuddy / MiniMax Code …）。
- **卡片视图**：一行三张，大号剩余积分 + 用量进度条 + 签到/plan 胶囊 + 登录剩余天数。
- **紧凑视图**：一行一账号，点「展开」看明细。
- **汇总条**：总积分 / 剩余 / 今日所得 / 今日消耗，附一条可在「已用 / 剩余」间切换的总量进度条。

## 它不做什么

- 不注册 provider、不接管登录，不和社区插件抢 id。
- 不替代 magpie 原生每日签到，只在没签过时补位，或按你点「立即签到」手动补。

## 数据来源

全部现取 magpie 已抓的官方数据，只读、不联网：`plugin-auth.json`、`plugin-checkin.json`、`quotas.json`、`credits-daily.json`。页面在沙盒 iframe 里只读加载时写的快照 `page/data.js`，**不含任何令牌**。

## 当前状态

- **WorkBuddy**：已接入（账号池、签到、立即签到、用量、卡片/紧凑）。
- **MiniMax Code**：tab 集成中（数据读取与手动签到代码已就绪，正在并入同一页面）。

## 安装

```bash
magpie plugin add ./packages/allkit
```

## 目录

```
index.mjs          插件入口：工具 + 加载时刷新快照
lib/               账号池、签到、用量、页面快照
page/              index.html / app.js / style.css / icon.svg（data.js 运行时生成）
tools/             命令行：导入、巡检、重生成快照
```

## 许可

MIT。本插件基于 wbkit（MIT，作者 zseeu1）的 WorkBuddy 能力改名与扩展而来，原始归属见 `NOTICE` 与 `LICENSE`。
