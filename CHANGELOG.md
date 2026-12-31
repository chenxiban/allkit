# 更新记录

> 以下 v0.5.x 及更早为上游 wbkit 的历史记录；Allkit 自 0.1.1 起独立编号。

## v0.1.11

**上游 429（Too Many Requests）退避重试，国际版账号不再整排变「读不到积分」**

- 修：一次刷新时 14 个账号加旅行/其它 provider 一起打，`workbuddy.ai` 会回 429；一次就把 5 个国际版账号全刷成「读不到积分：Too Many Requests」，国际版 tab 空白。
- `lib/quota.mjs:quotaFor` 对 429（状态码或文案）退避重试两次（0.9s / 2.2s + 抖动）；其他错误行为不变。
- 测试 `test/quota.test.mjs` 加一条 429 重试用例。

## v0.1.10

**刷新等待改为比对「refreshAt 回显」，不再拿浏览器时钟和服务器时间比**

- 修：0.1.9 之后刷新依然卡——页面拿浏览器的 `Date.now()`（stamp）跟快照 `generatedAt`（服务器时钟）比大小，两边时钟差 1–2 秒就永远 `generatedAt < stamp`，等着等着超时。
- 现在快照里回显本轮处理的 `refreshAt` 原值（`ALLKIT.refreshAt`），页面用 `=== stamp` 判完成，不跨时钟；`writeView` 的闸门也改看旧快照的 `refreshAt` 回显是否等于这次的，处理过就走正常 60 秒闸门。
- `test/writeview-refresh.test.mjs` 改为回显口径的 4 条。

## v0.1.9

**刷新不再卡在「等新快照」，并把快照生成并发化**

- 修：点「刷新」撞上快照正写到一半时（refreshAt 落在 generatedAt 与文件 mtime 之间），60 秒闸门拿文件 mtime 比较，误判「已是最新」直接跳过——快照不重写，页面永远等 `generatedAt >= stamp`，卡在「刷新中…（等新快照）」。现在闸门拿旧快照的 `generatedAt` 比较（和页面同一个口径），比它新就必须重写
- 性能：`viewOf` 里三处串行 await 改成并发——旅行快照、各 provider 额度、WorkBuddy 账号额度一起开跑；4 个 provider 的实时额度从串行（~2.3s）改成 `Promise.all`（~0.95s）；`travelSnapshot` 内部 10 个账号从串行改成并发
- 测试：新增 `test/writeview-refresh.test.mjs`（3 条）锁住刷新闸门口径

## v0.1.8

**接入 WPS 灵犀（`wps-lingxi`）：额度、签到、保活**

- 新增 provider tab「WPS 灵犀」：智点余额 / 已用百分比 / 最早到期那批（临时积分），来源 `quotas.json`，刷新时直连 `lingxi.wps.cn` 实时取一次（带 KSO Cookie 头）
- 额度主窗口取带 `limit` 的「智点」（`windows[0]` 是 aside 的「临时积分」，没 limit）；余额是千分位字符串 `2,346 智点`，解析前先去逗号
- 签到状态读 magpie 原生账本 `plugin-checkin.json`（`wps-lingxi|账号键`），不提供手动签到按钮（由 magpie 的 `auth.checkin` 负责）
- 保活：加进 `KEEPALIVE_PROVIDERS`，模型 `wps-lingxi/deepseek-v4.1-flash-1214`，UA 用 WPS 客户端那一串，提前量 5 分钟
- `lib/insights.mjs` 的 `USAGE_PREFIXES`、`lib/tools.mjs` 的 provider 枚举同步加 `wps-lingxi`

## v0.1.7

**掉线时间给真实的那个，摘要带时间列，切区域页签不再串到 WorkBuddy**

- 修：掉线时间显示的是「Allkit 第一次看见它掉线」的时刻，不是厂商拒绝的那一刻。WorkBuddy 社区插件把被拒的登录记在自己的状态文件里（`sites.workbuddy.invalid`，键是 sha256("sign-in\n"+uid+"\n"+enterpriseId)，值里带 `at`），现在按同一口径对号，优先用厂商拒绝的时刻；拿不到才退回「第一次看见」
- 修：WorkBuddy / WorkBuddy AI 的掉线账号没接 `logins.json` 的 lapsed，只有保活探针那条路径知道它坏了。现在三家（workbuddy / workbuddy-ai / minimax-code / trae-cn / qoder-cn）统一读同一份标记，掉线时间一致
- 修：切「全部 / 国内版 / 国际版」时，页面无条件重画 WorkBuddy 的账号列表，把当前 provider 的列表覆盖掉了，切到别的 provider 再切区域页签就串台。现在只有正在看 WorkBuddy 时才重画它的三块
- 修：摘要里的异常条目不显示时间，且原因文字被截断到 80 字（时间放不进 reason）。现在时间单独一列，`YYYY-MM-DD HH:MM:SS`
- 修：供应商里没启用的账号（`logins.json` 的 `on` 键缺失 = on=false）也列在页面里、还算进「可用」和异常数。现在这类账号不列、不算异常
- 改：掉线账号不再显示掉线前的旧余额（显示 `—`），卡片标「需重新登录」、紧凑行的登录态点提示写明掉线时刻

