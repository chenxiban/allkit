# Allkit · MiniMax Code 账号与签到工具（minikit）· SPEC

> 状态：**待用户拍板**。拍板前不写任何实现代码，只在 `Allkit/tasks/` 下落方案与卡片。
> 开工日：2026-12-03 · 仓库根：`E:\VsCodeWorkspace\Allkit`（用户后续自行 `git init`）

## §0 一页纸结论

**做什么**：在 Allkit 下新增一个 Magpie 插件，提供两件事：
1. MiniMax Code 账号的**批量导入 / 导出**（把一份 JSON 一次写进 magpie 的登录态，或把现有账号导出来做备份/迁移）。
2. 一个**签到状态页**：列出所有 `minimax-code` 账号，显示今天的签到结果、连签天数、今日积分，以及登录态到期时间。

**不做什么**：不做成长任务、不做猫猫旅行、不重造登录流程、**不自己实现签到接口**——每日签到继续由 magpie 原生 `pluginCheckins` 负责（已开启、今天 10 个号全部签到成功）。也不接管模型/路由设置。

**线上产物**：一个可以 `magpie plugin add` 的插件目录；装上后 magpie「设置 → 插件」里多一行，带一个账号/签到状态页和一个 `minikit_pool` 工具。

## §1 现状实证（服务器 `38.76.197.138`，只读查得）

| 项 | 实证 |
|---|---|
| magpie | edge 版，commit `8ff20ada…`，跑在 docker 容器 `magpie`，web 监听 `0.0.0.0:3430` |
| 登录插件 | `@magpie-community/opencode-minimax-auth@latest` v0.2.11 已装，`minimax-code` 已登录，**没有 page** |
| 原生签到开关 | `settings.json` → `pluginCheckins.minimax-code = true` |
| 今日签到 | `plugin-checkin.json` 2026-12-03：10 个账号全部 `claimed`，6×400 + 4×1000 |
| 账号键 | `plugin-auth.json` store：`minimax-code`、`minimax-code#tmz6nt`、`#4b7m70`、`#hmc5e0`、`#zm9rkd`、`#qi05lm`、`#3qyxxh`、`#1aauui`、`#cm1iql`、`#osokn7`，共 10 个 |
| auth 字段 | `access` / `refresh` / `expires`(ms) / `uid` / `accountId` / `realUserID` / `type` |
| 参考实现 | `wbkit` 0.5.11：`index.mjs` 导出插件函数返回 `{ tool, 'chat.headers' }`；页面靠加载时写 `page/data.js` 快照，按钮用 `magpie.options.set({...})` 回写 |

**结论**：签到这半边 magpie 已经包了，插件真正要补的是账号导入/导出 + 一个能一眼看完的签到状态页。这两块在 wbkit 里都有现成做法可照抄结构，不用从零想。

## §2 目标与边界

### 2.1 目标
- G1 插件能被 magpie 正常加载，设置里出现页面入口与 `minikit_pool` 工具。
- G2 `minikit_pool` 支持 `list / import / export`：导入把 JSON 里账号写进 `plugin-auth.json`；导出把当前账号写成可再导入的 JSON。
- G3 页面展示 10 个账号及今日签到状态（读 `plugin-checkin.json`），数据来自快照，页面不联网、不碰令牌。
- G4 上述在服务器上真机验证通过，且写操作可回滚。

### 2.2 边界
- 不做签到接口调用；「立即签到」是否要，见 §5 决策点 D2。
- 不碰 magpie 全局设置、路由组、其他插件。
- 不读取、不展示 `access`/`refresh` 明文到页面；导出文件含令牌，只落盘、不进页面快照。

## §3 结构（Allkit 伞形仓库）

```
E:\VsCodeWorkspace\Allkit\
├── README.md                     # 伞形说明：这里放多个工具，各自一个 magpie 插件
├── tasks\
│   └── 12-03-minikit\
│       ├── SPEC.md               # 本文件
│       └── executables\
│           ├── CARD-01-plugin-skeleton.md
│           ├── CARD-02-account-transfer.md
│           └── CARD-03-checkin-page.md
└── packages\
    └── minimax-code\             # 一个子目录 = 一个可独立安装的 magpie 插件
        ├── package.json          # magpie 插件清单（name/version/magpie.page/options）
        ├── index.mjs             # 插件入口：返回 { tool, 'chat.headers' }
        ├── lib\
        │   ├── config.mjs        # 定位 MAGPIE_CONFIG_DIR（复用 wbkit 口径）
        │   ├── store.mjs         # 读 plugin-auth.json，原子写 + .bak 备份
        │   ├── accounts.mjs      # 识别/归一 minimax-code 账号
        │   ├── transfer.mjs      # 导入/导出（含 pending 消费与 reload）
        │   ├── checkin-read.mjs  # 读 plugin-checkin.json，归一今日状态
        │   └── view.mjs          # 写 page/data.js 快照
        ├── page\
        │   ├── index.html / app.js / style.css / icon.svg
        │   └── data.js           # 生成物（不入库）
        └── README.md
```

理由：每个工具是独立 magpie 插件包，放 `packages/<tool>/` 最省事，后续加别的工具只是多一个同级目录。若要更扁平也可用 `Allkit/<tool>/`，见决策点 D1。

## §4 数据契约

