# CARD-01 · MiniMax 登录态改显「有效（自动续期）」

| 项 | 值 |
| --- | --- |
| 批次 | 12-04-minimax-login-display |
| 对应 SPEC | §1 / §2 |
| 对应 design | 无 |
| 优先级 | P0 |
| 执行方 | 当前 DSH 会话模型（据实记录，不作为分派或切换依据） |
| 前置闸门 | 无 |
| 状态 | 已执行 ✅ |

> ⚠️ 用户原话（m01063）：「不显示天数，改成『登录态：有效（自动续期）』 就这么改」。最容易踩的坑是只改卡片、忘了概览「最近到期」也把短令牌算进去。

---

## §0 白名单与红线
### 0.1 允许触碰的文件
| 序号 | 文件 | 允许的改动 |
| --- | --- | --- |
| 1 | `packages/allkit/lib/minimax.mjs` | 账号 `expires→0` 增 `autoRenew`/`tokenExpires`；`stats.usable`/`nearestExpiry` 调整 |
| 2 | `packages/allkit/page/providers.js` | `metricOverview` 最近到期、`detailBlock`、`compactRow` 对 autoRenew 显示自动续期 |
| 3 | `packages/allkit/page/index.html` | `providers.js` 版本号 v3→v4（防缓存） |
| 4 | `packages/allkit/README.md` | 补一句 MiniMax 登录按自动续期展示 |
| 5 | `Allkit/tasks/12-04-minimax-login-display/**` | 本卡与 SPEC |

### 0.2 红线
1. ❌ 不改 WorkBuddy / Trae / Qoder 的登录天数显示与判定。
2. ❌ 不重造登录 / 刷新逻辑。
3. ❌ 不把 `tokenExpires` 明文渲染到页面。
4. ❌ 不伪造测试通过；既有 5 个失败必须如实标注为「既有」。

---

## §1 前置实证（已完成，可直接采信）
### 1.1 线上真实数据
11 个 minimax 账号 `auth.expires` 落 2026-12-04 11:30~21:12 CST；`loginDays()` 取 ceil → 全「登录剩余 1 天」。
### 1.2 根因
`lib/minimax.mjs:110`（改前）`expires: num(auth?.expires)`；`expires` 实为 `mmoat_` 访问令牌到期。
### 1.3 结论
MiniMax 登录应按「自动续期」展示，访问令牌到期不报天数。

---

## §2 文件结构
```
packages/allkit/
├── lib/minimax.mjs        # buildMinimax 账号字段 + stats
└── page/
    ├── providers.js       # metricOverview / detailBlock / compactRow
    └── index.html         # providers.js?v=4
```
只改 `minimax.mjs` 账号字段与 stats，`providers.js` 三处渲染分支，均为落点前后对照的小改。

---

## §3 执行步骤
### 3.1 `lib/minimax.mjs` 账号字段
`expires: num(auth?.expires)` →
`expires: 0, autoRenew: Boolean(auth?.refresh), tokenExpires: num(auth?.expires)`（含中文注释说明为什么）。
### 3.2 `lib/minimax.mjs` stats
`stats.usable = accounts.filter(a => a.autoRenew || !a.tokenExpires || a.tokenExpires > now).length`；`nearestExpiry` 循环 `if (a.autoRenew) continue`。
### 3.3 `page/providers.js` 概览
`nearestExpiry` 为空且 `p.accounts.some(a=>a.autoRenew)` → 显示「自动续期」+ 副标「登录态有效，令牌到期由刷新令牌续期」。
### 3.4 `page/providers.js` 卡片 / 紧凑
`autoRenew` 为真：详情块 `leftText='登录态：有效（自动续期）'` 且不渲染「到期」；紧凑行 subtitle=`登录态 有效（自动续期）`、登录 dot=ok、secKV 登录态=`['有效（自动续期）']`。
### 3.5 `page/index.html` 版本号 v3→v4。
### 3.6 `README.md` 加一句说明。
### 3.7 落卡 + 提交 + 部署 + 复验。

---

