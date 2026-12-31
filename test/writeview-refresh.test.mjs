// writeView 刷新闸门：页面等的是「新快照的 ALLKIT.refreshAt === 我点刷新时写进去的 stamp」。
// 判断「这次刷新处理过没有」用快照里回显的 refreshAt 原值，不跨时钟比时间
// （浏览器 Date.now() 和服务器 generatedAt 差一两秒就永远等不到），也不拿 mtime。
//
// 作者：sunnychen
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const HOME = mkdtempSync(join(tmpdir(), 'allkit-writeview-'))
const CFG = join(HOME, '.config', 'magpie')
mkdirSync(CFG, { recursive: true })
process.env.MAGPIE_CONFIG_DIR = CFG
// 空账号表：viewOf 各步（账号额度 / 旅行 / 其它 provider）都无事可做，不触网
writeFileSync(join(CFG, 'plugin-auth.json'), JSON.stringify({ accounts: {} }))
writeFileSync(join(CFG, 'logins.json'), JSON.stringify([]))

const { writeView, readView } = await import('../lib/view.mjs')

test.after(() => rmSync(HOME, { recursive: true, force: true }))

const OLD = '2026-01-01T00:00:00.000Z'
let seq = 0

function seedSnapshot() {
  const file = join(HOME, `data-${++seq}.js`)
  writeFileSync(file, `/* 旧快照 */\nglobalThis.ALLKIT = ${JSON.stringify({ generatedAt: OLD })};\n`)
  return file
}

test('新的 refreshAt（旧快照没回显过）→ 即使文件刚写过也要重写，并回显 refreshAt', async () => {
  const file = seedSnapshot()
  const stamp = Date.now() + 99999 // 故意和服务器时钟差很远也行：比的是回显值
  await writeView({ refreshAt: stamp }, file)
  const after = readView(file)
  assert.notEqual(after.generatedAt, OLD, '应重写并刷新 generatedAt')
  assert.equal(after.refreshAt, stamp, '快照要回显这次处理的 refreshAt')
  assert.ok(readFileSync(file, 'utf8').includes(after.generatedAt))
})

test('没有 refreshAt → 60 秒内直接跳过，不重写', async () => {
  const file = seedSnapshot()
  await writeView({}, file)
  const after = readView(file)
  assert.equal(after.generatedAt, OLD, '不该被重写')
})

test('同一个 refreshAt 处理过之后再来 → 不再重写（防重载循环）', async () => {
  const file = seedSnapshot()
  const stamp = Date.now()
  await writeView({ refreshAt: stamp }, file)
  const first = readView(file)
  assert.equal(first.refreshAt, stamp)
  await writeView({ refreshAt: stamp }, file)
  assert.equal(readView(file).generatedAt, first.generatedAt, '同一个 refreshAt 不应重复生成')
})

test('新的 refreshAt 比回显的大 → 又该重写', async () => {
  const file = seedSnapshot()
  const s1 = 1000
  await writeView({ refreshAt: s1 }, file)
  assert.equal(readView(file).refreshAt, s1)
  const s2 = 2000
  await writeView({ refreshAt: s2 }, file)
  assert.equal(readView(file).refreshAt, s2)
})
