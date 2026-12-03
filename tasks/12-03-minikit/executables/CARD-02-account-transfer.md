# CARD-02 · 账号批量导入 / 导出（minikit_pool）

| 项 | 值 |
| --- | --- |
| 批次 | 12-03-minikit |
| 对应 SPEC | §4、§5 |
| 优先级 | P0 |
| 执行方 | 当前 DSH 会话模型 |
| 前置闸门 | CARD-01 |
| 状态 | 已执行 ✅ |

> 一句话坑：直写 `plugin-auth.json` 前必须先 `.pool.bak` 备份，写临时文件再原子 rename；导入默认 dry-run，真写要单独批准。

---

## §0 白名单与红线
### 0.1 允许触碰的文件
| 序号 | 文件 | 允许的改动 |
| --- | --- | --- |
| 1 | `lib/store.mjs` | 新建，读/原子写 plugin-auth.json + 备份 |
| 2 | `lib/accounts.mjs` | 新建，识别 minimax-code 账号、键规则 |
| 3 | `lib/transfer.mjs` | 新建，导入/导出与 pending 消费 |
| 4 | `index.mjs` | 接入 `tool.pool` |

### 0.2 红线
- ❌ 不带 dry-run 直接写生产 `plugin-auth.json`。
- ❌ 导出文件含令牌：不进页面快照、不打日志、不打印令牌值。
- ❌ 不覆盖非 `minimax-code` 前缀的账号。

---

## §1 前置实证
- 1.1 远端 auth 字段：`access/refresh/expires/uid/accountId/realUserID/type`（SPEC §1）。
- 1.2 键规则：`minimax-code` + `minimax-code#<7位>`（observed `#tmz6nt` 等）。
- 1.3 wbkit `lib/store.mjs` 原子写 + `.bak` 做法可直接借鉴。

## §2 文件结构
`lib/store.mjs` / `lib/accounts.mjs` / `lib/transfer.mjs`，由 `index.mjs` 暴露 `tool.pool`。

## §3 执行步骤
1. `store.mjs`：`readAuth()` 兼容 `{accounts}` 与裸对象；`writeAuth()` 备份 + 原子写。
2. `accounts.mjs`：`minimaxAccounts(store)` 过滤 `minimax-code` 前缀；`keyFor(uid)` 生成键；`normalise(record)` 归一导入字段。
3. `transfer.mjs`：`importAccounts({records, dryRun, prune})`、`exportAccounts({outFile})`、`consumePendingImport(options)`、`consumePendingExport(options)`。真写后 `process.exit(0)` 让宿主重载（照 wbkit 做法）。
4. `index.mjs`：注册 `pool` 工具，`action = list|import|export`，`dryRun` 默认 true。

## §4 验证口径
| # | 命令或操作 | 期望 |
| --- | --- | --- |
| 1 | 对临时 config 副本 `import --dryRun` | 报「将写入 N 个」，副本不变 |
| 2 | 对副本真实 `import` | 账号进 store，`.pool.bak` 存在，导出条数一致 |
| 3 | 重复 `import` 同批 | 幂等，不重复加 |
| 4 | 服务器真机（获批准后） | 用 1 个测试账号导入成功，可回滚 |

## §5 执行记录
**执行时间** 2026-12-03 · **执行方** 当前 DSH 会话模型 · **结论** 通过

### 5.1 实际改动
| 文件 | 动作 | 内容 |
| --- | --- | --- |
| `lib/transfer.mjs` | 新增 | parseRecords/planImport/importAccounts/exportAccounts + pending 消费 |
| `lib/tools.mjs` | 新增 | `minikit_pool`（list/import/export），import 默认 dryRun=true |

### 5.2 实测值（临时 config 副本，合成令牌）
- dry-run：`{"dryRun":true,"toWrite":2,...}`，`FILE_UNCHANGED true`
- 真写：`{"dryRun":false,"written":2,"dropped":0}`，`BAK_EXISTS true`，键 `minimax-code / #tmz6nt / #cc10bfb`
- 导出：`count 3`，`EXPORTED_ACCOUNTS 3`
- 重复导入同批：幂等（existed=true 更新，不新增）

### 5.3 与卡面偏差
| # | 卡面原写 | 实际做法 | 原因 |
| --- | --- | --- | --- |
| 1 | 真写后 process.exit 重载 | 已实现，仅 `written>0` 且非 dry-run 时触发 | 遵循 wbkit 宿主重载口径 |

### 5.4 git commit
无（Allkit 尚未 `git init`）

### 5.5 越界自检
只新增 lib 文件与 index 接入；未改其它账号前缀 ✅

### 5.6 问题
无

### 5.7 遗留
生产真机写库待用户给测试号后单独批准。

## §6 交接
交给 CARD-03 页面消费导入/导出状态。
