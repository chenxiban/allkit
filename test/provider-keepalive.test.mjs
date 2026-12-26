// 账号保活核心模块的单测：不联网、不写真实配置目录，全部用临时文件和注入的 fetch。
// 作者：sunnychen
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  earliestExpiryAt,
  jitterMs,
  nextDueAt,
  isDue,
  planDue,
  resolveGatewayBase,
  pickModel,
  probeOnce,
  runOnce,
  readKeepaliveState,
  writeKeepaliveState,
  keepaliveSummary,
  providerNextDue,
  uaFor,
  DEFAULT_USER_AGENTS,
  DEFAULT_SETTINGS,
  listKeepaliveAccounts,
  keepaliveTick,
  authFingerprint,
  isRenewal,
  maxGapMsFor,
} from '../lib/provider-keepalive.mjs'
const MIN = 60_000
const HOUR = 3_600_000

function tmpFile() {
  const dir = mkdtempSync(join(tmpdir(), 'allkit-ka-'))
  return { dir, file: join(dir, 'state.json') }
}

test('earliestExpiryAt 取 access 与 refresh 中较小且非零的那个', () => {
  assert.equal(earliestExpiryAt({ expires: 1000, refreshExpiresAt: 500 }), 500)
  assert.equal(earliestExpiryAt({ expires: 1000, refreshExpiresAt: 0 }), 1000)
  assert.equal(earliestExpiryAt({ expires: 0, refreshExpiresAt: 0 }), null)
  assert.equal(earliestExpiryAt({}), null)
})

test('jitterMs 稳定且在 ±span 内', () => {
  const a = jitterMs('trae-cn#1', 12345, 600)
  const b = jitterMs('trae-cn#1', 12345, 600)
  assert.equal(a, b)
  assert.ok(a >= -600_000 && a <= 600_000)
  const c = jitterMs('qoder-cn#2', 12345, 600)
  assert.ok(c >= -600_000 && c <= 600_000)
  assert.equal(jitterMs('x', 1, 0), 0)
})

test('nextDueAt 已知到期：排到 expiry-lead-safety 附近且早于到期', () => {
  const now = 1_000_000_000_000
  const acc = { key: 'trae-cn#a', provider: 'trae-cn', expires: now + 5 * HOUR }
  const due = nextDueAt(acc, { jitterSec: 0 }, now, now)
  assert.equal(due, now + 5 * HOUR - 11 * MIN)
  assert.ok(due < acc.expires)
})

test('nextDueAt 未知到期：走 unknownInterval 兜底', () => {
  const now = 1_000_000_000_000
  const due = nextDueAt({ key: 'x', provider: 'y' }, { jitterSec: 0 }, now, now)
  assert.equal(due, now + DEFAULT_SETTINGS.unknownIntervalMs)
})

test('nextDueAt 已过点：改为 retry 之后，避免紧循环', () => {
  const now = 1_000_000_000_000
  const acc = { key: 'qoder-cn#a', provider: 'qoder-cn', expires: now + 60_000 }
  const due = nextDueAt(acc, { jitterSec: 0 }, now, now)
  assert.equal(due, now + DEFAULT_SETTINGS.retryMs)
})

test('isDue 依据状态里的 nextDueAt', () => {
  const now = 1_000_000_000_000
  const acc = { key: 'k', provider: 'trae-cn', expires: now + HOUR }
  assert.equal(isDue(acc, { byAccount: { k: { nextDueAt: now - 1 } } }, {}, now), true)
  assert.equal(isDue(acc, { byAccount: { k: { nextDueAt: now + MIN } } }, {}, now), false)
})

// ---- 2026-12-17 掉号事故的回归：WorkBuddy 的 refresh token 每天被轮换 ----
// 事故经过：排期按「到期前 5 分钟」算，workbuddy 的 access 有 28 天，于是下一次
// 保活被排到 28 天后；refresh token 静止不轮换，被上游吊销，12 个号一起掉。
// 下面三条钉住修法：封顶 25 小时、历史远未来记录立刻到期、其它 provider 不受影响。
//
// 为什么是 25 而不是 20 或 24：插件 ahead() 的条件是「剩余 ≤ 10 天」或「age ≥ 24 小时」。
// 20 小时到达时两个都不满足，插件返回原令牌不续期，且下次排期再推 20 小时，永远追不上；
// 24 小时整卡边界，抖动取负就会跳过。25 小时留 1 小时余量。

