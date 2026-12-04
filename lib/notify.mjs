// 通知：把 Allkit 里的「签到失败 / 保活失败 / 余额偏低 / 每日摘要」推给外部渠道。
//
// 为什么只做 webhook / bot token 型渠道：magpie 插件跑在容器里，页面在沙盒 iframe，
// 接不了微信 / QQ / iMessage 这类需要协议网关、扫码、长连接的接入。凡是「给一个 URL
// 或 Bot Token 就能 POST 一条消息」的渠道都能做：钉钉 / 飞书 / 企业微信群机器人、
// Telegram Bot、Slack / Discord Incoming Webhook、通用 webhook。
//
// 为什么凭证单独落文件：magpie 的 options 会明文存、页面 `magpie.options.get()` 也能读到，
// token 放进去等于交给页面。故凭证只写在 allkit-notify.json（chmod 600），页面只看
// notifySummary 里的 configured 布尔值，永远拿不到 token。
//
// 作者：sunnychen
import { readFileSync, writeFileSync, mkdirSync, renameSync, chmodSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { createHmac } from 'node:crypto'
import { CONFIG_DIR } from './pools.mjs'

// 凭证文件：只宿主读写，不进 page/、不进快照、不进 git。
export const NOTIFY_STATE = join(CONFIG_DIR, 'allkit-notify.json')
// 运行态（去重记录、每日摘要是否已发）：与凭证分开，便于排查时只看凭证文件。
export const NOTIFY_RUNTIME_STATE = join(CONFIG_DIR, 'allkit-notify-state.json')

// 四类事件：签到失败、保活失败、余额偏低、每日摘要。默认全开，用户可在页面关掉。
export const DEFAULT_EVENTS = {
  checkinFail: true,
  keepaliveFail: true,
  balanceLow: true,
  digest: true,
}

// 余额预警阈值（剩余积分低于它就提醒）与每日摘要时间。
export const DEFAULT_BALANCE_THRESHOLD = 1000
export const DEFAULT_DIGEST_AT = '09:10'

// 渠道清单。fields 说明这一路需要哪些凭据，页面据此渲染输入框。
export const CHANNELS = [
  { id: 'dingtalk', name: '钉钉群机器人', fields: ['url', 'secret'] },
  { id: 'feishu', name: '飞书群机器人', fields: ['url', 'secret'] },
  { id: 'wecom', name: '企业微信群机器人', fields: ['url'] },
  { id: 'telegram', name: 'Telegram Bot', fields: ['token', 'chatId'] },
  { id: 'slack', name: 'Slack Incoming Webhook', fields: ['url'] },
  { id: 'discord', name: 'Discord Webhook', fields: ['url'] },
  { id: 'generic', name: '通用 Webhook', fields: ['url', 'template'] },
]
const CHANNEL_IDS = new Set(CHANNELS.map((c) => c.id))

// 通用 webhook 的默认模板：把 {{text}} 换成 JSON 转义后的正文。
const DEFAULT_TEMPLATE = '{"text":"{{text}}"}'

function defaultChannels() {
  const out = {}
  for (const c of CHANNELS) {
    out[c.id] = { enabled: false, url: '', token: '', chatId: '', secret: '', template: '' }
  }
  return out
}

export function defaultConfig() {
  return {
    channels: defaultChannels(),
    events: { ...DEFAULT_EVENTS },
    balanceThreshold: DEFAULT_BALANCE_THRESHOLD,
    digestAt: DEFAULT_DIGEST_AT,
  }
}

// readNotifyConfig 读凭证文件；文件不存在时返回默认配置（各渠道都没配）。
// 读到的配置会和默认值合并，这样后加的渠道、事件对老配置文件也是白送的。
export function readNotifyConfig(file = NOTIFY_STATE) {
  let raw = null
  try {
    raw = JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    raw = null
  }
  const base = defaultConfig()
  if (!raw || typeof raw !== 'object') return base
  const channels = { ...base.channels }
  for (const id of CHANNEL_IDS) {
    const c = raw.channels?.[id]
    if (c && typeof c === 'object') channels[id] = { ...channels[id], ...c }
  }
  return {
    channels,
    events: { ...base.events, ...(raw.events && typeof raw.events === 'object' ? raw.events : {}) },
    balanceThreshold: Number.isFinite(Number(raw.balanceThreshold))
      ? Number(raw.balanceThreshold)
      : base.balanceThreshold,
    digestAt: typeof raw.digestAt === 'string' && raw.digestAt.trim() ? raw.digestAt.trim() : base.digestAt,
  }
}

// writeNotifyConfig 原子写凭证文件并收紧权限。tmp + rename 保证不会写出半个 JSON；
// chmod 600 保证别的用户读不到 token（Windows 上 chmod 只影响只读位，忽略即可）。
export function writeNotifyConfig(config, file = NOTIFY_STATE) {
  const cfg = { ...defaultConfig(), ...(config ?? {}) }
  mkdirSync(dirname(file), { recursive: true })
  const tmp = `${file}.tmp`
  writeFileSync(tmp, JSON.stringify(cfg, null, 2), 'utf8')
  try { chmodSync(tmp, 0o600) } catch {}
  renameSync(tmp, file)
  try { chmodSync(file, 0o600) } catch {}
  return cfg
}

// ---- 运行态（去重 / 每日摘要标记） -----------------------------------------

export function readNotifyRuntime(file = NOTIFY_RUNTIME_STATE) {
  try {
    const r = JSON.parse(readFileSync(file, 'utf8'))
    if (!r || typeof r !== 'object') return { dedupe: {}, digestOn: '' }
    return { dedupe: r.dedupe ?? {}, digestOn: String(r.digestOn ?? '') }
  } catch {
    return { dedupe: {}, digestOn: '' }
  }
}

export function writeNotifyRuntime(state, file = NOTIFY_RUNTIME_STATE) {
  mkdirSync(dirname(file), { recursive: true })
  const tmp = `${file}.tmp`
  writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf8')
  renameSync(tmp, file)
  return state
}

function dayKey(now) {
  const d = now instanceof Date ? now : new Date(now ?? Date.now())
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

// ---- 各渠道发送 -------------------------------------------------------------

function base64(hmac) {
  return Buffer.from(hmac).toString('base64')
}

// 钉钉签名：HMAC-SHA256(secret, `${ts}\n${secret}`)，结果 base64 后拼回 URL。
function dingtalkSign(secret, ts) {
  return createHmac('sha256', String(secret)).update(`${ts}\n${secret}`).digest('base64')
}

// 飞书签名：以 `${ts}\n${secret}` 为密钥、对空串做 HMAC-SHA256，base64。
function feishuSign(secret, ts) {
  return createHmac('sha256', `${ts}\n${secret}`).update('').digest('base64')
}

function escapeJsonText(text) {
  return JSON.stringify(String(text ?? '')).slice(1, -1)
}

// channelRequest 把「渠道 + 配置 + 正文」算成 {url, headers, body}，
// 这样测试既能断言各家 payload，又能让真正发送只有一处实现。
export function channelRequest(id, cfg, text) {
  const c = cfg ?? {}
  const body = String(text ?? '')
  switch (id) {
    case 'dingtalk': {
      let url = String(c.url ?? '').trim()
      if (c.secret) {
        const ts = String(Date.now())
        const sign = dingtalkSign(c.secret, ts)
        const sep = url.includes('?') ? '&' : '?'
        url = `${url}${sep}timestamp=${ts}&sign=${encodeURIComponent(sign)}`
      }
      return {
        url,
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ msgtype: 'text', text: { content: body } }),
      }
    }
    case 'feishu': {
      let url = String(c.url ?? '').trim()
      if (c.secret) {
        const ts = String(Date.now())
        const sign = feishuSign(c.secret, ts)
        const sep = url.includes('?') ? '&' : '?'
        url = `${url}${sep}timestamp=${ts}&sign=${encodeURIComponent(sign)}`
      }
      return {
        url,
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ msg_type: 'text', content: { text: body } }),
      }
    }
    case 'wecom':
      return {
        url: String(c.url ?? '').trim(),
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ msgtype: 'text', text: { content: body } }),
      }
    case 'telegram':
      return {
        url: `https://api.telegram.org/bot${String(c.token ?? '').trim()}/sendMessage`,
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: String(c.chatId ?? '').trim(), text: body }),
      }
    case 'slack':
      return {
        url: String(c.url ?? '').trim(),
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: body }),
      }
    case 'discord':
      return {
        url: String(c.url ?? '').trim(),
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // Discord 单条上限 2000 字符，超了截断——不去掉末尾会直接 400。
        body: JSON.stringify({ content: body.slice(0, 2000) }),
      }
    case 'generic': {
      const tpl = String(c.template ?? '').trim() || DEFAULT_TEMPLATE
      return {
        url: String(c.url ?? '').trim(),
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: tpl.replace(/\{\{text\}\}/g, escapeJsonText(body)),
      }
    }
    default:
      throw new Error(`不支持的通知渠道：${id}`)
  }
}

