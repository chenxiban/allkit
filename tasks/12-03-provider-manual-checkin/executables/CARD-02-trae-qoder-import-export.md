# CARD-02 · Trae CN / Qoder CN 账号导入导出 + 标题副标更新

| 项 | 值 |
| --- | --- |
| 批次 | 12-03-provider-manual-checkin |
| 对应 SPEC | §3 / §5 |
| 对应 design | 无 |
| 优先级 | P0 |
| 执行方 | 当前 DSH 会话模型（据实记录，不作为分派依据） |
| 前置闸门 | CARD-01（手动签到已上线） |
| 状态 | 已执行 ✅ |

> ⚠️ 用户原话：「trae cn和qoder cn是不是也要有导入导出???为啥不做」+「我这里我不是已经改了么 你怎么还是只写了workbuddy和minimax」。核心红线：Trae/Qoder 导入只动本 provider 账号，绝不碰 WorkBuddy/MiniMax 的库。

---

## §0 白名单与红线

### 0.1 允许触碰的文件

| 序号 | 文件 | 允许的改动 |
| --- | --- | --- |
| 1 | `packages/allkit/lib/provider-transfer.mjs` | 新建：Trae/Qoder 导入导出模块 |
| 2 | `packages/allkit/lib/extra-providers.mjs` | 加 `transfer: providerTransferSummary(id)` |
| 3 | `packages/allkit/index.mjs` | 后台消费 `pendingProviderImport/Export` |
| 4 | `packages/allkit/page/providers.js` | `buildTransferBlock` 改 provider 驱动 |
| 5 | `packages/allkit/page/index.html` | 副标加 Trae/Qoder；`providers.js?v=2` |
| 6 | `packages/allkit/README.md` / `package.json` | 描述补 Trae/Qoder 导入导出 |
| 7 | `packages/allkit/test/provider-transfer.test.mjs` | 新建：8 项单测 |

### 0.2 红线

1. ❌ 导入只允许写 `providerOfKey(key)===目标 provider` 的账号，不动 WorkBuddy / MiniMax 账号。
2. ❌ 导入默认 dry-run；写库必须走 `writeAuth`（自带 `plugin-auth.json.pool.bak` 备份）。
3. ❌ 日志不得打印任何令牌字段（access/refresh/deviceToken）。
4. ❌ 不改 `minimax-transfer.mjs` 既有 MiniMax 导入导出行为。
5. ❌ 不伪造 Qoder 成功。

---

## §1 前置实证（已完成）

### 1.1 用户诉求
- m00574：「trae cn和qoder cn是不是也要有导入导出???为啥不做 还有我本地运行的中文怎么都是乱码 线上是对的」
- m00665：「并且这里我不是已经改了么 你怎么还是只写了workbuddy和minimax啊」（指页头副标）

### 1.2 实测
- `page/index.html:23` 原副标 `WorkBuddy 与 MiniMax Code 的账号、积分与签到状态。`——确实漏了 Trae/Qoder；第 8 行 `mm.css?v=2`、第 14 行 `providers.js?v=1`。
- 本地乱码根因：预览服务 `127.0.0.1:8137` 用 python `http.server`，响应头 `Content-Type: text/html` 不带 charset；文件本身是无 BOM 合法 UTF-8。
- 结论：文件没坏，乱码是预览服务缺 charset；副标确实漏改。

---

## §2 文件结构

```
packages/allkit/
├── lib/provider-transfer.mjs        # 新建：Trae/Qoder JSON 导入导出
├── lib/extra-providers.mjs          # +transfer: providerTransferSummary(id)
├── index.mjs                        # +consumePendingProviderImport/Export
├── page/providers.js                # buildTransferBlock 改 provider 驱动
├── page/index.html                  # 副标 + providers.js?v=2
├── README.md / package.json         # 描述
└── test/provider-transfer.test.mjs  # 新建：8 单测
```

---

## §3 执行步骤

### 3.1 新建 `lib/provider-transfer.mjs`
`PROVIDERS=['trae-cn','qoder-cn']`；状态文件 `allkit-provider-transfer.json`；导出 `parseExportText`、`recordsFromFile`、`planImport`、`importAccounts(provider,records,{dryRun=true,prune=false})`、`exportAccounts(provider,{outFile})`、`consumePendingProviderImport/Export(options)`、`providerTransferSummary(provider)`。导入保留原 store 键（`trae-cn#suffix`），旧 auth 与新值合并。

### 3.2 `extra-providers.mjs`
`buildExtra` 返回值加 `transfer: providerTransferSummary(id)`。