## v0.1.6

**掉线账号显示「需重新登录」，不再算可用**

- 修：MiniMax Code 掉了一个号（厂商拒绝登录、magpie 已在 `logins.json` 标 `lapsed`），页面仍显示 11 可用 11。原因是账号列表只读 `plugin-auth.json`（掉线条目还在），`autoRenew` 又让有 refresh token 的账号一律算可用，`quotaError` 401 页面也不渲染。现在读 `logins.json` 的 lapsed（minimax-code / trae-cn / qoder-cn），掉线账号 `autoRenew=false`、不计入「可用」，体检出「需重新登录」红点
- 新增：掉线账号的卡片/紧凑行显示「需重新登录 · YYYY-MM-DD HH:MM:SS」（第一次看到它掉线的时间，记在 `allkit-lapsed.json`；`logins.json` 的 lapsed 本身没有时间）

## v0.1.5

**保活不再 28 天不动一次，服务器空转也会自己跑**

- 修：WorkBuddy 的登录态会在闲置一段时间后被上游吊销（`12153 invalid_grant: refresh token revoked`）。原因有两个：① 保活只按「到期前 5 分钟」排期，而 WorkBuddy 的 access 有 28 天，于是下一次保活被排到近一个月后，refresh token 静止不动；② 插件只在「宿主加载」和「每次 chat 请求」时跑保活，没人在用网关时完全停摆。现在 WorkBuddy 类 provider 的保活间隔硬封顶 25 小时（须越过插件 AGED_MS=24h 的线，否则请求白发），且历史排期（已经写进状态文件的那种）按「上次尝试 + 上限」自动收紧，不用手工改文件
- 修：`maxPerCycle` 旧默认 3 让 12 个账号要 4 轮才轮完，配 30 分钟巡检等于两小时才碰一遍所有号。默认提到 20，一轮走完；用户自己调过的值不动（状态文件加了 `schema` 字段做迁移判定）
- 新增：插件加载后起一个 30 分钟的常驻巡检，到点自己跑签到 / 旅行 / 保活，不依赖有人发请求。`unref` 过，不影响宿主正常退出
- 文档：README 补「服务器夜里没人用网关，保活还会跑吗」与「为什么 WorkBuddy 号突然要重新登录」两条问答

## v0.1.4

**保活显示按账号计数、失败原因带出、未执行也有下次时间**

- 修：某一家 provider 只要有一个账号保活失败，整条保活条就标红、只显示那一个失败账号的 401 文案，看起来像整家都挂了。现在按账号计数显示「X 成功 / Y 失败（/ Z 休息中）」，失败账号单独标注并带脱敏后的真实原因，成功账号数照常体现
- 修：失败账号只有一句「下次 12-30」，中间的重试与退避没有显示。现在非鉴权失败走 6 次有限重试 + 退避排期；鉴权失败（401/403、refresh token 被吊销）直接标「需重登」，不再无意义地反复重试
- 修：从没执行过保活的 provider（如 MiniMax Code）保活条显示「下次待排期」，看不出什么时候做。现在未执行也按账号到期预算出下次时间，不再显示「待排期」

## v0.1.3

**把已经写好却没接上线的东西接上，并把四家 provider 的口径写进文档**

