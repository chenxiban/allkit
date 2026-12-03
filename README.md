# Allkit

**Magpie 的聚合签到插件。** 一个页面看 WorkBuddy 与 MiniMax Code 的账号、签到与用量，按 provider 分 tab 切换。

> 版本 `0.1.0` · Magpie 插件 · 零 npm 依赖 · MIT · 作者 sunnychen

Allkit 补在社区登录插件后面：供应商与登录交给 Magpie 的社区插件（`opencode-workbuddy-auth`、`opencode-minimax-auth`），Allkit 负责它们没做的那一半——账号页、立即签到、账号导入导出、真实用量汇总。

## 功能

- **provider tab**：顶部「聚合签到」下按 provider 切换（WorkBuddy / MiniMax Code / Trae CN / Qoder CN，可扩展）。
- **签到能力**：WorkBuddy、MiniMax Code、Trae CN 由 Magpie 每日自动签到（MiniMax 另有「立即签到」手动补签）；Qoder CN 目前做账号+额度+消耗展示，签到受设备身份限制、待评估。
- **账号概览**：剩余积分/总额、已用进度、今日所得/消耗、账号数与可用数、最近到期。
- **总量进度条**：整页或单 provider 的总量，可在「已用 / 剩余」之间切换。
- **每日签到补位**：以 Magpie 原生签名为准，已签过不重复请求；支持「立即签到」手动补签。
- **账号池**：导入 / 导出，每个 provider 各用各的账号格式（WorkBuddy 用 wb-switch，MiniMax 用自身 JSON），写库前自动备份、导入默认 dry-run。
- **卡片 / 紧凑**两种密度，紧凑行可点开看明细；视觉与 Magpie 本体一致（走 `--magpie-*` 变量，明暗跟随）。

## 安装

```bash
magpie plugin add ./packages/allkit
```

装好后「设置 → 插件」出现 **Allkit**，带一个页面与若干工具。

## 使用

- **页面**：设置 → 插件 → Allkit。顶部切 provider tab；每个 tab 有概览、总量条、账号列表（卡片/紧凑）、立即签到、导入导出。
- **工具**（经 Magpie 的插件工具 MCP 暴露，前缀 `allkit_`）：

```bash
magpie tool allkit_pool   --action list
magpie tool allkit_pool   --action import --path ./accounts.json          # 默认 dry-run，只预览
magpie tool allkit_usage  --period 7d --detail 20
magpie tool allkit_growth --action status
```

## 数据来源与安全

全部只读 Magpie 已抓的官方数据（`plugin-auth.json`、`plugin-checkin.json`、`quotas.json`、`credits-daily.json`），页面在 Magpie 的沙盒 iframe 里只读加载时写的快照 `page/data.js`，**不联网、不含任何令牌**。

## 仓库结构

```
Allkit/
├── packages/
│   └── allkit/             # 插件本体（可独立 magpie plugin add）
│       ├── index.mjs       # 插件入口：工具 + 加载时刷新快照
│       ├── lib/            # 账号池、签到、用量、MiniMax 适配、页面快照
│       └── page/           # index.html / app.js / providers.js / style.css / mm.css
└── tasks/                  # 设计与执行记录
```

## 开发

```bash
cd packages/allkit
node --test          # 单元测试
magpie plugin add ./  # 就地加载调试
```

## 许可

MIT © 2026 sunnychen。

本项目基于 [wbkit](https://github.com/zseeu1/wbkit)（Copyright © 2026 zseeu1，MIT）改名与扩展而来；上游及其打包的第三方 MIT 代码署名见 [`NOTICE`](./NOTICE) 与 [`packages/allkit/NOTICE`](./packages/allkit/NOTICE)。供应商与登录由社区插件提供（独立安装，MIT）。