## §4 验证口径
| # | 命令或操作 | 期望 |
| --- | --- | --- |
| 1 | `node --check lib/minimax.mjs` / `node --check page/providers.js` | 均无输出（语法 OK） |
| 2 | `node --test`（packages/allkit） | 96 tests / 91 pass / 5 fail，且 5 个失败与改前同名（adopt×2 / config-path / importer-rename / view） |
| 3 | 容器内 `buildMinimax()` 抽取账号 | 每账号 `autoRenew===true`、`expires===0`、`tokenExpires>0` |
| 4 | preview Playwright 帧内 MiniMax tab | 卡片文案「登录态：有效（自动续期）」，概览最近到期「自动续期」，无「登录剩余 N 天」 |
| 5 | 线上 Playwright（隧道 + plugin-allkit 帧） | 同上；截图留档 |
| 6 | `git` 三处一致 | 本地/gitee/origin 同一 hash |

---

## §5 执行记录
**执行时间**：2026-12-04
**执行方**：当前 DSH 会话模型
**结论**：✅ 已完成。MiniMax 卡片与概览均改为「登录态：有效（自动续期）／最近到期 自动续期」，其他 provider 不受影响；已部署 sunnytv-new 并线上复验。

### 5.1 实际改动
| 文件 | 动作 | 行数 |
| --- | --- | --- |
| packages/allkit/lib/minimax.mjs | 账号 `expires:0` + `autoRenew`/`tokenExpires`；stats 可用/最近到期调整 | +11 / -5 |
| packages/allkit/page/providers.js | 概览/详情/紧凑对 autoRenew 显示自动续期 | +19 / -8 |
| packages/allkit/page/index.html | `providers.js?v=3`→`v=4` | +1 / -1 |
| packages/allkit/README.md | 补登录态说明一句 | +1 |

### 5.2 实测值
- **git commit**：`9571b4b` feat(allkit): MiniMax 登录态改显「有效（自动续期）」（已推 gitee + origin，`a721d97..9571b4b master->master`）。
- `node --check lib/minimax.mjs` / `node --check page/providers.js`：均无输出，语法 OK。
- `node --test`（packages/allkit）：`tests 96 / pass 91 / fail 5`；5 个失败为既有（adopt×2、config-path、importer-rename、view），与改前同名，无新增。
- 后端 buildMinimax（容器内实跑）：`n=11 allAuto=true allExpiresZero=true allTokenPos=true usable=11 nearest=null`。
- 预览帧（8137，Playwright evaluate）：概览「账号 10 可用 10 最近到期 自动续期 登录态有效，令牌到期由刷新令牌续期」；10 张卡 `.mm-meta` 全「登录态：有效（自动续期）」；`hasRemainDays=false`。
- 线上帧（隧道 13430 → plugin iframe，Playwright evaluate）：概览「账号 11 可用 11 最近到期 自动续期…」；11 张卡 meta 全「登录态：有效（自动续期）」；`hasRemainDays=false`。
- 回归：Trae CN「登录剩余 8 天 / 4 天」、Qoder CN「登录剩余 24 天」照常显示，未受改动影响。
- 部署 sunnytv-new：备份 `/opt/backups/allkit/allkit-config-20261204-095953.tar.gz`(1.6M)；lib/minimax.mjs、page/providers.js、page/index.html、README.md 四个 sha256 本地=远端一致；`chown -R 65532:65532`；`magpie plugin add /config/allkit` ✓ added。
- 截图：`C:\Users\永佳\.dsh\profiles\desktop\minimax-preview-auto-renew.png`、`C:\Users\永佳\.dsh\profiles\desktop\minimax-live-auto-renew.png`。

### 5.3 与卡面的偏差
| # | 卡面原写 | 实际做法 | 原因 |
| --- | --- | --- | --- |
| 1 | 仅要求卡片改文案 | 概览「最近到期」也改成「自动续期」+副标 | 否则概览仍把短令牌算进去（如「今天到期」），与卡片口径不一致 |

### 5.4 遗留
见 SPEC §6（`refreshExpiresAt` 全为 0，不展示 refresh 到期）。

---

## §6 交接
- 改了 `lib/minimax.mjs`、`page/providers.js`、`page/index.html`、`README.md`。
- 线上产物：sunnyt-new `/opt/magpie/config/allkit`。
- 下一张卡：无。
