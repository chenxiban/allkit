# design · Provider 账号保活

## §1 为什么这么做

### 1.1 为什么不自己调 `auth.refresh`
插件 `client` 只有 `auth.set`/`app.log`，没有 refresh 方法（全仓插件 `client.*` 仅 auth/app）。`auth.refresh` 是各 provider 插件注册给 Magpie 核心的处理器，只有 Magpie 在「服务一个真实请求」时才会调用。Allkit 作为另一个插件拿不到这个口子。**被否掉的替代方案**：直接 HTTP 打各 provider 官方续期接口——但 Qoder/MiniMax 的 refresh 一次性且要签名/设备身份，等于重写登录，违反「不重造登录」。

### 1.2 为什么用「网关 1-token 请求」保活
唯一既能触发 Magpie 调 `auth.refresh`、又不重造登录的办法，就是让 Magpie 真的去服务一个请求。选 `max_tokens=1` + 各 provider 免费/最省模型，把成本压到近乎 0。响应头 `X-Magpie-Sign-In` 天然回传本次是否续期（`renewed`/`kept`/`expired`），无需再解析 token。

### 1.3 为什么两种触发都做
- 「到期前触发」：贴着每个账号 access/refresh 的真实到期点，最省请求。
- 「定期节律」：怕某账号到期点算不准或抖动过大漏掉，按固定节律兜底。
两者取**较早的 due**，既贴到期又兜底。用户明确要求两种都做。

### 1.4 为什么要抖动 + 错峰
所有账号共用同一台服务器出口 IP。若同一分钟集中发请求，上游容易判异常/限流。因此：
- 每账号 due 叠加随机 ±jitter（默认 ±30 分钟）；
- 全局把当日到期的账号打散到不同分钟（按 key 哈希 + 随机偏移）。

### 1.5 账号定向（CARD-01 必须先验）
「逐账号保活」要求请求能钉到指定账号。若 Magpie 不支持定向，只能 provider 级轮询：每轮发请求命中池里某个账号，覆盖率不保证。CARD-01 先测：
- 发一次请求，看 `X-Magpie-Sign-In` 是否 renewed、plugin-auth.json 哪个账号的令牌变了；
- 试探是否有按账号选择的头/模型写法（如 `provider/account#id/model`、`x-magpie-account`）；
- 结论写进卡 §1，决定 CARD-02 是「逐账号」还是「provider 轮询 + 覆盖率说明」。

## §2 模块分层
- `lib/provider-keepalive.mjs`：纯逻辑（读到期、排期、算抖动、执行请求、判定、状态持久化）。不 import agno、不碰 UI。
- `index.mjs`：只做调度接线（backgroundInit → keepaliveTick）与消费手动触发。
- `page/providers.js`：只读 summary 渲染，不自己算到期。

## §3 关键取舍
- 状态文件独立（`allkit-provider-keepalive.json`），不复用 checkin 文件，避免耦合。
- 失败退避：consecutiveFails 指数退避（1→2→4→8 小时，封顶 1 天），避免网关抖动时狂打。
- 每账号每天至多 1 次成功保活；手动不受此限但会记录。

## §4 开放问题（默认值已给，用户可改）
1. 自动保活默认**开启还是关闭**？默认：**关闭**，用户页面上手动打开（避免未同意就发请求）。
2. 抖动幅度：默认 **±30 分钟**，错峰窗口 1 天。
3. 预警提前量：默认 **3 天**黄色提醒。
4. 保活模型：默认各 provider 免费/最省（workbuddy/hy4flash-free 等）。
5. 是否允许「全部账号立即保活」一键：默认允许，带二次确认。