// configured 判断某渠道的凭据是否齐全（不等同于 enabled）。
export function isConfigured(id, cfg) {
  const c = cfg ?? {}
  switch (id) {
    case 'telegram':
      return Boolean(String(c.token ?? '').trim() && String(c.chatId ?? '').trim())
    case 'dingtalk':
    case 'feishu':
    case 'wecom':
    case 'slack':
    case 'discord':
    case 'generic':
      return Boolean(String(c.url ?? '').trim())
    default:
      return false
  }
}

// sendChannel 发一条消息。返回 {ok, status, error?}，不抛异常——
// 一个渠道挂掉不该把其它渠道和主流程带崩。
export async function sendChannel(id, cfg, text, { fetchImpl } = {}) {
  const doFetch = fetchImpl ?? globalThis.fetch
  if (!CHANNEL_IDS.has(id)) return { ok: false, status: 0, error: `不支持的通知渠道：${id}` }
  if (!isConfigured(id, cfg)) return { ok: false, status: 0, error: '该渠道尚未配置' }
  let req
  try {
    req = channelRequest(id, cfg, text)
  } catch (e) {
    return { ok: false, status: 0, error: e?.message ?? String(e) }
  }
  try {
    const res = await doFetch(req.url, {
      method: req.method,
      headers: req.headers,
      body: req.body,
    })
    const status = Number(res?.status ?? 0)
    return { ok: status >= 200 && status < 300, status, error: status >= 200 && status < 300 ? '' : `HTTP ${status}` }
  } catch (e) {
    return { ok: false, status: 0, error: e?.message ?? String(e) }
  }
}

