// MiniMax Code 的数据与手动签到。挂在快照的 providers['minimax-code'] 上，
// 供聚合页在 MiniMax tab 下渲染。数据只读 magpie 已抓的官方文件，不联网。
//
// 作者：sunnychen
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { CONFIG_DIR, AUTH_FILE } from './pools.mjs'
import { readAuth } from './store.mjs'
import { transferSummary } from './minimax-transfer.mjs'

export const MM_MANUAL_FILE = join(CONFIG_DIR, 'allkit-minimax-checkin.json')
const QUOTAS = join(CONFIG_DIR, 'quotas.json')
const CREDITS = join(CONFIG_DIR, 'credits-daily.json')
const CHECKIN = join(CONFIG_DIR, 'plugin-checkin.json')

const num = (v) => {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}
const round2 = (n) => Math.round(num(n) * 100) / 100
const parseBalance = (s) => {
  if (typeof s === 'number') return s
  const m = String(s ?? '').match(/-?\d+(?:\.\d+)?/)
  return m ? Number(m[0]) : 0
}
function readJson(f, d) {
  try {
    return JSON.parse(readFileSync(f, 'utf8'))
  } catch {
    return d
  }
}
function todayKey() {
  const d = new Date(Date.now() + 8 * 3600e3)
  return d.toISOString().slice(0, 10)
}

function quotaIndex() {
  const raw = readJson(QUOTAS, {})
  const out = {}
  for (const [k, v] of Object.entries(raw)) {
    if (!String(k).startsWith('minimax-code/')) continue
    const q = v?.quota ?? {}
    const w = (q.windows ?? [])[0] ?? {}
    const rec = { limit: num(w.limit), balance: parseBalance(q.balance) || Math.max(0, num(w.limit) - num(w.used)), plan: String(q.plan ?? '') }
    const ids = [String(q.user ?? '').toLowerCase(), String(k.split('/').slice(1).join('/')).toLowerCase()].filter(Boolean)
    for (const id of ids) out[id] = { ...rec }
  }
  return out
}
function creditsIndex() {
  const raw = readJson(CREDITS, {})
  const out = {}
  for (const [k, v] of Object.entries(raw)) {
    const p = String(k).split('|')
    if (p[0] !== 'minimax-code') continue
    out[String(p[1] ?? '').toLowerCase()] = { used: num(v?.last?.used), total: num(v?.last?.total), days: v?.days ?? {} }
  }
  return out
}
function checkinIndex() {
  const raw = readJson(CHECKIN, {})
  const out = {}
  for (const [k, v] of Object.entries(raw)) {
    const i = k.indexOf('|')
    if (i === -1) continue
    if (k.slice(0, i) !== 'minimax-code') continue
    out[k.slice(i + 1)] = { day: String(v?.day ?? ''), outcome: String(v?.outcome ?? ''), credit: num(v?.credit), streak: num(v?.streak) }
  }
  return out
}

export function buildMinimax() {
  const { store } = readAuth(AUTH_FILE)
  const q = quotaIndex()
  const c = creditsIndex()
  const ck = checkinIndex()
  const manualRaw = readJson(MM_MANUAL_FILE, { byKey: {} })
  const manual = manualRaw.byKey ?? {}
  const today = todayKey()

  const accounts = []
  for (const [key, val] of Object.entries(store)) {
    if (!String(key).startsWith('minimax-code')) continue
    const auth = val?.auth ?? val
    const accountId = String(auth?.accountId ?? auth?.uid ?? '')
    const uid = String(auth?.uid ?? '')
    const cands = [...new Set([accountId.toLowerCase(), uid.toLowerCase()].filter(Boolean))]
    let qq = {}
    let cc = {}
    for (const id of cands) {
      if (!qq.limit && q[id]) qq = q[id]
      if (!cc.total && c[id]) cc = c[id]
    }
    const limit = num(qq.limit) || num(cc.total)
    const usedAbs = num(cc.used)
    const remaining = num(qq.balance) || Math.max(0, limit - usedAbs)
    const usedPct = limit > 0 ? Math.min(100, round2((usedAbs / limit) * 100)) : 0
    const todayUsed = num(cc.days?.[today])

    const m = ck[key] || null
    const man = manual[key] || null
    const todayRec = (m && m.day === today ? m : null) || (man && man.day === today ? man : null)
    const any = todayRec || m || man || null
    const isToday = Boolean(todayRec)

    accounts.push({
      key,
      uid,
      accountId,
      // MiniMax 的 auth.expires 是短命访问令牌（mmoat_）的到期，几小时一换，靠 refresh token 自动续期，
      // 不代表登录有效期；故不计入登录天数（expires 置 0），改由 autoRenew 展示，tokenExpires 仅留作诊断。
      expires: 0,
      autoRenew: Boolean(auth?.refresh),
      tokenExpires: num(auth?.expires),
      plan: qq.plan || '',
      limit: round2(limit),
      used: round2(usedAbs),
      usedPct,
      remaining: round2(remaining),
      todayUsed: round2(todayUsed),
      todayEarned: isToday && any.outcome === 'claimed' ? round2(any.credit) : 0,
      checkin: any ? { day: any.day, outcome: any.outcome, credit: num(any.credit), streak: num(any.streak), isToday } : null,
    })
  }

  const claimed = accounts.filter((a) => a.checkin?.isToday && a.checkin.outcome === 'claimed')
  const stats = {
    total: accounts.length,
    claimedToday: claimed.length,
    totalLimit: round2(accounts.reduce((s, a) => s + a.limit, 0)),
    totalRemaining: round2(accounts.reduce((s, a) => s + a.remaining, 0)),
    todayEarned: round2(accounts.reduce((s, a) => s + a.todayEarned, 0)),
    todayUsed: round2(accounts.reduce((s, a) => s + a.todayUsed, 0)),
    maxStreak: accounts.reduce((m, a) => Math.max(m, a.checkin?.streak || 0), 0),
  }
  // 可用：有 refresh token 即视为自动续期可用；其余按访问令牌是否过期判定。
  // 最近到期：跳过会自动续期的账号，避免把几小时的访问令牌当成登录到期。
  const now = Date.now()
  stats.usable = accounts.filter((a) => a.autoRenew || !a.tokenExpires || a.tokenExpires > now).length
  let nearest = null
  for (const a of accounts) {
    if (a.autoRenew) continue
    if (a.tokenExpires > now && (!nearest || a.tokenExpires < nearest.at)) {
      nearest = { at: a.tokenExpires, accountId: a.accountId || a.uid, remaining: a.remaining }
    }
  }
  stats.nearestExpiry = nearest
  return { id: 'minimax-code', label: 'MiniMax Code', manual: true, generatedAt: new Date().toISOString(), accounts, stats, transfer: transferSummary() }
}

export { todayKey }
