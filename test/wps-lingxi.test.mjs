// WPS 灵犀接入：额度解析（主窗口是带 limit 的「智点」，不是 aside 的「临时积分」）、
// 千分位余额、原生签到账本、keepalive 的模型与 UA。
//
// 作者：sunnychen
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const HOME = mkdtempSync(join(tmpdir(), 'allkit-lingxi-'))
const CFG = join(HOME, '.config', 'magpie')
mkdirSync(CFG, { recursive: true })
process.env.MAGPIE_CONFIG_DIR = CFG

const TODAY = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10)

function scene() {
  writeFileSync(
    join(CFG, 'plugin-auth.json'),
    JSON.stringify({
      accounts: {
        'wps-lingxi': { cookie: 'wps_sid=abc', accountId: 'wps-1004c789', expires: 1829790085588, type: 'oauth' },
        'wps-lingxi#kit8qy': { cookie: 'wps_sid=def', accountId: 'wps-23945ccd', expires: 1829791789344, type: 'oauth' },
      },
    }),
  )
  writeFileSync(
    join(CFG, 'quotas.json'),
    JSON.stringify({
      'wps-lingxi/wps-1004c789': {
        quota: {
          provider: 'wps-lingxi',
          plan: 'WPS 灵犀',
          user: '白夜行～',
          balance: '2,346 智点',
          windows: [
            { name: '临时积分', used: 0, display: '50 智点 · 01-07 到期', text: true, unit: '智点', aside: true },
            { name: '智点', used: 0.1702127659574468, display: '2,346 / 2,350 智点', amount: 4, limit: 2350, unit: '智点', runsOutAt: '2027-01-07T02:57:53Z', runsOut: 50 },
          ],
        },
      },
    }),
  )
  writeFileSync(
    join(CFG, 'plugin-checkin.json'),
    JSON.stringify({
      'wps-lingxi|wps-lingxi': { day: TODAY, outcome: 'claimed', credit: 600, streak: 1 },
    }),
  )
  writeFileSync(join(CFG, 'credits-daily.json'), JSON.stringify({}))
  writeFileSync(join(CFG, 'allkit-provider-checkin.json'), JSON.stringify({ at: Date.now(), byProvider: {} }))
  writeFileSync(join(CFG, 'logins.json'), JSON.stringify([]))
}

scene()

const { buildExtra } = await import('../lib/extra-providers.mjs')
const keepalive = await import('../lib/provider-keepalive.mjs')

test.after(() => rmSync(HOME, { recursive: true, force: true }))

test('WPS 灵犀：取主窗口「智点」（带 limit 的那个），不是 aside 的临时积分', () => {
  const p = buildExtra('wps-lingxi')
  assert.ok(p, '应当能构建 wps-lingxi provider')
  assert.equal(p.label, 'WPS 灵犀')
  assert.equal(p.manual, false, '签到由 magpie 原生负责，不提供手动按钮')
  assert.equal(p.accounts.length, 2)
  const a = p.accounts.find((x) => x.key === 'wps-lingxi')
  assert.equal(a.limit, 2350)
  assert.equal(a.used, 4)
  assert.equal(a.remaining, 2346, '千分位余额 "2,346 智点" 要解析成 2346')
  assert.equal(a.runsOutAt, '2027-01-07T02:57:53Z')
  assert.equal(a.runsOut, 50)
  assert.equal(a.region, 'cn')
})

test('WPS 灵犀：原生签到账本按 provider|账号键 对上号', () => {
  const p = buildExtra('wps-lingxi')
  const a = p.accounts.find((x) => x.key === 'wps-lingxi')
  assert.equal(a.checkin?.outcome, 'claimed')
  assert.equal(a.checkin?.credit, 600)
  assert.equal(a.checkin?.isToday, true)
})

test('WPS 灵犀：keepalive 有它自己的模型 / UA / 提前量', () => {
  assert.equal(keepalive.DEFAULT_USER_AGENTS['wps-lingxi'], 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36')
  assert.equal(keepalive.uaFor('wps-lingxi', {}), 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36')
})

test('WPS 灵犀：账号进了 keepalive 清单', () => {
  const list = keepalive.listKeepaliveAccounts()
  const keys = list.map((x) => x.key)
  assert.ok(keys.includes('wps-lingxi'))
  assert.ok(keys.includes('wps-lingxi#kit8qy'))
})
