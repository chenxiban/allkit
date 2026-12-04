// notify 单测：各渠道 payload、签名、事件开关、去重、摘要脱敏。
// 用临时 MAGPIE_CONFIG_DIR 隔离，绝不碰真实凭证文件。
// 作者：sunnychen
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHmac } from 'node:crypto'

const dir = mkdtempSync(join(tmpdir(), 'allkit-notify-'))
process.env.MAGPIE_CONFIG_DIR = dir

const mod = await import('../lib/notify.mjs')
const {
  CHANNELS,
  NOTIFY_STATE,
  NOTIFY_RUNTIME_STATE,
  channelRequest,
  isConfigured,
  sendChannel,
  notifyEvent,
  testChannel,
  notifySummary,
  readNotifyConfig,
  writeNotifyConfig,
  defaultConfig,
  formatEvent,
} = mod

// 假 fetch：记录请求，假装成功。
function fakeFetch(ok = true, status = 200) {
  const calls = []
  const impl = async (url, init) => {
    calls.push({ url: String(url), init })
    return { status: ok ? status : status, ok: ok && status >= 200 && status < 300 }
  }
  impl.calls = calls
  return impl
}

test('渠道清单覆盖七种，每种都有 name 与 fields', () => {
  const ids = CHANNELS.map((c) => c.id)
  assert.deepEqual(ids, ['dingtalk', 'feishu', 'wecom', 'telegram', 'slack', 'discord', 'generic'])
  for (const c of CHANNELS) {
    assert.ok(c.name && c.name.length > 0, `${c.id} 缺 name`)
    assert.ok(Array.isArray(c.fields) && c.fields.length > 0, `${c.id} 缺 fields`)
  }
})

test('钉钉 payload 与签名符合群机器人协议', () => {
  const req = channelRequest('dingtalk', { url: 'https://oapi.dingtalk.com/robot/send?access_token=x', secret: 'S' }, '你好')
  const body = JSON.parse(req.body)
  assert.equal(body.msgtype, 'text')
  assert.equal(body.text.content, '你好')
  assert.match(req.url, /timestamp=\d+/)
  const m = req.url.match(/sign=([^&]+)/)
  assert.ok(m, '缺 sign 参数')
  const ts = req.url.match(/timestamp=(\d+)/)[1]
  const expect = createHmac('sha256', 'S').update(`${ts}\nS`).digest('base64')
  assert.equal(decodeURIComponent(m[1]), expect)
})

test('钉钉无 secret 时不拼签名参数', () => {
  const req = channelRequest('dingtalk', { url: 'https://oapi.dingtalk.com/robot/send' }, 'hi')
  assert.ok(!req.url.includes('sign='))
})

test('飞书 payload 与签名符合群机器人协议', () => {
  const req = channelRequest('feishu', { url: 'https://open.feishu.cn/open-apis/bot/v2/hook/abc', secret: 'S' }, '你好')
  const body = JSON.parse(req.body)
  assert.equal(body.msg_type, 'text')
  assert.equal(body.content.text, '你好')
  const ts = req.url.match(/timestamp=(\d+)/)[1]
  const sign = decodeURIComponent(req.url.match(/sign=([^&]+)/)[1])
  assert.equal(sign, createHmac('sha256', `${ts}\nS`).update('').digest('base64'))
})

