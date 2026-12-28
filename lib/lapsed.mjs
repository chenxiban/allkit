// magpie 把被厂商拒绝的登录记在 logins.json 的 lapsed 字段里（agent `plugin:<provider>`，
// home 是账号键）。Allkit 的账号列表来自 plugin-auth.json —— 掉线的账号条目不会消失，
// 所以「需重新登录」只能从 logins.json 看。
//
// 时间：logins.json 的 lapsed 只有一句文案、没有时间。真正掉线的时刻有别的来源：
//   · WorkBuddy：社区插件把被拒的登录记进自己的状态文件 sites.<id>.invalid，
//     键是 sha256(access+"\n"+refresh)，值里带 at（毫秒）——那是厂商拒绝的那一刻。
//   · 其它 provider：社区插件没有这样的状态文件，只能退回到 Allkit 第一次看见它掉线的时间。
// 两者都拿不到时留 0，页面显示「时间未知」，不编一个。
//
// 作者：sunnychen
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, mkdirSync, renameSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { CONFIG_DIR } from './pools.mjs'

export const LOGINS_FILE = join(CONFIG_DIR, 'logins.json')
// 社区插件的状态目录（workbuddy-auth 等）：<config>/../data/<plugin>/state.json
export const PLUGIN_DATA_DIR = join(CONFIG_DIR, '..', 'data')
// logins.json 的 lapsed 没有时间：Allkit 第一次看见它掉线的毫秒记在这里。
export const LAPSED_STATE = join(CONFIG_DIR, 'allkit-lapsed.json')

function readJson(file, fallback) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    return fallback
  }
}

// signInKey 与社区插件的一致：sha256("sign-in\n" + uid + "\n" + enterpriseId)。
export function signInKey(uid, enterpriseId = '') {
  if (!uid) return ''
  return createHash('sha256').update(`sign-in\n${uid}\n${enterpriseId ?? ''}`).digest('hex')
}

// 社区插件状态文件里记的「厂商拒绝的那一刻」：sites.<site>.invalid[key].at。
// 只认 workbuddy（它的插件写了这个状态文件）；其它 provider 的插件没有，返回空 Map。
export function pluginInvalidAt({ dataDir = PLUGIN_DATA_DIR, site = 'workbuddy' } = {}) {
  const out = new Map()
  const file = join(dataDir, 'opencode-workbuddy-auth', 'state.json')
  if (!existsSync(file)) return out
  const state = readJson(file, null)
  const invalid = state?.sites?.[site]?.invalid
  if (!invalid || typeof invalid !== 'object') return out
  for (const [key, rec] of Object.entries(invalid)) {
    const at = Number(rec?.at) || 0
    if (at > 0) out.set(key, at)
  }
  return out
}

// 返回 Map<账号键, { text, at }>：text 是 magpie 的 lapsed 文案；
// at 是掉线时刻（毫秒）：优先社区插件记的厂商拒绝时刻，没有就取 Allkit 第一次看见的时刻。
export function lapsedOf({
  now = Date.now(),
  loginsFile = LOGINS_FILE,
  stateFile = LAPSED_STATE,
  authFile,
  invalidAt,
  dataDir = PLUGIN_DATA_DIR,
} = {}) {
  const list = readJson(loginsFile, [])
  const seen = new Map()
  // 账号键 → 供应商里是否启用。
  // logins.json 里 On 是 omitempty：用户关掉的账号落盘时 on 键整个消失，
  // 所以「键缺失」= on=false（被关掉了）。没在 logins.json 里登记过的账号
  // 不算被关掉（查不到 ≠ 关闭）。
  const enabled = new Map()
  for (const l of Array.isArray(list) ? list : []) {
    if (!l?.home) continue
    const key = String(l.home)
    enabled.set(key, l.on === true)
    if (l.lapsed) seen.set(key, String(l.lapsed))
  }
  const state = readJson(stateFile, {})
  const byKey = state && typeof state.byKey === 'object' && state.byKey ? { ...state.byKey } : {}
  let changed = false
  for (const key of Object.keys(byKey)) {
    if (!seen.has(key)) {
      delete byKey[key]
      changed = true
    }
  }
  // 账号键 → 掉线时刻：社区插件记的厂商拒绝时刻（按签到键对号）。
  const refusedAt = new Map()
  const invalid = invalidAt ?? pluginInvalidAt({ dataDir })
  if (invalid.size && authFile) {
    const store = readJson(authFile, {})
    const accounts = store?.accounts && typeof store.accounts === 'object' ? store.accounts : store
    for (const [key, raw] of Object.entries(accounts ?? {})) {
      const a = raw?.auth ?? raw
      if (!a?.uid) continue
      const at = invalid.get(signInKey(a.uid, a.enterpriseId))
      if (at) refusedAt.set(key, at)
    }
  }
  const out = new Map()
  for (const [key, text] of seen) {
    if (!byKey[key] || !Number(byKey[key].at)) {
      byKey[key] = { at: now }
      changed = true
    }
    const at = refusedAt.get(key) || Number(byKey[key].at)
    out.set(key, { text, at })
  }
  if (changed) {
    try {
      mkdirSync(dirname(stateFile), { recursive: true })
      const tmp = `${stateFile}.tmp`
      writeFileSync(tmp, JSON.stringify({ byKey }, null, 2), 'utf8')
      renameSync(tmp, stateFile)
    } catch {
      /* 写不了状态不影响这次快照显示 */
    }
  }
  return { lapsed: out, enabled }
}

// 北京时间的 "YYYY-MM-DD HH:MM:SS"（页面上的时间一律按北京时间，和签到口径一致）。
export function beijingDateTime(ms) {
  const n = Number(ms)
  if (!Number.isFinite(n) || n <= 0) return ''
  const d = new Date(n + 8 * 3600e3)
  const p = (x) => String(x).padStart(2, '0')
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}`
}