test('nextDueAt workbuddy 封顶：到期再远也不超过 25 小时，且已越过插件的 24 小时线', () => {
  const now = 1_000_000_000_000
  // access 还剩 28 天，正常排期会落到 28 天后；封顶后必须在 25 小时内。
  const acc = { key: 'workbuddy#a', provider: 'workbuddy', expires: now + 28 * 24 * HOUR }
  const due = nextDueAt(acc, { jitterSec: 0 }, now, now)
  assert.equal(due, now + 25 * HOUR)
  assert.ok(due > now + 24 * HOUR, '必须越过插件 AGED_MS=24h 的线，否则那次请求不会真正续期')
  assert.ok(due < now + 48 * HOUR, '仍要保证每天至少一次')
})

test('nextDueAt workbuddy 已临近到期：仍按正常提前量，不被封顶推后', () => {
  const now = 1_000_000_000_000
  // 只剩 2 小时：正常排期是 2h-5min-1min，比 25 小时近，取更早的那个。
  const acc = { key: 'workbuddy#b', provider: 'workbuddy', expires: now + 2 * HOUR }
  const due = nextDueAt(acc, { jitterSec: 0 }, now, now)
  assert.equal(due, now + 2 * HOUR - 6 * MIN)
})

test('nextDueAt 其它 provider 不受封顶影响', () => {
  const now = 1_000_000_000_000
  const acc = { key: 'trae-cn#a', provider: 'trae-cn', expires: now + 28 * 24 * HOUR }
  const due = nextDueAt(acc, { jitterSec: 0 }, now, now)
  assert.equal(due, now + 28 * 24 * HOUR - 11 * MIN, 'trae 没有每日轮换，不该被夹逼')
})

test('isDue 纠正历史排期：存着 28 天后的记录也立刻到期', () => {
  const now = 1_000_000_000_000
  const acc = { key: 'workbuddy#c', provider: 'workbuddy', expires: now + 20 * 24 * HOUR }
  // 旧版本留下的状态：上次尝试在 2 天前，下次却排到 27 天后。
  const state = { byAccount: { 'workbuddy#c': { lastAttemptAt: now - 2 * 24 * HOUR, nextDueAt: now + 27 * 24 * HOUR } } }
  assert.equal(isDue(acc, state, {}, now), true, '距上次尝试已超过 25 小时，必须现在就跑')
})

test('isDue 纠正历史排期：刚试过 1 小时不重复打', () => {
  const now = 1_000_000_000_000
  const acc = { key: 'workbuddy#d', provider: 'workbuddy', expires: now + 20 * 24 * HOUR }
  const state = { byAccount: { 'workbuddy#d': { lastAttemptAt: now - HOUR, nextDueAt: now + 27 * 24 * HOUR } } }
  assert.equal(isDue(acc, state, {}, now), false, '刚试过就别再打，避免 30 分钟巡检变成死循环')
})

test('isDue 无 lastAttemptAt 的历史记录：按 now 收紧，立即到期', () => {
  const now = 1_000_000_000_000
  const acc = { key: 'workbuddy#e', provider: 'workbuddy', expires: now + 20 * 24 * HOUR }
  const state = { byAccount: { 'workbuddy#e': { nextDueAt: now + 27 * 24 * HOUR } } }
  assert.equal(isDue(acc, state, {}, now), true)
})

test('maxGapMsFor 只对每日轮换的 provider 生效', () => {
  assert.equal(maxGapMsFor('workbuddy'), 25 * HOUR)
  assert.equal(maxGapMsFor('workbuddy-ai'), 25 * HOUR)
  assert.equal(maxGapMsFor('trae-cn'), 0)
  assert.equal(maxGapMsFor('qoder-cn'), 0)
  assert.equal(maxGapMsFor('unknown-provider'), 0)
})

test('设置迁移：旧默认 maxPerCycle=3 提到 20，用户自改的值不动', () => {
  const now = 1_000_000_000_000
  // 12 个账号，旧默认 3 个一轮 → 只发 3 条
  const accounts = Array.from({ length: 12 }, (_, i) => ({ key: `workbuddy#${i}`, provider: 'workbuddy', expires: now + 20 * 24 * HOUR }))
  const state = { byAccount: {} }
  for (const a of accounts) state.byAccount[a.key] = { lastAttemptAt: now - 2 * 24 * HOUR, nextDueAt: now - 1 }
  assert.equal(planDue(accounts, state, { maxPerCycle: 3 }, now).length, 3)
  assert.equal(planDue(accounts, state, { maxPerCycle: 20 }, now).length, 12)
  assert.equal(planDue(accounts, state, DEFAULT_SETTINGS, now).length, 12, '新默认应一轮走完 12 个')
})