- 修：点 MiniMax Code 的「全部签到」什么都不发生 —— 消费手动签到请求的函数写好了却没被插件入口引用，按钮点下去只是往 options 里写了个没人读的键
- 修：签到状态读不到 magpie 原生账本 —— 路径拼的是 `~/.config/magpie/`，而 magpie 实际写在配置目录下；同时原生账本的键只认 `workbuddy|` 前缀，Trae CN / Qoder CN / MiniMax Code 的签到记录认不出来。现在路径按 magpie 的解析规则取，前缀按 provider 匹配
- 修：到期预警天数在页面上改了，摘要里的「快到期」条目不变 —— 两处各写死了一个 7 天，现在统一读同一个阈值
- 修：保活失败只有一句「登录态可能已失效」，看不出真实原因（常见的是 refresh token 被吊销）。现在把上游返回的真实原因脱敏后带出来，并写进 provider 级汇总
- 文档：页面标题、README 版本号、`PRODUCT.md` 与插件简介里的 provider 范围，全部对齐到 WorkBuddy / MiniMax Code / Trae CN / Qoder CN 四家；`PRODUCT.md` 里过时的仓库名与测试数一并更正
- 新增：账号页与顶部摘要加「全部 / 国内版 / 国际版」区域切分，按当前 provider 页签过滤；`lib/engine/` 依赖收敛瘦身
- 新增：MCP 工具扩到跨 provider —— `allkit_accounts`（按 provider 列账号，只读、不含令牌）、`allkit_quota`（按 provider 查额度明细，读不到给原因）；原 `pool` / `growth` / `usage` / `models` 行为不变
- 改：今日体检摘要与红点按 provider 页签 + 区域分家，切到哪个 tab 就只看那个 provider 的签到 / 消耗 / 异常 / 到期，不再全 tab 共用一条 WorkBuddy 全局摘要（空区域不再冒用全局消耗）

## v0.1.2

**体检摘要、用量趋势、批量操作、排序预警，以及刷新/续期两个真 bug 的修复**

- 今日体检：页面顶部一行汇总（今天签到 N/M、消耗、签到所得、几个账号要处理、几项快到期），标题旁红点数 = 真实异常账号数（登录被拒 / 签到失败 / 保活失败）
- 用量趋势：内联 SVG 折线，7/30 天可切，按 provider 分开画 —— 每家配自己的余额算「还能用几天」，不再用合并曲线配单家余额把账算串
- 批量操作：全部签到 / 全部旅行 / 全部保活，按当前 provider 页签给对应动作，两步确认（第一次点变「确认执行」，3 秒内再点才发）
- 账号视图：排序（默认/余额/到期/名称）、置顶、隐藏零余额，到期预警天数可配（1–30 天），偏好写 options，刷新后仍在
- 修：点「刷新」后只有 WorkBuddy 的数据更新，其它 provider 的额度不动 —— 刷新会重建插件页 iframe，原来的等待轮询跟着被杀掉，页面又读回旧快照。改成页面启动时接管等待，探到新快照再重载
- 修：真实续期被记成「未续期」 —— `X-Magpie-Sign-In` 响应头只在请求路径里顺手续期时才发，magpie 走 `auth.refresh` 提前续期时该头是空的。改为主动比对 auth store 里 access/refresh/expires 的变化，并按续期后的新到期重排下一轮，避免 5 分钟重复续一次
- 修：点 Trae/Qoder 的签到会顺带触发 WorkBuddy 全量签到 —— 两者原先共用 `pendingCheckin` 键，现已分开
- 修：Trae CN / Qoder CN 的批量签到会误触发 WorkBuddy 全量签到（同上）
- 修：WorkBuddy 与其它 provider 的批量按钮混在一栏，改成按当前页签收敛
- 修：密度（卡片/紧凑）有两套控件，共用一套

## v0.1.1

**Allkit 首个公开版：WorkBuddy / MiniMax Code / Trae CN / Qoder CN 聚合看板**

- 一个页面按 provider 切 tab，看各账号余额、积分包明细、今日所得/消耗、登录态与到期
- 每日签到补位：MiniMax Code / Trae CN / Qoder CN 支持「立即签到」，Trae 走官方 `checkin_credits` status/claim，Qoder 走每日 `campaigns` 领取
- 账号导入/导出：MiniMax / Trae / Qoder 各用本 provider 的 JSON（含令牌，可恢复登录），导入先 dry-run 预览，确认写入前 `plugin-auth.json` 自动备份
- 自动保活/预警：按账号到期时间排期、带 ±抖动错峰，进入续期窗口前用该账号经网关发一个 1-token 请求触发上游刷新；每个 provider 有保活条（开关 / 上次结果 / 下次计划 / 到期预警 / 立即保活）
- 登录态：MiniMax 访问令牌短命、由刷新令牌自动续期，显示「有效（自动续期）」不报剩余天数
- 页面只读快照、不含令牌；零 npm 依赖，MIT

## v0.5.11