### 4.1 导入 JSON（我们自定义的可往返格式）
```json
{
  "version": 1,
  "accounts": [
    { "uid": "486261582108045317", "accountId": "486261582108045317",
      "access": "…", "refresh": "…", "expires": 1796312436055, "type": "oauth",
      "realUserID": "…" }
  ]
}
```
同时兼容：裸数组、`{data:[...]}`、单对象；字段别名 `access_token`/`refresh_token`/`expiresAt`/`expires_at`。

### 4.2 写入 `plugin-auth.json` 的映射
- 键：第一个账号 `minimax-code`，其余 `minimax-code#<sha256(uid)前7位>`（与 magpie 现有键规则一致，实测 `#tmz6nt` 等就是这个形状）。
- 值：`{ "auth": { access, refresh, expires, uid, accountId, realUserID?, type? } }`。
- 写前 `copyFile(plugin-auth.json → .pool.bak)`，写临时文件后原子 `rename`。
- 增量导入默认不删别的账号；`prune=true` 才整包替换。

### 4.3 签到状态读取
- 读 `<config>/plugin-checkin.json`，键为 `minimax-code|<账号键>`，取 `{ day, outcome, credit, streak }`。
- 只展示 `claimed / done / ineligible / inactive / failed` 五态与连签天数。

## §5 风险与红线

- **R1 生产网关**：这台 magpie 正在给 `new-api` 做网关，导入会改写 `plugin-auth.json`。→ 导入默认 `dry-run`（只报告将写入什么），真正写库必须单独批准，写前自动 `.pool.bak` 备份，出问题一条命令回滚。
- **R2 非公开接口**：MiniMax 登录态字段是社区插件写的，magpie 或插件升级可能改字段名。→ 读账号用「字段探测 + 缺字段降级」，不硬编码单一字段名。
- **R3 页面沙盒**：页面 iframe 无网络、读不到账号，只能读快照。→ 快照只放白名单字段，绝不含 `access`/`refresh`。
- **R4 令牌外泄**：导出文件含令牌。→ 只写盘、只在工具输出里给路径与条数，不在页面展示、不打日志。

### 决策点（需用户拍板）
- **D1 目录结构**：`packages/minimax-code/`（推荐）还是 `Allkit/minimax-code/` 平铺？
- **D2 是否要「立即签到」按钮**：magpie 原生每天自动签，已够用；自己实现签到要复刻 magpie 的签名密钥 `x-signature` 和设备遥测头，风险高、且和原生重复。**推荐 v1 不做**，只做状态展示。
- **D3 导入写库时机**：验收时是否允许我在这台生产 magpie 上做一次真实导入（用你提供的一个测试账号），还是先只用 `dry-run` + 本地副本验证？

## §6 验收口径

| # | 操作 | 期望 |
|---|---|---|
| V1 | `node packages/minimax-code/index.mjs`（smoke，`MAGPIE_CONFIG_DIR` 指向临时副本） | 插件函数可加载，工具表含 `pool`，不报错 |
| V2 | 指向一份临时 `plugin-auth.json` 副本执行 `import`（dry-run） | 输出「将写入 N 个账号」，原文件不变 |
| V3 | 对副本执行真实 `import` 后 `export` | 导出的账号数与导入一致，`.pool.bak` 存在 |
| V4 | 服务器 `magpie plugin add ./packages/minimax-code` 后 `magpie plugin list` | 出现本插件，页面与 `minikit_pool` 工具在线 |
| V5 | 打开 `http://<server>:3430` 插件页 | 列出 10 个账号，今日状态显示「已签到」、连签 4–5 天，与 `plugin-checkin.json` 一致 |
| V6 | 回归 | 其他插件（wbkit、minimax-auth 等）仍在、账号仍能出模型 |

## §7 卡片索引

| 卡 | 主题 | 状态 |
|---|---|---|
| CARD-01 | 插件骨架与清单（可被 magpie 加载） | 已执行 ✅ |
| CARD-02 | 账号批量导入 / 导出（`minikit_pool`） | 已执行 ✅ |
| CARD-03 | 签到状态快照与页面（Magpie 原生风格 + 真实用量） | 已执行 ✅ |

## §8 已决事项
- **D1 目录**：`packages/minimax-code/`。
- **D2 立即签到**：不做（用户「不做吧」）；每日签到依赖 Magpie 原生 pluginCheckins。
- **D3 写库**：先 dry-run + 本地副本验证；服务器真机写库待用户给测试号后单独批准。

## §9 结果摘要
- 插件：`packages/minimax-code/`，含 `minikit_pool` 工具与一个 Magpie 插件页。
- 页面：面包屑 + 筛选 + 快照横幅 + 汇总条（剩余/总/今日所得/今日消耗）+ 账号卡（剩余、已用进度、签到、plan、到期、今日明细），卡片/紧凑两态、紧凑可展开；颜色字体走 Magpie `--magpie-*` 变量，明暗一致。
- 真实数据（服务器只读 join）：10 账号、剩余 53,273.78 / 总 58,200、今日所得 6,400、今日消耗 1,032.45、签到 10/10。
- 验证：导入导出 smoke 通过；`sloplint --scope app` clean；Playwright 页面截图（卡片/紧凑）存 `codexdata`。
- 遗留：服务器 `magpie plugin add` 与真机写库待批准；git 仓库由用户后续自建。
- git 仓库由用户后续自建。