test('planDue 按紧急度排序并受 maxPerCycle 限制', () => {
  const now = 1_000_000_000_000
  const accounts = [
    { key: 'a', provider: 'trae-cn', expires: now + 3 * HOUR },
    { key: 'b', provider: 'trae-cn', expires: now + 1 * HOUR },
    { key: 'c', provider: 'trae-cn', expires: now + 2 * HOUR },
  ]
  const state = { byAccount: { a: { nextDueAt: now - 10 }, b: { nextDueAt: now - 20 }, c: { nextDueAt: now - 5 } } }
  const plan = planDue(accounts, state, { maxPerCycle: 2 }, now)
  assert.equal(plan.length, 2)
  assert.deepEqual(plan.map((p) => p.account.key), ['b', 'a'])
})

test('resolveGatewayBase 默认 3425，MAGPIE_ADDR 可解析端口，settings 优先', () => {
  assert.equal(resolveGatewayBase({}, {}), 'http://127.0.0.1:3425')
  assert.equal(resolveGatewayBase({}, { MAGPIE_ADDR: '[::]:3456' }), 'http://127.0.0.1:3456')
  assert.equal(resolveGatewayBase({ gatewayBase: 'http://gw:9000/' }, {}), 'http://gw:9000')
})

test('pickModel 覆盖 > 首选 > 运行时 models 列表', async () => {
  assert.equal(await pickModel('workbuddy', {}, '', async () => ({})), 'workbuddy/hy4flash-free')
  assert.equal(await pickModel('trae-cn', { modelOverrides: { 'trae-cn': 'trae-cn/x' } }, '', async () => ({})), 'trae-cn/x')
  const fetchToList = async () => ({ ok: true, json: async () => ({ data: [{ id: 'misc/a' }, { id: 'other/b' }] }) })
  assert.equal(await pickModel('other', {}, 'http://x', fetchToList), 'other/b')
})

test('pickModel 首选不在已勾选列表时，退回同 provider 第一个已勾型号', async () => {
  // 网关 /v1/models 只列已勾选模型：trae-cn 已摘勾 glm-5.3-flash，只剩别的型号。
  const fetchTicked = async () => ({ ok: true, json: async () => ({ data: [{ id: 'trae-cn/glm-4.6' }, { id: 'trae-cn/glm-5.3-flash' }] }) })
  assert.equal(await pickModel('trae-cn', {}, 'http://x', fetchTicked), 'trae-cn/glm-5.3-flash')
  const fetchWithoutPref = async () => ({ ok: true, json: async () => ({ data: [{ id: 'trae-cn/glm-4.6' }, { id: 'trae-cn/deepseek-v4.1-flash' }] }) })
  assert.equal(await pickModel('trae-cn', {}, 'http://x', fetchWithoutPref), 'trae-cn/glm-4.6')
  // 网关不可达：退回内置首选，让上层按网络失败处理。
  assert.equal(await pickModel('trae-cn', {}, 'http://x', async () => { throw new Error('conn refused') }), 'trae-cn/glm-5.3-flash')
})

test('pickModel 跳过 __none__/__paused__ 哨兵，该家无已勾型号时返回空', async () => {
  // 某家被整家摘勾后，网关 /v1/models 只留 trae-cn/__none__ 一条哨兵。
  // 拿哨兵去探会被网关回「not one of the models ticked」，白白刷失败还误标需重登。
  const fetchSentinel = async () => ({ ok: true, json: async () => ({ data: [{ id: 'trae-cn/__none__' }, { id: 'trae-cn/__paused__' }] }) })
  assert.equal(await pickModel('trae-cn', {}, 'http://x', fetchSentinel), '')
  // 有已勾型号时哨兵不参与选择。
  const fetchMixed = async () => ({ ok: true, json: async () => ({ data: [{ id: 'trae-cn/__none__' }, { id: 'trae-cn/glm-4.6' }] }) })
  assert.equal(await pickModel('trae-cn', {}, 'http://x', fetchMixed), 'trae-cn/glm-4.6')
})

test('probeOnce 「型号未勾选」记 skipped 而不是 failed', async () => {
  const resp = { ok: false, status: 400, text: async () => '{"error":{"message":"model trae-cn/glm-5.3-flash is not one of the models ticked for Trae CN in magpie"}}' }
  const r = await probeOnce({ base: 'http://x', model: 'trae-cn/glm-5.3-flash', fetchImpl: async () => resp })
  assert.equal(r.outcome, 'skipped')
})