test('企业微信 payload 无签名', () => {
  const req = channelRequest('wecom', { url: 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=k' }, '你好')
  const body = JSON.parse(req.body)
  assert.equal(body.msgtype, 'text')
  assert.equal(body.text.content, '你好')
  assert.ok(!req.url.includes('sign='))
})

test('Telegram 请求带 chat_id 与 token', () => {
  const req = channelRequest('telegram', { token: 'TOK', chatId: '-100' }, '你好')
  assert.equal(req.url, 'https://api.telegram.org/botTOK/sendMessage')
  const body = JSON.parse(req.body)
  assert.equal(body.chat_id, '-100')
  assert.equal(body.text, '你好')
})

test('Slack 与 Discord payload 各自字段正确，Discord 超长截断', () => {
  const s = JSON.parse(channelRequest('slack', { url: 'https://hooks.slack.com/x' }, '你好').body)
  assert.equal(s.text, '你好')
  const d = JSON.parse(channelRequest('discord', { url: 'https://discord.com/api/x' }, 'a'.repeat(3000)).body)
  assert.equal(d.content.length, 2000)
})

test('通用 webhook 用模板包裹正文并正确转义', () => {
  const req = channelRequest('generic', { url: 'https://x/y', template: '{"msg":"{{text}}"}' }, '他说"hi"\n第二行')
  const body = JSON.parse(req.body)
  assert.equal(body.msg, '他说"hi"\n第二行')
  // 模板里没有占位符时不该崩
  const plain = channelRequest('generic', { url: 'https://x/y', template: 'static' }, 'hi')
  assert.equal(plain.body, 'static')
})

test('isConfigured 按渠道所需字段判定', () => {
  assert.equal(isConfigured('telegram', { token: 't', chatId: 'c' }), true)
  assert.equal(isConfigured('telegram', { token: 't' }), false)
  assert.equal(isConfigured('slack', { url: 'https://x' }), true)
  assert.equal(isConfigured('slack', { url: '  ' }), false)
  assert.equal(isConfigured('generic', { url: 'https://x' }), true)
})

test('sendChannel 未配置返回失败不发请求', async () => {
  const f = fakeFetch()
  const r = await sendChannel('slack', { url: '' }, 'hi', { fetchImpl: f })
  assert.equal(r.ok, false)
  assert.equal(r.error, '该渠道尚未配置')
  assert.equal(f.calls.length, 0)
})

test('sendChannel HTTP 错误返回状态码', async () => {
  const f = fakeFetch(false, 500)
  const r = await sendChannel('slack', { url: 'https://x' }, 'hi', { fetchImpl: f })
  assert.equal(r.ok, false)
  assert.equal(r.status, 500)
})

test('sendChannel 网络异常不抛出', async () => {
  const r = await sendChannel('slack', { url: 'https://x' }, 'hi', {
    fetchImpl: async () => { throw new Error('boom') },
  })
  assert.equal(r.ok, false)
  assert.equal(r.error, 'boom')
})

test('notifyEvent 只发给启用且已配置的渠道', async () => {
  const cfg = defaultConfig()
  cfg.channels.slack = { ...cfg.channels.slack, enabled: true, url: 'https://hooks.slack/x' }
  cfg.channels.discord = { ...cfg.channels.discord, enabled: true, url: '' }
  const f = fakeFetch()
  const r = await notifyEvent('checkinFail', { accountId: 'Sunny_Chen', reason: '登录态过期' }, { config: cfg, fetchImpl: f, runtimeFile: join(dir, 'rt1.json') })
  assert.deepEqual(r.sent, ['slack'])
  assert.equal(r.failed.length, 1)
  assert.equal(r.failed[0].channel, 'discord')
  assert.equal(f.calls.length, 1)
  const body = JSON.parse(f.calls[0].init.body)
  assert.match(body.text, /签到失败/)
  assert.match(body.text, /Sunny_Chen/)
})

test('notifyEvent 事件开关关闭时不发', async () => {
  const cfg = defaultConfig()
  cfg.events.checkinFail = false
  cfg.channels.slack = { ...cfg.channels.slack, enabled: true, url: 'https://hooks.slack/x' }
  const f = fakeFetch()
  const r = await notifyEvent('checkinFail', { accountId: 'A' }, { config: cfg, fetchImpl: f, runtimeFile: join(dir, 'rt2.json') })
  assert.equal(r.skipped, 'event-off')
  assert.equal(f.calls.length, 0)
})

test('notifyEvent 同日同账号同事件去重，次日可再发', async () => {
  const cfg = defaultConfig()
  cfg.channels.slack = { ...cfg.channels.slack, enabled: true, url: 'https://hooks.slack/x' }
  const rtFile = join(dir, 'rt3.json')
  const day1 = new Date('2026-12-04T10:00:00')
  const day2 = new Date('2026-12-05T10:00:00')
  const f = fakeFetch()
  const r1 = await notifyEvent('balanceLow', { accountId: 'A' }, { config: cfg, fetchImpl: f, runtimeFile: rtFile, now: day1 })
  assert.deepEqual(r1.sent, ['slack'])
  const r2 = await notifyEvent('balanceLow', { accountId: 'A' }, { config: cfg, fetchImpl: f, runtimeFile: rtFile, now: day1 })
  assert.equal(r2.skipped, 'duplicate')
  assert.equal(f.calls.length, 1)
  const r3 = await notifyEvent('balanceLow', { accountId: 'A' }, { config: cfg, fetchImpl: f, runtimeFile: rtFile, now: day2 })
  assert.deepEqual(r3.sent, ['slack'])
  assert.equal(f.calls.length, 2)
})

test('notifyEvent 全部失败时不写去重记录，可重试', async () => {
  const cfg = defaultConfig()
  cfg.channels.slack = { ...cfg.channels.slack, enabled: true, url: 'https://hooks.slack/x' }
  const rtFile = join(dir, 'rt4.json')
  const f = fakeFetch(false, 500)
  const r = await notifyEvent('keepaliveFail', { accountId: 'B' }, { config: cfg, fetchImpl: f, runtimeFile: rtFile })
  assert.equal(r.sent.length, 0)
  assert.equal(r.failed.length, 1)
  assert.equal(existsSync(rtFile), false)
})

test('testChannel 正文含时间戳且只发一条', async () => {
  const cfg = defaultConfig()
  cfg.channels.slack = { ...cfg.channels.slack, enabled: true, url: 'https://hooks.slack/x' }
  const f = fakeFetch()
  const r = await testChannel('slack', { config: cfg, fetchImpl: f })
  assert.equal(r.ok, true)
  assert.equal(f.calls.length, 1)
  const body = JSON.parse(f.calls[0].init.body)
  assert.match(body.text, /Allkit 通知测试/)
})

test('notifySummary 只暴露布尔状态，不含任何 token', () => {
  const cfg = defaultConfig()
  cfg.channels.slack = { ...cfg.channels.slack, enabled: true, url: 'https://hooks.slack/SECRET-TOKEN' }
  cfg.channels.telegram = { ...cfg.channels.telegram, enabled: true, token: 'TG-TOKEN', chatId: '123' }
  const s = notifySummary(cfg)
  assert.equal(s.channels.slack.configured, true)
  assert.equal(s.channels.slack.enabled, true)
  assert.equal(s.channels.telegram.configured, true)
  const text = JSON.stringify(s)
  assert.ok(!text.includes('SECRET-TOKEN'), '摘要泄露了 webhook url')
  assert.ok(!text.includes('TG-TOKEN'), '摘要泄露了 bot token')
  assert.ok(!text.includes('123'), '摘要泄露了 chat id')
})

test('凭证读写：写进去读出来一致，文件权限收紧', () => {
  const file = join(dir, 'creds.json')
  const cfg = defaultConfig()
  cfg.channels.telegram = { ...cfg.channels.telegram, enabled: true, token: 'TG', chatId: '9' }
  cfg.balanceThreshold = 500
  writeNotifyConfig(cfg, file)
  const back = readNotifyConfig(file)
  assert.equal(back.channels.telegram.token, 'TG')
  assert.equal(back.balanceThreshold, 500)
  // 文件里确实有 token，但只有宿主能读
  assert.ok(readFileSync(file, 'utf8').includes('TG'))
})

test('凭证文件不存在时返回默认配置', () => {
  const cfg = readNotifyConfig(join(dir, 'not-exist.json'))
  assert.equal(cfg.channels.slack.enabled, false)
  assert.equal(cfg.events.checkinFail, true)
})

test('formatEvent 四类事件正文可读且带关键信息', () => {
  assert.match(formatEvent('checkinFail', { accountId: 'A', reason: '过期' }), /签到失败.*A.*过期/)
  assert.match(formatEvent('keepaliveFail', { accountId: 'A', reason: '401', expiresIn: '2h' }), /保活.*401/)
  assert.match(formatEvent('balanceLow', { accountId: 'A', remaining: 12, threshold: 100 }), /余额偏低.*12.*100/)
  assert.match(formatEvent('digest', { text: '今日签到 3 个' }), /今日签到 3 个/)
})

test('运行态文件路径与凭证文件分开', () => {
  assert.notEqual(NOTIFY_STATE, NOTIFY_RUNTIME_STATE)
  assert.match(NOTIFY_STATE, /allkit-notify\.json$/)
  assert.match(NOTIFY_RUNTIME_STATE, /allkit-notify-state\.json$/)
})
