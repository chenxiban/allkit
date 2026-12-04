# SPEC · 12-04 MiniMax 登录态显示修正

## §0 一页纸
- **做了什么**：修 MiniMax Code tab 把短命访问令牌当登录有效期、导致「登录剩余 1 天」的错误显示；卡片改为「登录态：有效（自动续期）」，概览「最近到期」改为「自动续期」。其他 provider 不动。
- **没做什么**：不改登录/刷新逻辑；不改 WorkBuddy / Trae / Qoder 的登录天数显示与判定。
- **线上产物**：`packages/allkit` 部署到 sunnytv-new `/opt/magpie/config/allkit`，提交并推送 gitee + origin。

## §1 现状实证
- 线上 `plugin-auth.json` 11 个 minimax 账号的 `auth.expires` 均落在 2026-12-04 11:30~21:12 CST（距拉取 2~11 小时）。
- 改前 `lib/minimax.mjs:110` 为 `expires: num(auth?.expires)`；`page/providers.js` 的 `loginDays()=ceil((expires-now)/864e5)` → 全部「登录剩余 1 天」，概览「最近到期」显示今天。
- 其他家：WorkBuddy 27.8 天 / Qoder 23.3 天 / Trae 7.3 天（长令牌），显示正常。
- **结论**：MiniMax 的 `expires` 是短命访问令牌（`mmoat_`）到期，不是登录有效期；Magpie 用 refresh token 自动续期。

## §2 数据契约
- `buildMinimax` 账号字段新增 `autoRenew:boolean`、`tokenExpires:number`；`expires` 固定 0（不再驱动登录天数）。
- `stats.usable` = 有 refresh token 或访问令牌未过期；`stats.nearestExpiry` 跳过 autoRenew 账号（不把短令牌当登录到期）。
- `page/providers.js`：`a.autoRenew` 为真时卡片显示「登录态：有效（自动续期）」，隐藏「到期 / 剩 N 天」。

## §3 分卡索引
| 卡 | 主题 | 状态 |
| --- | --- | --- |
| CARD-01 | MiniMax 登录态改显「有效（自动续期）」 | 已执行 ✅ |

## §4 验收口径
见 `executables/CARD-01-minimax-login-display.md` §4。

## §5 红线
- ❌ 不改 WorkBuddy / Trae / Qoder 的登录天数显示与判定。
- ❌ 不重造登录 / 刷新逻辑。
- ❌ 不把 `tokenExpires` 明文渲染给用户（只作诊断字段）。
- ❌ 不伪造测试通过。

## §6 遗留
- `refreshExpiresAt` 全为 0（Magpie 未存 refresh 到期），暂不展示 refresh 到期；后续如需可再补。