**修：国际版账号积分余额恒显示 100 / 100**

- 修：`lib/quota.mjs` 的 `summarise()` 与逐包 `detail` 取的是资源包**总量**字段 `CapacityRemain` / `CapacitySize` / `CapacityUsed`，而国际版（`www.workbuddy.ai`）的消耗只记在**本期周期**字段 `CycleCapacity*` 上、`CapacityRemain` 恒等于总量。结果账号页永远显示 `100 / 100`、used 0。现在改走 `CycleCapacity*Precise → CycleCapacity* → Capacity*Precise → Capacity*` 优先取值，与 `lib/engine/credits.mjs` 的 `parsePackageAccount` 同口径（含三量互补、0 视为有效读数），派生的合计与 `asUsage` 窗口显示同步修正
- 国内版两类字段同步扣减，结果保持不变
- 测试 77 条（`test/quota.test.mjs` 新增 4 条：国际版周期读数、取值优先级、三量互补、国内版不变）

## v0.5.10

**修：签到状态读不到、成长「已完成」与状态点打架**

- 修：magpie auth 插件（或 magpie 原生签到）已经签过，wbkit 页面却看不到。原因是快照顶层的 `checkin.accounts` 只读 wbkit 自己的 state 文件，那份可能停在几天前；行级记录其实已经识别到今天。现在顶层会把行级记录合并进来（同一账号以行级为准），并丢掉非今天的旧账
- 每日签到卡片现在列出每个账号的签到状态（已签到 / 未签到 + 时间），副标题显示「今天已签 N/M」，不用再点开账号详情才能确认
- 修：成长任务跑过一次后按钮变「已完成」，但紧凑行状态点还是橙色。两处用了不同判定（按钮看 `lastAction.ok`，状态点看 `done === total`）。现在统一走一个 `growthState()`，按钮和状态点同源
- 修：`需本人完成`（manual / unforgeable）的任务永远做不完，却被算进完成度，导致「已完成」永远到不了。现在完成度只按插件能自动做的任务算（`autoDone / autoTotal`），manual 单独计数
- 任务进度表同步改成 `autoDone/autoTotal`，「未完成」列会标出哪些需本人去做，表下加一行说明
- 测试 73 条

## v0.5.9

- 修：刷新按钮的转圈一直转，用户没点也在转。`.spin` 的 `display: inline-block` 盖掉了 `hidden` 自带的 `display: none`，补一条 `.spin[hidden] { display: none }`
- 账号池可以超过 5 个了（@domain1354 贡献，#10）：之前「只支持 5 个」不是宿主限制，是 wbkit 自己的 drop 逻辑——`importRecords` 把「这次清单里没有的、之前 wbkit 导入的账号」一律当已消失清掉，分次加账号时每加一批就顶掉上一批，总数被锁在最后一批。现在增量导入只加/更新不删；整包替换时显式传 `prune=true` 才清理清单外的旧账号（`wbkit_pool --prune`）
- 探活改成并发（上限 5 并行）：20 个账号导入不再顶到插件 20 秒加载上限
- 导入成功且有新增账号时，插件自动重启一次，magpie 立刻认到新账号、进路由
- 测试 73 条（新增 `test/importer-prune.test.mjs` 2 条：增量不删 / 整包才清）

## v0.5.8

- 刷新按钮加了加载态：细环 spinner + 文案变「刷新中…」，点击期间按钮置灰不可重复点。环的颜色跟着按钮文字走（`currentColor`），深浅主题都不用单独调
- 折叠行的 4 个状态点（健康 / 签到 / 成长 / 旅行）悬停出提示，替代原来要等一秒的原生 `title`。纯 CSS 实现，无 JS、无依赖
- `.rows` 去掉 `overflow: hidden`（否则提示浮层会被裁掉），首尾行自己带圆角，视觉不变

## v0.5.7

**修：宿主新建的账号（只有令牌、没有 `uid`）签到与旅行状态互相覆盖**

- 状态键改成「有 `uid` 用 `uid`，没有就用账号键」：签到（`lib/schedule.mjs`）、猫猫旅行（`lib/pet.mjs`）、单账号动作与自动成长任务（`lib/actions.mjs`）三处一致。之前这些账号全挤在同一个空键上，一条记录盖掉另一条，页面上只显示得出来一个
- 状态记录补 `key` 字段，快照与页面按 `key` 对齐账号列表：账号本身的 `uid` 也是空的，只按 `uid` / 昵称对不上（或串到别的账号），现在按 `key` 对，昵称照旧映射
- 老记录不用迁移：键仍是 `uid`、记录里没有 `key` 时照旧按 `uid` 对齐
- 测试 71 条（新增 `test/state-key.test.mjs` 6 条：状态键回退、两条记录不再互相覆盖、快照按 `key` 对齐）

