# CARD-01 · 设置页开关刷新后不回显（改读实时 options）

| 项 | 值 |
| --- | --- |
| 批次 | 12-04-settings-toggle-refresh |
| 对应 SPEC | 无（单卡热修） |
| 优先级 | P0 |
| 执行方 | 当前 DSH 会话模型 |
| 前置闸门 | 无 |
| 状态 | 已执行 ✅ |

> 用户原话：「那我问你刷新后开关并没有开启啊.....」——开关值存进了 magpie.options，但页面刷新读的是旧 data.js 快照。

## §0 白名单与红线
### 0.1 允许触碰
| # | 文件 | 允许的改动 |
| --- | --- | --- |
| 1 | `page/app.js` | 新增 `LIVE` 全局，开关优先读实时 options |
| 2 | `page/index.html` | `app.js?v=` 升版，破缓存 |

### 0.2 红线
1. ❌ 不改 `lib/` 服务端逻辑与快照生成
2. ❌ 不改任何令牌/账号数据

## §1 前置实证
- `page/app.js:454 paintControl()` 用 `const ck = V?.checkin`（`V` = `globalThis.ALLKIT`，来自插件写下的 `page/data.js` 快照）。
- `page/app.js:506 paintTravel()` 同理用 `V?.travel`。
- `page/app.js:632 boot()` 已 `await magpie.options.get()`（拿到实时选项），但只用于 `tab`/`density`，未传给开关。
- `lib/view.mjs:421` `checkin.enabled = options.autoCheckin === true`、`:415` `travel.enabled = options.autoTravel === true`，快照只在插件重载时重写 → 浏览器刷新读旧值。
- 结论：开关必须读实时 options，快照只做沙盒外兜底。

## §2 文件结构（落点）
`page/app.js`
- 顶部加 `let LIVE = null`
- `paintControl()`：`enabled: LIVE ? LIVE.autoCheckin === true : V?.checkin?.enabled === true`，`at: LIVE?.checkinAt || V?.checkin?.at || '09:05'`
- `paintTravel()`：`enabled: LIVE ? LIVE.autoTravel === true : V?.travel?.enabled === true`，`everyMin: LIVE?.travelEveryMin || V?.travel?.everyMin || 30`
- `boot()`：`const opts = await magpie.options.get(); LIVE = opts`

`page/index.html`：`app.js?v=20261112-1` → `app.js?v=20261204-1`

## §3 执行步骤
1. 上述 4 处改动（已完成）。
2. `node --check page/app.js` → 通过。
3. scp `page/app.js page/index.html` 到 `sunnytv-new:/opt/magpie/config/allkit/page/`；`chown 65532:65532`；`docker exec magpie magpie plugin add /config/allkit`。
4. 线上 Playwright 帧内实测开关 `checked` 与 `options` 一致。

## §4 验证口径
| # | 操作 | 期望 |
| --- | --- | --- |
| 1 | `node --check page/app.js` | 无输出（exit 0） |
| 2 | 线上帧内 `magpie.options.get()` | `autoCheckin:true, autoTravel:true` |
| 3 | 线上帧内 `#ck-toggle.checked` / `#tv-toggle.checked` | 均为 `true`，副标「已开…」 |
| 4 | 本地 sha256 vs 远端 sha256 | 一致 |

## §5 执行记录
**执行时间**：2026-12-04 · **执行方**：当前 DSH 会话模型 · **结论**：✅ 已执行

### 5.1 实际改动
| 文件 | 动作 | 说明 |
| --- | --- | --- |
| `page/app.js` | 修改 | 加 `LIVE`，开关优先读实时 options（paintControl/paintTravel/boot） |
| `page/index.html` | 修改 | `app.js?v=20261204-1` |

### 5.2 实测值
- `node --check page/app.js` → `app.js check OK`
- 线上帧内：`opts.autoCheckin=true, opts.autoTravel=true`；`ckToggle.checked=true`，`tvToggle.checked=true`；`ckSub="已开，09:05（±3 分钟防风控）。今天已签 12/13"`；`tvSub="已开，每 30 分钟（±20%）"`；`accountCount=13`
- 本地 app.js sha256 `76acaab6…893b90` = 远端同值；index.html `30bee3ea…f6d6f3` = 远端同值

### 5.3 与卡面的偏差
无。

### 5.4 遗留
无。

## §6 交接
改了 `page/app.js`、`page/index.html`，已部署到 `sunnytv-new:/opt/magpie/config/allkit/page/` 并重载插件。