// ---- 事件正文 ---------------------------------------------------------------

// formatEvent 把事件载荷变成一句人能读的话。行文跟页面里已有的说法一致：
// 账号名 + 事件 + 数字，不写「已为您完成…」这类空话。
export function formatEvent(kind, payload = {}) {
  const who = String(payload.accountId ?? payload.name ?? payload.provider ?? '').trim()
  const label = who ? `${who} · ` : ''
  switch (kind) {
    case 'checkinFail':
      return `Allkit 签到失败：${label}${payload.reason ?? '未知原因'}`
    case 'keepaliveFail':
      return `Allkit 保活未续上：${label}${payload.reason ?? '未知原因'}${payload.expiresIn ? `（${payload.expiresIn}）` : ''}`
    case 'balanceLow':
      return `Allkit 余额偏低：${label}剩余 ${payload.remaining ?? '?'}，低于阈值 ${payload.threshold ?? '?'}`
    case 'digest':
      return payload.text ?? 'Allkit 每日摘要'
    default:
      return `Allkit 通知：${kind}`
  }
}

// eventKey 给事件算一个去重键：同一天、同一个账号、同一种事件只发一次。
function eventKey(kind, payload = {}) {
  const who = String(payload.accountId ?? payload.name ?? payload.provider ?? payload.id ?? '').trim()
  return `${kind}::${who}`
}

