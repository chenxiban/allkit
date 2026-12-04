# CARD-04 · 文档 + 部署 + 线上验收

| 项 | 值 |
| --- | --- |
| 批次 | 12-04-provider-keepalive |
| 对应 SPEC | §4 |
| 对应 design | — |
| 优先级 | P0 |
| 执行方 | 当前 DSH 会话模型 |
| 前置闸门 | CARD-01/02/03 通过 |
| 状态 | 待执行 |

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
（执行后回填）

## §6 交接
交付说明与线上产物；残留问题如实写。
