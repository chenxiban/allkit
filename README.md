# Allkit

Magpie 的「聚合签到」插件仓库（伞形）：每个子目录是一个可独立 `magpie plugin add` 的插件。

## 现在有

| 子目录 | 说明 |
| --- | --- |
| [`packages/allkit`](./packages/allkit) | 聚合签到插件（当前基于 wbkit 0.5.11 的 WorkBuddy 能力改名而来，作者：sunnychen）。WorkBuddy 账号、签到、用量、立即签到、卡片/紧凑；后续在同一页面加 MiniMax Code tab。 |

## 说明

- 本仓库源自 wbkit（MIT），已按用户要求原样搬入并改名为 `allkit`；`packages/allkit/NOTICE`、`LICENSE` 保留原始 MIT 归属以满足许可要求。
- 临时产物、探查脚本在 `E:\VsCodeWorkspace\codexdata`，不进仓库。
- 作者：sunnychen。

## 仓库地址

- GitHub: https://github.com/chenxiban/allkit.git
- Gitee: https://gitee.com/yongjiachenAdvance/allkit.git

## 安装

```bash
magpie plugin add ./packages/allkit
```