test('probeOnce 无模型直接 skipped', async () => {
  const r = await probeOnce({ base: 'http://x', model: '' })
  assert.equal(r.outcome, 'skipped')
  assert.equal(r.ok, false)
})

test('probeOnce 命中 renewed 头', async () => {
  const fetchStub = async () => ({
    ok: true,
    status: 200,
    headers: { get: (k) => (k === 'x-magpie-sign-in' ? 'renewed' : null) },
    text: async () => '{"ok":true}',
  })
  const r = await probeOnce({ base: 'http://x', model: 'workbuddy/hy4flash-free', fetchImpl: fetchStub })
  assert.equal(r.ok, true)
  assert.equal(r.outcome, 'renewed')
  assert.equal(r.signIn, 'renewed')
})

test('runOnce 关闭时不动', async () => {
  const { dir, file } = tmpFile()
  try {
    const r = await runOnce({ accounts: [], settings: { enabled: false }, now: Date.now(), file })
    assert.equal(r.ran, false)
    assert.equal(r.disabled, true)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('runOnce 续上：状态写入 renewed，attempts+1，nextDueAt 前移', async () => {
  const { dir, file } = tmpFile()
  try {
    const now = 1_000_000_000_000
    const accounts = [{ key: 'trae-cn#a', provider: 'trae-cn', accountId: 'a', expires: now + 5 * MIN }]
    const state = { settings: { enabled: true, jitterSec: 0 }, byAccount: { 'trae-cn#a': { nextDueAt: now - 1 } }, events: [] }
    const fetchStub = async () => ({ ok: true, status: 200, headers: { get: () => 'renewed' }, text: async () => '{}' })
    const r = await runOnce({ accounts, settings: { enabled: true, jitterSec: 0 }, state, now, fetchImpl: fetchStub, modelFor: () => 'trae-cn/glm-5.3-flash', base: 'http://x', file })
    assert.equal(r.ran, true)
    assert.equal(r.renewed, 1)
    const reloaded = readKeepaliveState(file)
    assert.equal(reloaded.byAccount['trae-cn#a'].renewals, 1)
    assert.equal(reloaded.byAccount['trae-cn#a'].lastOutcome, 'renewed')
    assert.equal(reloaded.byAccount['trae-cn#a'].attempts, 1)
    assert.ok(reloaded.byAccount['trae-cn#a'].nextDueAt > now)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('runOnce 失败：记 failed + 错误，不抛', async () => {
  const { dir, file } = tmpFile()
  try {
    const now = 1_000_000_000_000
    const accounts = [{ key: 'k', provider: 'qoder-cn', expires: now + 2 * MIN }]
    const state = { settings: { enabled: true, jitterSec: 0 }, byAccount: { k: { nextDueAt: now - 1 } }, events: [] }
    const fetchStub = async () => ({ ok: false, status: 500, headers: { get: () => null }, text: async () => 'boom' })
    const r = await runOnce({ accounts, settings: { enabled: true, jitterSec: 0 }, state, now, fetchImpl: fetchStub, modelFor: () => 'qoder-cn/qfmodel', base: 'http://x', file })
    assert.equal(r.renewed, 0)
    assert.equal(r.attempted[0].outcome, 'failed')
    const reloaded = readKeepaliveState(file)
    assert.equal(reloaded.byAccount.k.lastOutcome, 'failed')
    assert.equal(reloaded.byAccount.k.renewals, 0)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('keepaliveSummary 按 provider 聚合', () => {
  const state = {
    settings: { enabled: true },
    byAccount: {
      a: { provider: 'trae-cn', attempts: 2, renewals: 1, lastAttemptAt: 10, lastOutcome: 'renewed' },
      b: { provider: 'trae-cn', attempts: 1, renewals: 0, lastAttemptAt: 20, lastOutcome: 'ok' },
      c: { provider: 'qoder-cn', attempts: 1, renewals: 0, lastAttemptAt: 5, lastOutcome: 'failed' },
    },
  }
  const s = keepaliveSummary(state)
  assert.equal(s.enabled, true)
  assert.equal(s.byProvider['trae-cn'].attempts, 3)
  assert.equal(s.byProvider['trae-cn'].renewals, 1)
  assert.equal(s.byProvider['trae-cn'].lastAt, 20)
  assert.equal(s.byProvider['qoder-cn'].lastOutcome, 'failed')
})

test('write/read 状态往返（含事件上限）', () => {
  const { dir, file } = tmpFile()
  try {
    const events = Array.from({ length: 80 }, (_, i) => ({ at: i }))
    const out = writeKeepaliveState({ settings: { enabled: true }, byAccount: { k: { provider: 'trae-cn' } }, events }, file)
    assert.equal(out.events.length, 50)
    const back = readKeepaliveState(file)
    assert.equal(back.settings.enabled, true)
    assert.equal(back.byAccount.k.provider, 'trae-cn')
    assert.equal(back.events.length, 50)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('uaFor 取各家客户端 UA，可被设置覆盖', () => {
  assert.equal(uaFor('workbuddy', {}), 'WorkBuddy/5.9.3')
  assert.equal(uaFor('minimax-code', {}), DEFAULT_USER_AGENTS['minimax-code'])
  assert.equal(uaFor('trae-cn', {}), 'VSCode 1.107.1 (TRAE SOLO CN)')
  assert.equal(uaFor('qoder-cn', {}), 'Qoder')
  assert.equal(uaFor('trae-cn', { userAgents: { 'trae-cn': 'X/1' } }), 'X/1')
  assert.equal(uaFor('unknown-provider', {}), 'Mozilla/5.0')
})

test('authFingerprint 只取令牌指纹，读不到返回 null', () => {
  const { dir } = tmpFile()
  const authFile = join(dir, 'plugin-auth.json')
  writeFileSync(authFile, JSON.stringify({ accounts: { 'qoder-cn': { auth: { access: 'acc1', refresh: 'ref1', expires: 1000 } } } }))
  try {
    const fp = authFingerprint(authFile, 'qoder-cn')
    assert.equal(fp.access, 'acc1')
    assert.equal(fp.refresh, 'ref1')
    assert.equal(fp.expires, 1000)
    assert.equal(authFingerprint(authFile, 'nope'), null)
    assert.equal(authFingerprint(join(dir, 'missing.json'), 'qoder-cn'), null)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('isRenewal：令牌内容变了或到期被推后都算续上', () => {
  const base = { access: 'a', refresh: 'r', expires: 1000 }
  assert.equal(isRenewal(base, { ...base }), false)
  assert.equal(isRenewal(base, { ...base, access: 'a2' }), true)
  assert.equal(isRenewal(base, { ...base, refresh: 'r2' }), true)
  assert.equal(isRenewal(base, { ...base, expires: 2000 }), true)
  assert.equal(isRenewal(base, { ...base, expires: 500 }), false)
  assert.equal(isRenewal(null, base), false)
  assert.equal(isRenewal(base, null), false)
})

test('runOnce 无响应头但 store 里令牌换了：仍记 renewed，并按新到期排下一轮', async () => {
  const { dir, file } = tmpFile()
  const authFile = join(dir, 'plugin-auth.json')
  const now = 1_000_000_000_000
  writeFileSync(authFile, JSON.stringify({ accounts: { 'qoder-cn': { auth: { access: 'acc-old', refresh: 'ref-old', expires: now + 2 * MIN } } } }))
  try {
    const accounts = [{ key: 'qoder-cn', provider: 'qoder-cn', accountId: 'q1', expires: now + 2 * MIN }]
    const state = { settings: { enabled: true, jitterSec: 0 }, byAccount: { 'qoder-cn': { nextDueAt: now - 1 } }, events: [] }
    // 探测过程中插件把新令牌写回 store（magpie 走 auth.refresh 时响应头是空的）
    const fetchStub = async () => {
      writeFileSync(authFile, JSON.stringify({ accounts: { 'qoder-cn': { auth: { access: 'acc-new', refresh: 'ref-new', expires: now + 30 * 24 * 3600_000 } } } }))
      return { ok: true, status: 200, headers: { get: () => null }, text: async () => '{}' }
    }
    const r = await runOnce({
      accounts, settings: { enabled: true, jitterSec: 0 }, state, now,
      fetchImpl: fetchStub, modelFor: () => 'qoder-cn/qfmodel', base: 'http://x', file, authFile,
    })
    assert.equal(r.renewed, 1)
    assert.equal(r.attempted[0].outcome, 'renewed')
    const reloaded = readKeepaliveState(file)
    assert.equal(reloaded.byAccount['qoder-cn'].renewals, 1)
    assert.equal(reloaded.byAccount['qoder-cn'].lastOutcome, 'renewed')
    // 下一轮按新到期（30 天后）排，而不是旧到期（2 分钟后）——否则会每 5 分钟重复续期
    assert.ok(reloaded.byAccount['qoder-cn'].nextDueAt > now + 20 * 24 * 3600_000)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('runOnce store 未变：仍记 ok，不误判成 renewed', async () => {
  const { dir, file } = tmpFile()
  const authFile = join(dir, 'plugin-auth.json')
  const now = 1_000_000_000_000
  writeFileSync(authFile, JSON.stringify({ accounts: { k: { auth: { access: 'acc', refresh: 'ref', expires: now + 2 * MIN } } } }))
  try {
    const accounts = [{ key: 'k', provider: 'trae-cn', accountId: 'a', expires: now + 2 * MIN }]
    const state = { settings: { enabled: true, jitterSec: 0 }, byAccount: { k: { nextDueAt: now - 1 } }, events: [] }
    const fetchStub = async () => ({ ok: true, status: 200, headers: { get: () => null }, text: async () => '{}' })
    const r = await runOnce({
      accounts, settings: { enabled: true, jitterSec: 0 }, state, now,
      fetchImpl: fetchStub, modelFor: () => 'trae-cn/glm-5.3-flash', base: 'http://x', file, authFile,
    })
    assert.equal(r.renewed, 0)
    assert.equal(r.attempted[0].outcome, 'ok')
    assert.equal(readKeepaliveState(file).byAccount.k.renewals, 0)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('probeOnce 把 provider 的 UA 带进请求头', async () => {
  let seen = null
  const fetchStub = async (url, opts) => {
    seen = opts
    return { ok: true, status: 200, headers: { get: () => null }, text: async () => '{}' }
  }
  await probeOnce({ base: 'http://x', model: 'qoder-cn/qfmodel', fetchImpl: fetchStub, ua: uaFor('qoder-cn', {}) })
  assert.equal(seen.headers['User-Agent'], 'Qoder')
  assert.equal(seen.headers['Content-Type'], 'application/json')
})

test('probeOnce 带上 X-Magpie-Account 钉住目标账号', async () => {
  let seen = null
  const fetchStub = async (url, opts) => {
    seen = opts
    return { ok: true, status: 200, headers: { get: () => null }, text: async () => '{}' }
  }
  await probeOnce({ base: 'http://x', model: 'workbuddy/hy4flash-free', fetchImpl: fetchStub, account: 'dd7a1e5e6ef3d922' })
  assert.equal(seen.headers['X-Magpie-Account'], 'dd7a1e5e6ef3d922')
})

test('probeOnce 的账号名非 ASCII 时百分号编码（HTTP 头只吃 latin-1）', async () => {
  let seen = null
  const fetchStub = async (url, opts) => {
    seen = opts
    return { ok: true, status: 200, headers: { get: () => null }, text: async () => '{}' }
  }
  await probeOnce({ base: 'http://x', model: 'workbuddy/hy4flash-free', fetchImpl: fetchStub, account: 'A小佳佳' })
  assert.equal(seen.headers['X-Magpie-Account'], 'A%E5%B0%8F%E4%BD%B3%E4%BD%B3')
})

test('probeOnce 不传账号时不带 X-Magpie-Account（退化成随机路由）', async () => {
  let seen = null
  const fetchStub = async (url, opts) => {
    seen = opts
    return { ok: true, status: 200, headers: { get: () => null }, text: async () => '{}' }
  }
  await probeOnce({ base: 'http://x', model: 'workbuddy/hy4flash-free', fetchImpl: fetchStub })
  assert.equal('X-Magpie-Account' in seen.headers, false)
})

test('probeOnce 账号在休息期（429 + rests until）记 resting 而不是 failed', async () => {
  const fetchStub = async () => ({
    ok: false,
    status: 429,
    headers: { get: () => null },
    text: async () => 'X-Magpie-Account: workbuddy (135****2796) rests until 2026-12-07T11:00:00Z; no other account is tried in its place',
  })
  const r = await probeOnce({ base: 'http://x', model: 'workbuddy/hy4flash-free', fetchImpl: fetchStub, account: '135xxxx2796' })
  assert.equal(r.outcome, 'resting')
  assert.equal(r.status, 429)
  assert.ok(r.error.includes('rests until'))
})

test('probeOnce 其它 429（额度上限之类）仍记 failed', async () => {
  const fetchStub = async () => ({
    ok: false,
    status: 429,
    headers: { get: () => null },
    text: async () => 'quota exceeded for this account',
  })
  const r = await probeOnce({ base: 'http://x', model: 'workbuddy/hy4flash-free', fetchImpl: fetchStub, account: 'x' })
  assert.equal(r.outcome, 'failed')
})

test('runOnce 把账号标识传给探针（钉住要保活的那一个）', async () => {
  const { dir, file } = tmpFile()
  try {
    const now = 1_000_000_000_000
    const accounts = [{ key: 'workbuddy#a', provider: 'workbuddy', accountId: 'dd7a1e5e6ef3d922', expires: now + 5 * MIN }]
    const state = { settings: { enabled: true, jitterSec: 0 }, byAccount: { 'workbuddy#a': { nextDueAt: now - 1 } }, events: [] }
    let seen = null
    const fetchStub = async (url, opts) => {
      seen = opts
      return { ok: true, status: 200, headers: { get: () => null }, text: async () => '{}' }
    }
    await runOnce({ accounts, settings: { enabled: true, jitterSec: 0 }, state, now, fetchImpl: fetchStub, modelFor: () => 'workbuddy/hy4flash-free', base: 'http://x', file })
    assert.equal(seen.headers['X-Magpie-Account'], 'dd7a1e5e6ef3d922')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('runOnce 账号休息期不计入失败，状态记 resting', async () => {
  const { dir, file } = tmpFile()
  try {
    const now = 1_000_000_000_000
    const accounts = [{ key: 'workbuddy#a', provider: 'workbuddy', accountId: 'resting-one', expires: now + 5 * MIN }]
    const state = { settings: { enabled: true, jitterSec: 0 }, byAccount: { 'workbuddy#a': { nextDueAt: now - 1 } }, events: [] }
    const fetchStub = async () => ({
      ok: false,
      status: 429,
      headers: { get: () => null },
      text: async () => 'X-Magpie-Account: workbuddy (135****2796) rests until 2026-12-07T11:00:00Z',
    })
    await runOnce({ accounts, settings: { enabled: true, jitterSec: 0 }, state, now, fetchImpl: fetchStub, modelFor: () => 'workbuddy/hy4flash-free', base: 'http://x', file })
    const reloaded = readKeepaliveState(file)
    assert.equal(reloaded.byAccount['workbuddy#a'].lastOutcome, 'resting')
    assert.equal(reloaded.byAccount['workbuddy#a'].renewals, 0)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('listKeepaliveAccounts 只挑受支持 provider，兼容 {accounts} 包装', () => {
  const { dir } = tmpFile()
  const authFile = join(dir, 'plugin-auth.json')
  writeFileSync(authFile, JSON.stringify({ accounts: {
    workbuddy: { auth: { accountId: 'wb1', expires: 1000 } },
    'trae-cn#a': { auth: { uid: 't1', expires: 2000 } },
    unknownp: { auth: { accountId: 'x' } },
  } }))
  try {
    const list = listKeepaliveAccounts(authFile)
    assert.equal(list.length, 2)
    assert.deepEqual(list.map((a) => a.provider).sort(), ['trae-cn', 'workbuddy'])
    const wb = list.find((a) => a.provider === 'workbuddy')
    assert.equal(wb.accountId, 'wb1')
    assert.equal(wb.expires, 1000)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('keepaliveProviders 设置可扩展白名单，纳入 cline/junie 等 oauth 家', () => {
  const { dir } = tmpFile()
  const authFile = join(dir, 'plugin-auth.json')
  writeFileSync(authFile, JSON.stringify({ accounts: {
    workbuddy: { auth: { accountId: 'wb1', expires: 1000 } },
    'cline#a': { auth: { accountId: 'c1', expires: 2000 } },
    'junie#b': { auth: { uid: 'j1', expires: 3000 } },
    'some-unrelated': { auth: { accountId: 'x' } },
  } }))
  try {
    // 默认不收 cline/junie
    assert.deepEqual(listKeepaliveAccounts(authFile).map((a) => a.provider).sort(), ['workbuddy'])
    // settings.keepaliveProviders 追加后纳入，且去重、忽略空串
    const list = listKeepaliveAccounts(authFile, { keepaliveProviders: ['cline', 'junie', 'cline', ''] })
    assert.deepEqual(list.map((a) => a.provider).sort(), ['cline', 'junie', 'workbuddy'])
    assert.equal(list.find((a) => a.provider === 'junie').expires, 3000)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('keepaliveSummary 计数化：12 好 1 坏不再整家染红，失败号可点名', () => {
  const byAccount = {}
  for (let i = 0; i < 12; i += 1) byAccount[`workbuddy#${i}`] = { provider: 'workbuddy', lastOutcome: 'ok', lastAttemptAt: 100 + i, attempts: 1, renewals: 0 }
  byAccount['workbuddy#bad'] = { provider: 'workbuddy', accountId: '135****2796', lastOutcome: 'failed', lastAttemptAt: 999, attempts: 1, renewals: 0, lastError: 'refused this account (401)' }
  const s = keepaliveSummary({ settings: { enabled: true }, byAccount })
  assert.equal(s.byProvider.workbuddy.total, 13)
  assert.equal(s.byProvider.workbuddy.ok, 12)
  assert.equal(s.byProvider.workbuddy.failed, 1)
  assert.equal(s.byProvider.workbuddy.lastFailedLabel, '135****2796')
  // 最近一次是失败的死号，lastOutcome 兼容字段仍是 failed —— 但计数说明还有 12 个好的。
  assert.equal(s.byProvider.workbuddy.lastOutcome, 'failed')
})

test('keepaliveSummary 未执行账号也预算 nextAt；providerNextDue 取最早', () => {
  const now = 1_000_000_000_000
  const accounts = [
    { key: 'minimax-code#a', provider: 'minimax-code', expires: now + 2 * HOUR },
    { key: 'minimax-code#b', provider: 'minimax-code', expires: now + 3 * HOUR },
  ]
  const budget = providerNextDue(accounts, { byAccount: {} }, { jitterSec: 0 }, now)
  assert.equal(budget, now + 2 * HOUR - 11 * MIN) // 取更早那个，lead 10 + safety 1
  const s = keepaliveSummary({ settings: { enabled: true }, byAccount: {} }, accounts)
  assert.equal(s.byProvider['minimax-code'].total, 2) // 未执行过，但知道有 2 个号
  assert.ok(s.byProvider['minimax-code'].nextAt > now)
  assert.equal(s.byProvider['minimax-code'].lastAt, 0) // 没跑过，页面据此显示「尚未保活」
})

test('keepaliveTick 关闭时跳过', async () => {
  const { dir, file } = tmpFile()
  writeKeepaliveState({ settings: { enabled: false }, byAccount: {}, events: [] }, file)
  try {
    const r = await keepaliveTick({ now: Date.now(), accounts: [], file })
    assert.equal(r.skipped, 'disabled')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('keepaliveTick 收到 pendingKeepaliveToggle 关闭后落盘并跳过', async () => {
  const { dir, file } = tmpFile()
  writeKeepaliveState({ settings: { enabled: true }, byAccount: {}, events: [] }, file)
  try {
    const r = await keepaliveTick({ now: Date.now(), accounts: [], file, options: { pendingKeepaliveToggle: { at: 5, enabled: false } } })
    assert.equal(r.skipped, 'disabled')
    assert.equal(readKeepaliveState(file).settings.enabled, false)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('keepaliveTick 手动触发只发选中 provider，且同一 at 不重复', async () => {
  const { dir, file } = tmpFile()
  const now = 1_000_000_000_000
  writeKeepaliveState({ settings: { enabled: true, jitterSec: 0, maxPerCycle: 5 }, byAccount: {}, events: [] }, file)
  const accounts = [
    { key: 'trae-cn#a', provider: 'trae-cn', expires: now + 30 * HOUR },
    { key: 'qoder-cn#b', provider: 'qoder-cn', expires: now + 30 * HOUR },
  ]
  const calls = []
  const fetchStub = async (url, opts) => {
    calls.push(JSON.parse(opts.body).model)
    return { ok: true, status: 200, headers: { get: () => 'renewed' }, text: async () => '{}' }
  }
  try {
    const r1 = await keepaliveTick({ now, fetchImpl: fetchStub, file, accounts, options: { pendingProviderKeepalive: { at: 111, provider: 'trae-cn' } } })
    assert.equal(r1.attempted.length, 1)
    assert.equal(r1.attempted[0].provider, 'trae-cn')
    const r2 = await keepaliveTick({ now, fetchImpl: fetchStub, file, accounts, options: { pendingProviderKeepalive: { at: 111, provider: 'trae-cn' } } })
    assert.equal(r2.attempted.length, 0) // 同一 at 已消费，且 nextDueAt 已前移
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
