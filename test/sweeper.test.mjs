// 常驻巡检的单测：验证插件在「没人用网关」时也会自己按点跑。
//
// 为什么单独一张：2026-12-17 线上 12 个 WorkBuddy 号集体掉号，根因之一是保活
// 只挂在 chat.headers 钩子上——夜里没请求就完全停摆。这条测试钉住「定时器存在
// 且真的会调 tickLater」这个事实，避免以后重构时又被悄悄删掉。
//
// 作者：sunnychen
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const SRC = readFileSync(join(ROOT, 'index.mjs'), 'utf8')

test('index.mjs 里有常驻定时器，且不是只在 chat 钩子里跑', () => {
  assert.match(SRC, /const KEEPALIVE_SWEEP_MS\s*=/, '必须有巡检间隔常量')
  assert.match(SRC, /setInterval\(/, '必须真的起 setInterval')
  assert.match(SRC, /sweepTimer\.unref\?\.\(\)/, '必须 unref，否则会吊住宿主进程退出')
})

test('巡检走 tickLater 整条链，不是只跑保活', () => {
  // 签到 / 旅行 / 保活三个 tick 都在 tickLater 里；巡检复用同一条链，
  // 这样 autoCheckin / autoTravel 在无人用网关时也不会停摆。
  const sweeper = SRC.slice(SRC.indexOf('function startSweeper'), SRC.indexOf('// 保活一步'))
  assert.match(sweeper, /tickLater\(options, 'sweep'\)/, '巡检必须调用 tickLater')
  const tickLater = SRC.slice(SRC.indexOf('function tickLater'), SRC.indexOf('// ---- 账号键搬家'))
  assert.match(tickLater, /checkinTick/, 'tickLater 必须跑签到')
  assert.match(tickLater, /travelTick/, 'tickLater 必须跑旅行')
  assert.match(tickLater, /keepaliveStep/, 'tickLater 必须跑保活')
})

test('startSweeper 在 backgroundInit 里被调用', () => {
  const init = SRC.slice(SRC.indexOf('const backgroundInit'), SRC.indexOf('if (process.env.ALLKIT_LOAD_SYNC'))
  assert.match(init, /startSweeper\(opts\)/, '插件加载后必须起巡检')
})

test('巡检间隔不超过 1 小时，保证每天至少跑一次', () => {
  const m = SRC.match(/const KEEPALIVE_SWEEP_MS\s*=\s*([0-9_]+)\s*\*\s*([0-9_]+)/)
  assert.ok(m, '间隔必须写成数字乘法，方便这里解析')
  const ms = Number(m[1].replace(/_/g, '')) * Number(m[2].replace(/_/g, ''))
  assert.ok(ms > 0 && ms <= 60 * 60_000, `巡检间隔 ${ms}ms 必须 ≤ 1 小时`)
})
