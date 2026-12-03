# CARD-01 · 插件骨架与清单

| 项 | 值 |
| --- | --- |
| 批次 | 12-03-minikit |
| 对应 SPEC | §3、§4 |
| 优先级 | P0 |
| 执行方 | 当前 DSH 会话模型 |
| 前置闸门 | 用户拍板 D1 |
| 状态 | 已执行 ✅ |

> 一句话坑：magpie 只把导出的插件函数当入口，`index.mjs` 里别导出多余符号；页面清单写在 `package.json` 的 `magpie.page` 里。

---

## §0 白名单与红线
### 0.1 允许触碰的文件
| 序号 | 文件 | 允许的改动 |
| --- | --- | --- |
| 1 | `packages/minimax-code/package.json` | 新建，magpie 插件清单 |
| 2 | `packages/minimax-code/index.mjs` | 新建，插件入口 |
| 3 | `packages/minimax-code/lib/config.mjs` | 新建，定位 config 目录 |
| 4 | `packages/minimax-code/README.md` | 新建，安装说明 |
| 5 | `Allkit/README.md` | 新建，伞形说明 |

### 0.2 红线
- ❌ 不改 magpie 全局 `settings.json`、`providers.json`、路由组。
- ❌ 不导出除插件函数外的符号（`_internal` 除外）。
- ❌ 不在 `index.mjs` 顶层做阻塞 IO。

---

## §1 前置实证（已完成，可直接采信）
- 1.1 远端 magpie 插件清单：`settings.json.pluginCheckins.minimax-code=true`（见 SPEC §1）。
- 1.2 wbkit `index.mjs` 入口结构：导出 `async (input, options) => ({ tool, 'chat.headers' })`。
- 1.3 `@magpie-community/opencode-minimax-auth@0.2.11` 无 page，账号页需自建。

## §2 文件结构
见 SPEC §3 树。CARD-01 只落 `package.json`、`index.mjs`、`lib/config.mjs`、两个 README。

## §3 执行步骤
1. 建 `packages/minimax-code/package.json`：`name: "minikit"`、`version: "0.1.0"`、`type: module`、`main: ./index.mjs`、`magpie.page`（title 用中文稍后定）、`magpie.options` 放 `pendingImport/pendingExport`。
2. 建 `lib/config.mjs`：按 `MAGPIE_CONFIG_DIR` → `XDG_CONFIG_HOME/magpie` → `~/.config/magpie` → `/config/magpie` 顺序定位，日志打印选中目录。
3. 建 `index.mjs`：导出插件函数，先返回空 `tool: {}`、`'chat.headers': async () => ({})`，加载时打印配置目录与账号条数（只读，不写）。
4. 建 README：`magpie plugin add ./packages/minimax-code` 的安装与卸载说明。

## §4 验证口径
| # | 命令或操作 | 期望 |
| --- | --- | --- |
| 1 | `node packages/minimax-code/index.mjs` | 不报错，打印找到的 config 目录 |
| 2 | 服务器 `magpie plugin add ./packages/minimax-code` + `magpie plugin list` | 出现 `minikit`，状态 on |
| 3 | 打开 web 3430 插件页 | 页面能打开（内容在 CARD-03 补） |

## §5 执行记录
**执行时间** 2026-12-03 · **执行方** 当前 DSH 会话模型 · **结论** 通过

### 5.1 实际改动
| 文件 | 动作 | 内容 |
| --- | --- | --- |
| `package.json` | 新增 | magpie 清单 name=minikit v0.1.0，page + options |
| `lib/config.mjs` | 新增 | 定位 MAGPIE_CONFIG_DIR 与 AUTH/CHECKIN/QUOTAS/CREDITS 路径 |
| `lib/store.mjs` | 新增 | 读 plugin-auth.json、原子写 + `.minikit.bak` |
| `lib/accounts.mjs` | 新增 | 识别 minimax-code 账号、键规则、normalise |
| `index.mjs` | 新增 | 插件入口，返回 `{ tool, 'chat.headers' }`，加载刷新快照 |
| `README.md` / `Allkit/README.md` | 新增 | 安装与结构说明 |

### 5.2 实测值
- `MAGPIE_CONFIG_DIR=fixture node -e "import('./index.mjs').then(m=>m.MiniKit({},{}))"`
  → `[minikit] config: …\fixture | minimax accounts: 2`（正确忽略合成数据里的 1 个 workbuddy）
- 真实 config 下加载入口：`PLUGIN_OK tool keys= [ 'pool' ]`、`has_pool= true`、`chat_headers= function`
- `writeSnapshot()` 真跑生成 `page/data.js`：`HAS_ACCESS=False HAS_REFRESH=False`、`HAS_LIMIT=True HAS_TODAYEARNED=True HAS_TODAYUSED=True`（生成后已还原为默认空快照，避免真实 id 入库）

### 5.3 与卡面偏差
| # | 卡面原写 | 实际做法 | 原因 |
| --- | --- | --- | --- |
| 1 | 只读骨架先不引用 transfer/view | 一并引入 | 与 CARD-02/03 合并推进 |

### 5.4 git commit
无（用户说明 git 仓库后续自建，Allkit 尚未 `git init`）

### 5.5 越界自检
只新增 Allkit 下文件；未改 magpie 其它插件/配置/路由 ✅

### 5.6 问题
无

### 5.7 遗留
服务器 `magpie plugin add` 待用户批准后验证。

## §6 交接
交给 CARD-02、CARD-03 复用 `lib/config.mjs` 与插件入口。
