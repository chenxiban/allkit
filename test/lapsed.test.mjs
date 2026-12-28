import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const dir = mkdtempSync(join(tmpdir(), 'allkit-lapsed-'))
process.env.MAGPIE_CONFIG_DIR = dir
const { lapsedOf, beijingDateTime, signInKey } = await import('../lib/lapsed.mjs')
const { buildMinimax } = await import('../lib/minimax.mjs')
const { buildExtra } = await import('../lib/extra-providers.mjs')

const authFile = join(dir, 'plugin-auth.json')
const loginsFile = join(dir, 'logins.json')
const stateFile = join(dir, 'allkit-lapsed.json')
const soon = Date.now() + 3600e3

writeFileSync(authFile, JSON.stringify({
  'minimax-code#aaa': { access: 'A', refresh: 'R', expires: soon, accountId: 'mm-a', uid: 'u1' },
  'minimax-code#bbb': { access: 'B', refresh: 'R', expires: soon, accountId: 'mm-b', uid: 'u2' },
  'trae-cn': { access: 'T', expires: soon, accountId: 'trae-a', uid: 'u3' },
}))
writeFileSync(loginsFile, JSON.stringify([
  { agent: 'plugin:minimax-code', home: 'minimax-code#aaa', on: true, lapsed: "mm-a's MiniMax Code sign-in has expired — sign in again" },
  { agent: 'plugin:minimax-code', home: 'minimax-code#bbb', on: true },
]))

test('lapsedOf 读 logins.json 的 lapsed，第一次看见的时间落盘且不再变', () => {
  const first = lapsedOf({ now: 1000 })
  assert.equal(first.lapsed.get('minimax-code#aaa').text, "mm-a's MiniMax Code sign-in has expired — sign in again")
  assert.equal(first.lapsed.get('minimax-code#aaa').at, 1000)
  assert.equal(first.lapsed.has('minimax-code#bbb'), false)
  const again = lapsedOf({ now: 5000 })
  assert.equal(again.lapsed.get('minimax-code#aaa').at, 1000)
  assert.deepEqual(JSON.parse(readFileSync(stateFile, 'utf8')).byKey['minimax-code#aaa'].at, 1000)
})

test('buildMinimax：lapsed 账号不算可用，autoRenew 关掉', () => {
  const mm = buildMinimax()
  const a = mm.accounts.find((x) => x.key === 'minimax-code#aaa')
  const b = mm.accounts.find((x) => x.key === 'minimax-code#bbb')
  assert.equal(a.lapsed.length > 0, true)
  assert.equal(a.autoRenew, false)
  assert.equal(a.lapsedAt > 0, true)
  assert.equal(b.lapsed, '')
  assert.equal(b.autoRenew, true)
  assert.equal(mm.stats.usable, 1)
  assert.equal(mm.stats.total, 2)
})

test('buildExtra：trae-cn 没 lapsed 不受影响，lapsed 时同样排除', () => {
  const trae = buildExtra('trae-cn')
  assert.equal(trae.stats.usable, 1)
  assert.equal(trae.accounts[0].lapsed, '')
  writeFileSync(loginsFile, JSON.stringify([
    { agent: 'plugin:trae-cn', home: 'trae-cn', on: true, lapsed: "trae-a's Trae CN sign-in has expired — sign in again" },
  ]))
  const after = buildExtra('trae-cn')
  assert.equal(after.accounts[0].lapsed.length > 0, true)
  assert.equal(after.stats.usable, 0)
})

test('lapsed 消失后状态里的记录一并删掉', () => {
  writeFileSync(loginsFile, JSON.stringify([]))
  const gone = lapsedOf({ now: 9000 })
  assert.equal(gone.lapsed.size, 0)
  assert.equal(existsSync(stateFile), true)
  assert.deepEqual(JSON.parse(readFileSync(stateFile, 'utf8')).byKey, {})
})

test('beijingDateTime 输出 YYYY-MM-DD HH:MM:SS（北京时间）', () => {
  assert.equal(beijingDateTime(Date.UTC(2026, 11, 28, 7, 4, 20)), '2026-12-28 15:04:20')
  assert.equal(beijingDateTime(0), '')
})

test('signInKey 与社区插件同口径：sha256("sign-in\\n" + uid + "\\n" + enterpriseId)', () => {
  const want = createHash('sha256').update('sign-in\nu1\n').digest('hex')
  assert.equal(signInKey('u1'), want)
  assert.equal(signInKey(''), '')
})

test('厂商拒绝的时刻优先于「第一次看见」的时刻', () => {
  const refusedAt = 1798441997692
  writeFileSync(loginsFile, JSON.stringify([
    { agent: 'plugin:minimax-code', home: 'minimax-code#aaa', on: true, lapsed: "mm-a's MiniMax Code sign-in has expired — sign in again" },
  ]))
  const { lapsed } = lapsedOf({
    now: 9999999,
    authFile,
    invalidAt: new Map([[signInKey('u1'), refusedAt]]),
  })
  assert.equal(lapsed.get('minimax-code#aaa').at, refusedAt)
})

test('没有厂商拒绝记录时退回「第一次看见」的时刻', () => {
  // 用独立的 state 文件：前面那条已把「第一次看见」的时刻落盘，不会再变。
  const fresh = join(dir, 'allkit-lapsed-fresh.json')
  const { lapsed } = lapsedOf({ now: 4242, authFile, invalidAt: new Map(), stateFile: fresh })
  assert.equal(lapsed.get('minimax-code#aaa').at, 4242)
})

test('供应商里没启用的账号（on=false）不管：不列、不算异常', () => {
  writeFileSync(loginsFile, JSON.stringify([
    { agent: 'plugin:minimax-code', home: 'minimax-code#aaa', on: false, lapsed: "mm-a's MiniMax Code sign-in has expired — sign in again" },
    { agent: 'plugin:minimax-code', home: 'minimax-code#bbb', on: true },
  ]))
  const mm = buildMinimax()
  assert.equal(mm.accounts.find((x) => x.key === 'minimax-code#aaa'), undefined)
  assert.equal(mm.stats.total, 1)
  assert.equal(mm.stats.usable, 1)
})

test('on 键缺失（omitempty 的 false）同样算没启用', () => {
  writeFileSync(loginsFile, JSON.stringify([
    { agent: 'plugin:minimax-code', home: 'minimax-code#aaa', lapsed: "mm-a's MiniMax Code sign-in has expired — sign in again" },
    { agent: 'plugin:minimax-code', home: 'minimax-code#bbb', on: true },
  ]))
  const { enabled } = lapsedOf({ now: 1000 })
  assert.equal(enabled.get('minimax-code#aaa'), false)
  assert.equal(enabled.get('minimax-code#bbb'), true)
})

test('logins.json 里没有的账号（没在供应商页登记）默认算启用', () => {
  // on 只有 false 才落盘成「键缺失」；没登记过的账号不在 logins.json 里，
  // 不能因为查不到就当成被关掉。
  writeFileSync(loginsFile, JSON.stringify([
    { agent: 'plugin:minimax-code', home: 'minimax-code#bbb', on: true },
  ]))
  const { enabled } = lapsedOf({ now: 1000 })
  assert.equal(enabled.has('minimax-code#aaa'), false)
  assert.equal(enabled.get('minimax-code#bbb'), true)
})
