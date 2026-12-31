// writeView 刷新闸门：页面等的是「新快照 generatedAt ≥ 点刷新那一刻」，
// 闸门必须拿 generatedAt 比较 —— 拿文件 mtime 会把「快照正写到一半时点的刷新」误判成已是最新，
// 页面就一直卡在「等新快照」。这里锁住两条：refreshAt 比旧 generatedAt 新必重写；否则 60 秒闸门仍生效。
//
// 作者：sunnychen
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, statSync, rmSync } from 'node:fs'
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

test('refreshAt 比旧快照 generatedAt 新 → 即使文件刚写过也要重写（页面在等新快照）', async () => {
  const file = seedSnapshot()
  const before = statSync(file).mtimeMs
  await writeView({ refreshAt: Date.now() }, file)
  const after = readView(file)
  assert.notEqual(after.generatedAt, OLD, '应重写并刷新 generatedAt')
  assert.ok(Date.parse(after.generatedAt) > 0)
  // 内容里确实写入了新时间戳（文件被替换）
  assert.ok(readFileSync(file, 'utf8').includes(after.generatedAt))
  assert.ok(statSync(file).mtimeMs >= before)
})

test('refreshAt 不比 generatedAt 新 → 60 秒内直接跳过，不重写', async () => {
  const file = seedSnapshot()
  await writeView({ refreshAt: Date.parse(OLD) - 1000 }, file)
  const after = readView(file)
  assert.equal(after.generatedAt, OLD, '不该被重写')
})

test('刚刷新完的同一 refreshAt 再来一次 → 不再重写（防重载循环）', async () => {
  const file = seedSnapshot()
  const stamp = Date.now()
  await writeView({ refreshAt: stamp }, file)
  const first = readView(file).generatedAt
  assert.notEqual(first, OLD)
  await writeView({ refreshAt: stamp }, file)
  assert.equal(readView(file).generatedAt, first, '同一个 refreshAt 不应重复生成')
})