// notifyEvent 按事件开关挑渠道群发。dedupe 默认开：同一事件同一天不重复发，
// 免得 5 分钟一次的 tick 把消息刷爆。
export async function notifyEvent(kind, payload = {}, { config, fetchImpl, runtime, runtimeFile, now } = {}) {
  const cfg = config ?? readNotifyConfig()
  const events = cfg.events ?? DEFAULT_EVENTS
  if (events[kind] === false) return { sent: [], failed: [], skipped: 'event-off' }

  const rt = runtime ?? readNotifyRuntime(runtimeFile)
  const day = dayKey(now)
  const key = eventKey(kind, payload)
  if (rt.dedupe?.[day]?.[key]) return { sent: [], failed: [], skipped: 'duplicate' }

  const text = formatEvent(kind, payload)
  const sent = []
  const failed = []
  for (const c of CHANNELS) {
    const cc = cfg.channels?.[c.id]
    if (!cc || cc.enabled !== true) continue
    if (!isConfigured(c.id, cc)) {
      failed.push({ channel: c.id, error: '该渠道尚未配置' })
      continue
    }
    const r = await sendChannel(c.id, cc, text, { fetchImpl })
    if (r.ok) sent.push(c.id)
    else failed.push({ channel: c.id, error: r.error })
  }

  // 只有真的发出去了才记去重；全失败时不记，下一轮还能重试。
  if (sent.length) {
    if (!rt.dedupe[day]) rt.dedupe[day] = {}
    rt.dedupe[day][key] = Date.now()
    writeNotifyRuntime(rt, runtimeFile)
  }
  return { sent, failed, skipped: sent.length ? '' : 'no-channel' }
}

// testChannel 发一条测试消息，用于页面上「测试」按钮。
export async function testChannel(id, { config, fetchImpl } = {}) {
  const cfg = config ?? readNotifyConfig()
  const now = new Date()
  const p = (n) => String(n).padStart(2, '0')
  const stamp = `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())} ${p(now.getHours())}:${p(now.getMinutes())}`
  const text = `✅ Allkit 通知测试 · ${stamp}`
  const r = await sendChannel(id, cfg.channels?.[id], text, { fetchImpl })
  return { ...r, channel: id, text }
}

// notifySummary 给页面看的脱敏摘要：只有「配没配」「开没开」，没有 token。
export function notifySummary(config) {
  const cfg = config ?? readNotifyConfig()
  const channels = {}
  for (const c of CHANNELS) {
    const cc = cfg.channels?.[c.id] ?? {}
    channels[c.id] = {
      name: c.name,
      fields: c.fields,
      enabled: cc.enabled === true,
      configured: isConfigured(c.id, cc),
    }
  }
  return {
    channels,
    events: { ...DEFAULT_EVENTS, ...(cfg.events ?? {}) },
    balanceThreshold: cfg.balanceThreshold ?? DEFAULT_BALANCE_THRESHOLD,
    digestAt: cfg.digestAt ?? DEFAULT_DIGEST_AT,
  }
}

// 供宿主页读取配置清单：哪些渠道存在、各自要哪些字段。
export function channelCatalog() {
  return CHANNELS.map((c) => ({ id: c.id, name: c.name, fields: c.fields }))
}

// 凭证文件是否存在（页面用它提示「尚未配置通知」）。
export function notifyConfigured() {
  return existsSync(NOTIFY_STATE)
}