## v0.5.6

- 修：签到加了积分、刷新快照后余额还是旧的。页面原来优先用引擎缓存 `credits.json` 覆盖实时结果，而这份缓存在 0.5.0 去掉守护进程后就不再更新。现在**实时接口优先**，缓存只在实时读不到时兜底
- 积分包明细不再只取前 4 个：余额、明细合计、到期时间三者一致（实测三个账号 `余额 == 明细合计`）

## v0.5.5

- 修：原生插件/插件钩子已经签到成功，wbkit 页面却显示未签到——原因是内置记录里有一条旧日期，优先命中后把「今天」的记录挡住了。现在按日期取今天的一条，旧记录直接跳过

## v0.5.4

- 折叠行旅行状态点：`已达上限` 与 `旅行中` 一样显示绿色，和按钮的完成态一致；只有还能旅行时才显示灰色

## v0.5.3

**修：顶部「最近作废」信息不全**

- 顶部第三格原来只显示到期时间，现在补上「N 天后 · 账号 · X 积分」，能直接看出是哪个账号、多少积分要到期
- 积分包截断的修复（v0.5.2）保留
- 测试 65 条

## v0.5.2

**修：账号积分包信息不全**

- 快照不再只截前 20 个积分包，改成全部带上：之前超过 20 个包的账号会少包，余额与明细对不上（例如 21 个包的账号只显示 20 个、少 100 积分）
- 卡片与展开区仍只展示前几个，但底层数据完整，余额、积分包明细、快到期时间三者一致
- 测试 65 条

## v0.5.1

**页面细节打磨 + 两处部署问题修复**

- 紧凑视图：一行一账号，四个状态点（健康 / 签到 / 成长 / 旅行，按状态变色）；余额下方是「剩余/总量」进度条，末段按积分包到期时间上色（≤2 天橙、≤10 天绿橙）；点击整行展开详情
- 展开详情：左栏登录态 + 积分包明细，右栏签到 / 成长 / 猫猫旅行三块标题右侧直接给状态或动作（已签到 / 旅行中 / 已达上限 / 成长），签到不再单列时间
- 导入 / 导出：三个按钮一行（导入到 magpie、导出到 wb-switch、展开），导入导出信息一行；「清理」改为「已删除 N 个旧账号（本次导入里没有的）」，导出显示完整路径
- 页面最大宽度 1200px，卡片一行三张；卡片区块标题「近期作废」纠正为「积分包 · 前 5」
- 成长任务自动跑加防风控：到点随机推迟 0–5 分钟，账号之间随机间隔 4–10 秒；面板时间控件与签到 / 旅行对齐
- 修复签到 ±3 分钟抖动的状态引用错误（会抛 ReferenceError，且抖动不落盘）
- 修复 Docker 下配置目录找错：HOME 为 `/config/home` 时找不到真实的 `/config/magpie`（issue #4）
- 并入 Windows 上 `page/data.js` 写不出的修复（`URL.pathname` → `fileURLToPath`，issue #1 / #2 / PR #3）
- README 重写并补充截图（`docs/`，账号名已脱敏）
- 测试 65 条全绿

## v0.5.0

**去掉常驻本地服务/任务看板，全部进程内 + 面板快照**

- 删除 `service/`（daemon+看板）与 `magpie.page.service`、`wbkit_tasks` 工具、`service`/`servicePort` 选项；不再占端口、不起后台进程
- `wbkit_models` 改为**直连**（进程内读登录态、打 `/v3/config`），不依赖服务
- 面板新增只读区块：后台排程、今日统计、提醒（积分/登录快到期、需本人完成的任务）、**任务进度**（刷新时拉任务树算完成/进行中/待接）、最近执行历史；积分包显示前 5、总数另记
- 顶部「刷新」按钮：改 options → 重载插件重生成快照 → 整页重载（含余额与任务进度）
- 旅行仍在面板定时：开关 + 间隔（默认 30 分钟），插件加载/请求时推进
- `wbkit_growth action=task` 仍是进程内引擎流水线，并把结果追加到历史（面板读）
- 测试 60 条全绿

## v0.3.1

