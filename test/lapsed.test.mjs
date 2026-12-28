import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const dir = mkdtempSync(join(tmpdir(), 'allkit-lapsed-'))
process.env.MAGPIE_CONFIG_DIR = dir
const { lapsedOf, beijingDateTime } = await import('../lib/lapsed.mjs')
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
  { agent: 'plugin:minimax-code', home: 'minimax-code#aaa', lapsed: "mm-a's MiniMax Code sign-in has expired — sign in again" },
  { agent: 'plugin:minimax-code', home: 'minimax-code#bbb' },
]))

test('lapsedOf 读 logins.json 的 lapsed，第一次看见的时间落盘且不再变', () => {
  const first = lapsedOf({ now: 1000 })
  assert.equal(first.get('minimax-code#aaa').text, "mm-a's MiniMax Code sign-in has expired — sign in again")
  assert.equal(first.get('minimax-code#aaa').at, 1000)
  assert.equal(first.has('minimax-code#bbb'), false)
  const again = lapsedOf({ now: 5000 })
  assert.equal(again.get('minimax-code#aaa').at, 1000)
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
    { agent: 'plugin:trae-cn', home: 'trae-cn', lapsed: "trae-a's Trae CN sign-in has expired — sign in again" },
  ]))
  const after = buildExtra('trae-cn')
  assert.equal(after.accounts[0].lapsed.length > 0, true)
  assert.equal(after.stats.usable, 0)
})

test('lapsed 消失后状态里的记录一并删掉', () => {
  writeFileSync(loginsFile, JSON.stringify([]))
  const gone = lapsedOf({ now: 9000 })
  assert.equal(gone.size, 0)
  assert.equal(existsSync(stateFile), true)
  assert.deepEqual(JSON.parse(readFileSync(stateFile, 'utf8')).byKey, {})
})

test('beijingDateTime 输出 YYYY-MM-DD HH:MM:SS（北京时间）', () => {
  assert.equal(beijingDateTime(Date.UTC(2026, 11, 28, 7, 4, 20)), '2026-12-28 15:04:20')
  assert.equal(beijingDateTime(0), '')
})