### 3.3 `index.mjs`
`backgroundInit` 在 MiniMax export 之后追加 `consumePendingProviderImport`/`consumePendingProviderExport`，日志只打数量/路径。

### 3.4 `page/providers.js`
`buildTransferBlock` 改为 provider 驱动：每次先移除旧 `#mmtransfer`，按 `isMM` 选 `pendingMinimax*` 或 `pendingProvider*`（带 `provider:p.id`）；`renderProvider` 对 `minimax-code/trae-cn/qoder-cn` 都渲染。导入分两步：`导入到 magpie` 发 `dryRun:true` 预览，预览成功后显示 `确认写入` 按钮，点它用已存文本发 `dryRun:false` 真正落库。

### 3.5 `page/index.html`
副标改 `WorkBuddy、MiniMax Code、Trae CN 与 Qoder CN 的账号、积分与签到状态。`；`providers.js?v=2`。

---

## §4 验证口径

| # | 操作 | 期望 |
| --- | --- | --- |
| 1 | `node --test test/provider-transfer.test.mjs` | 8 项全 pass |
| 2 | 整包 `node --test` | 96 tests / 91 pass / 5 fail（与既有 5 项环境失败一致，无新增） |
| 3 | 预览页点 Trae/Qoder tab | 出现「导入 / 导出账号」块 + 立即签到按钮 + 卡片无溢出 |
| 4 | 预览页副标 | 含「Trae CN 与 Qoder CN」 |
| 5 | dry-run 导入 | 不改 `plugin-auth.json` |
| 6 | 真写导入 | 只改目标 provider 账号，WorkBuddy/MiniMax 不变 |

---

## §5 执行记录

**执行时间**：2026-12-03 · **执行方**：当前 DSH 会话模型（deepseek-v4.1-flash）· **结论**：✅ 已完成

### 5.1 实际改动

| 文件 | 动作 | 说明 |
| --- | --- | --- |
| `lib/provider-transfer.mjs` | 新增 | 导入导出模块 |
| `lib/extra-providers.mjs` | 修改 | +transfer 汇总 |
| `index.mjs` | 修改 | +消费 pending 导入导出 |
| `page/providers.js` | 修改 | 导入导出块 provider 驱动 |
| `page/index.html` | 修改 | 副标 + providers.js?v=2 |
| `README.md` / `package.json` | 修改 | 描述 |

### 5.2 实测值

- **git commit**：`15f0b40` `feat(allkit): Trae CN / Qoder CN 账号导入导出 + 页头副标修正`，已推 `gitee` 与 `origin`（均 `8adc0cf..15f0b40 master -> master`）。
- `node --test test/provider-transfer.test.mjs`：`tests 8 / pass 8 / fail 0`。
- 整包 `node --test`：`tests 96 / pass 91 / fail 5`，失败项与 CARD-01 记录的既有 5 项一致（adopt×2、config-path、importer-rename、view），无新增。
- 预览页（`127.0.0.1:8137`，UTF-8 服务）点击 Trae/Qoder：`transferProvider` 分别为 `trae-cn`/`qoder-cn`，导入块可见，按钮 `导入到 magpie / 导出 JSON / 展开`；`立即签到` 按钮存在；卡片 `overflow:false`；副标含「Trae CN 与 Qoder CN」。
- **线上实测**（部署后经 SSH 隧道 `13430→magpie web 3430`，`view=plugin-allkit` 内嵌 iframe）：容器内 `buildExtra('trae-cn')`/`('qoder-cn')` 返回 `manual=true`、`transfer={"lastImport":null,"lastExport":null}`；线上页面点 Trae/Qoder tab，导入块可见、`立即签到` 在、卡片 `overflow:false`、副标含 Trae/Qoder（Playwright 帧内 evaluate 确认）。部署备份：`/opt/backups/allkit/allkit-config-20261203-154344.tar.gz`（1.6M）。

### 5.3 与卡面的偏差

| # | 卡面原写 | 实际做法 | 原因 |
| --- | --- | --- | --- |
| 1 | 仅改后台 | 同时给预览页加了 UTF-8 charset 服务脚本（临时目录，不入库） | 用户反馈本地预览乱码 |

### 5.4 遗留

- Qoder 导入的账号若无有效 deviceToken，签到仍会如实失败（预期）。
- 导入/导出的「写库 + 宿主重载」链路已在线上走通入口；真实批量导入待用户提供账号 JSON 后再跑一次端到端。

---

## §6 交接

- 改了 5 个源文件 + 2 个文档 + 1 个测试；线上部署沿用 CARD-01 流程（scp `lib/ page/` → `/opt/magpie/config/allkit` → chown → `magpie plugin add`）。
- 下一张卡：无。