- 账号页认识社区插件的三种登录（`lib/view.mjs`）：浏览器登录照常显示余额与积分包；桌面登录态与 API Key 也会列出来（分别显示账号名 / `API key ·尾四位`），但不再去打余额接口、不再显示成「读取失败」，而是写清为什么读不到
- 快照新增 `kind` 字段（`oauth` / `desktop` / `api` / `none`）；API Key 除尾四位外一个字节都不进页面
- 测试 50 条

## v0.3.0

**修：wbkit 导入的账号现在能被 `opencode-workbuddy-auth` 认到**
- 账号键按 magpie 的实际规则落：第一个账号用裸键 `workbuddy`（默认账号），其余 `workbuddy#<后缀>`；前缀一律用已装社区插件声明的 id（`lib/keys.mjs`）
- 新增 `lib/adopt.mjs`：插件加载时自动把孤儿键（`codebuddy#…`）搬到 `workbuddy` / `workbuddy-ai`，只改键名、token 一字不动、幂等；有宿主 `client` 时走 `auth.set`/`auth.remove`，magpie 不重启也能看到账号
- 搬家时顺带把 `workbuddy-pool/state.json`、`wbkit-checkin.json`、`wbkit-transfer.json` 里的账号键一起改，余额/签到记录不会变孤儿
- 导出改为按「域或 id」认账号，不再只认 `workbuddy*` 前缀；同一份导出里的重复 uid 只导一次
- `wbkit_pool --action adopt` 保留，输出会说明是经宿主即时生效还是需要重启
- 修：状态文件目录不存在时导入报 ENOENT（新机器上第一次导入），现在自己建目录
- 测试 49 条（新增账号键规则、孤儿键搬家、导入后能被 `workBuddyAccounts` 认到）

## v0.2.4

- 新增 `wbkit_pool --action adopt`：magpie 改名后账号可能挂在一个没有插件声明的 id 上（`codebuddy#…`），供应商因此显示未登录；这条命令把账号键改回**已装插件真正声明的 id**（`workbuddy` / `workbuddy-ai`），摘要不变
- `servedIds()`：检测本机装的是哪个社区插件，导入/改名都以它声明的 id 为准，不再跟着 store 里可能已经没人认的前缀跑
- 测试 36 条

## v0.2.3

- 导入不再「看起来没反应」：同一 uid 已在 store 里就沿用它的摘要、只换 provider 前缀，页面显示「新增 X · 改名 Y · 清理 Z」；全是老账号时直接说「已是最新（N 个账号都在）」
- `added` 只统计真正新增的账号；导出到不可写路径时返回错误而不是抛异常
- 导出的关键修复：magpie 改名后重复导入不会再把旧键删掉重建，账号键从此稳定

## v0.2.2

- 推 `v*` 标签由 GitHub Actions 自动建 Release，正文取本文件里同名那一段（`.github/workflows/release.yml`）
- 版本号只做一次发版演练，功能与 v0.2.1 相同

## v0.2.1

**修：magpie 0.1.1993 改名后页面 0 账号**
- 账号识别改为「provider id 或域命中」：`workbuddy` / `workbuddy-ai` / `codebuddy` / `codebuddy-ai` 都认，国际版按 `-ai` 或 `.ai` 域判断
- 页面 0 账号时隐藏签到/旅行卡片，签到行只保留还存在的账号
- 导入时探测 store 里实际在用的那套 id 再落库，magpie 再改名也不会导进没人认的键
- `region` / `health` 兜底：状态文件缺新键时按 provider 判国内、能读出余额即 `ok`

**新：导入 / 导出账号**
- 页面上粘贴 wb-switch 导出的整份 JSON 即可导入（数组 / `{accounts:[…]}` / 单对象都认，同 uid 只留活得最久的一份，账号名用昵称）
- 「导出 wb-switch 格式」写成 `~/.config/magpie/wbkit-export-<时间>.json`，与 wb-switch 导出同构，换机器与备份可用；页面只显示文件名与条数
- 命令行：`wbkit_pool --action export|import|list|check`

## v0.2.0

- 去掉对 `opencode-workbuddy-auth` 的 vendor：供应商、登录、余额交回社区插件，本插件只做补位
- 入口只导出一个插件函数（`tool` + `chat.headers`），不再注册 `provider` / `auth`
- 签到自己调 `daily-checkin`，并先看 magpie 原生签到记录，签过不发请求

## v0.1.0

首个版本：账号池导入、余额与积分包、签到、猫猫旅行、成长计划、官方用量、账号页。
