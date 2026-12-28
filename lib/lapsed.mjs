// magpie 把被厂商拒绝的登录记在 logins.json 的 lapsed 字段里（agent `plugin:<provider>`，
// home 是账号键）。Allkit 的账号列表来自 plugin-auth.json —— 掉线的账号条目不会消失，
// 所以「需重新登录」只能从 logins.json 看。
//
// 作者：sunnychen
import { readFileSync, writeFileSync, mkdirSync, renameSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { CONFIG_DIR } from './pools.mjs'

export const LOGINS_FILE = join(CONFIG_DIR, 'logins.json')
// logins.json 的 lapsed 只有一句话、没有时间：第一次看见它掉线的毫秒记在这里。
export const LAPSED_STATE = join(CONFIG_DIR, 'allkit-lapsed.json')

function readJson(file, fallback) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    return fallback
  }
}

// 返回 Map<账号键, { text, at }>：text 是 magpie 的 lapsed 文案，at 是 Allkit 第一次看见它的毫秒。
export function lapsedOf({ now = Date.now(), loginsFile = LOGINS_FILE, stateFile = LAPSED_STATE } = {}) {
  const list = readJson(loginsFile, [])
  const seen = new Map()
  for (const l of Array.isArray(list) ? list : []) {
    if (l?.home && l.lapsed) seen.set(String(l.home), String(l.lapsed))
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
  const out = new Map()
  for (const [key, text] of seen) {
    if (!byKey[key] || !Number(byKey[key].at)) {
      byKey[key] = { at: now }
      changed = true
    }
    out.set(key, { text, at: Number(byKey[key].at) })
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
  return out
}

// 北京时间的 "YYYY-MM-DD HH:MM:SS"（页面上的时间一律按北京时间，和签到口径一致）。
export function beijingDateTime(ms) {
  const n = Number(ms)
  if (!Number.isFinite(n) || n <= 0) return ''
  const d = new Date(n + 8 * 3600e3)
  const p = (x) => String(x).padStart(2, '0')
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}`
}
