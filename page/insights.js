// 体检摘要、用量趋势、批量操作。
//
// 数据全部来自插件写下的快照 page/data.js：页面在沙盒里没有网络，也读不到账号。
// 摘要、异常账号、趋势是插件算好的，这里只负责画；
// 只有「批量动作」会把意图写进 magpie.options，由宿主在下次加载时执行。
//
// 作者：sunnychen
;(function () {
  if (typeof document === 'undefined') return
  const V = globalThis.ALLKIT
  const mp = globalThis.magpie
  const SVG_NS = 'http://www.w3.org/2000/svg'
  const DAY = 86400e3
  // 趋势窗口：7 天看近期，30 天看整月。纯页面状态，不落 options。
  let trendRange = 7

  const el = (tag, cls, text) => {
    const n = document.createElement(tag)
    if (cls) n.className = cls
    if (text != null) n.textContent = String(text)
    return n
  }
  const num = (n) => (n == null ? '—' : Number(n).toLocaleString('zh-CN', { maximumFractionDigits: 2 }))
  const svg = (tag, attrs) => {
    const n = document.createElementNS(SVG_NS, tag)
    for (const [k, v] of Object.entries(attrs || {})) n.setAttribute(k, String(v))
    return n
  }
  // 写 options：页面拿不到写权限时安静失败，由调用方改文案提示。
  const saveOpts = async (patch) => {
    const opts = (await mp.options.get()) || {}
    await mp.options.set({ ...opts, ...patch })
  }

  // ---- 体检摘要 -----------------------------------------------------------

  function paintDigest() {
    const host = document.getElementById('digest')
    if (!host) return
    host.replaceChildren()
    const dg = V?.digest ?? {}
    const health = V?.health ?? { abnormal: 0, items: [] }
    const alerts = V?.alerts ?? []

    const line = el('div', 'digest-line')
    line.append(el('span', 'digest-text', dg.text || '插件还没写快照，刷新一次就会显示今天的情况'))
    if (health.abnormal > 0) line.append(el('span', 'digest-badge', `${health.abnormal} 个要处理`))
    host.append(line)

    const rows = []
    for (const it of health.items ?? []) rows.push({ name: it.label || it.key, reason: it.reason })
    for (const a of alerts ?? []) rows.push({ name: a.label || a.key, reason: a.text })
    if (rows.length) {
      const list = el('div', 'digest-items')
      for (const r of rows.slice(0, 6)) {
        const item = el('div', 'digest-item')
        item.append(el('span', 'digest-item-name', r.name), el('span', 'digest-item-reason', r.reason))
        list.append(item)
      }
      host.append(list)
    }
  }

  // 账号数旁边的红点：只在真有异常账号时出现
  function paintHealthDot() {
    const dot = document.getElementById('health-dot')
    if (!dot) return
    const n = Number(V?.health?.abnormal) || 0
    dot.hidden = n === 0
    dot.textContent = String(n)
    dot.title = `${n} 个账号需要处理`
  }

  // ---- 用量趋势 -----------------------------------------------------------

  function trendChart(days) {
    const W = 320
    const H = 110
    const pad = 6
    const max = Math.max(...days.map((d) => Number(d.used) || 0), 1)
    const at = (d) => Date.parse(`${d.date}T00:00:00Z`)
    const first = at(days[0])
    const last = at(days[days.length - 1])
    const span = Math.max(1, last - first)
    const x = (d) => pad + ((at(d) - first) / span) * (W - pad * 2)
    const y = (u) => H - pad - ((Number(u) || 0) / max) * (H - pad * 2)

    // 缺日的区间要断开：缺口是没数据，不是消耗为 0，连成直线会骗人
    const segs = []
    let seg = []
    days.forEach((p, i) => {
      if (i > 0 && at(p) - at(days[i - 1]) > DAY * 1.5) {
        segs.push(seg)
        seg = []
      }
      seg.push(p)
    })
    segs.push(seg)

    const box = svg('svg', {
      viewBox: `0 0 ${W} ${H}`,
      class: 'trend-chart',
      preserveAspectRatio: 'none',
      role: 'img',
    })
    box.setAttribute('aria-label', `近 ${days.length} 天消耗折线，最高 ${num(max)}`)
    const line = svg('path', { fill: 'none', stroke: 'var(--accent)', 'stroke-width': '1.5', 'vector-effect': 'non-scaling-stroke' })
    const area = svg('path', { fill: 'var(--accent)', 'fill-opacity': '0.12', stroke: 'none' })
    for (const s of segs) {
      if (!s.length) continue
      const d = s.map((p, i) => `${i === 0 ? 'M' : 'L'} ${x(p).toFixed(2)} ${y(p.used).toFixed(2)}`).join(' ')
      line.setAttribute('d', `${line.getAttribute('d') || ''} ${d}`.trim())
      const close = `L ${x(s[s.length - 1]).toFixed(2)} ${H - pad} L ${x(s[0]).toFixed(2)} ${H - pad} Z`
      area.setAttribute('d', `${area.getAttribute('d') || ''} ${d} ${close}`.trim())
    }
    box.append(area, line)
    const lastPoint = days[days.length - 1]
    box.append(svg('circle', { cx: x(lastPoint).toFixed(2), cy: y(lastPoint.used).toFixed(2), r: '2.5', fill: 'var(--accent)' }))
    return box
  }

  function paintTrend() {
    const host = document.getElementById('trend')
    if (!host) return
    host.replaceChildren()
    const usage = V?.usage ?? { days: [], burnPerDay7: 0, daysLeft: null }

    const head = el('div', 'trend-head')
    head.append(el('span', 'trend-title', '用量趋势'))
    const range = el('div', 'trend-range')
    for (const r of [7, 30]) {
      const b = el('button', `trend-btn${trendRange === r ? ' on' : ''}`, r === 7 ? '7 天' : '30 天')
      b.type = 'button'
      b.onclick = () => {
        trendRange = r
        paintTrend()
      }
      range.append(b)
    }
    head.append(range)
    host.append(head)

    const burn = Number(usage.burnPerDay7) || 0
    const left = usage.daysLeft
    const stats = el('div', 'trend-stats')
    stats.append(el('span', 'trend-stat', burn > 0 ? `近 7 天日均 ${num(burn)}` : '还没有消耗记录'))
    stats.append(el('span', 'trend-stat', left != null && left >= 0 ? `按这个速度还能用 ${left} 天` : '算不出还能用多久'))
    host.append(stats)

    const days = (usage.days ?? []).slice(-trendRange)
    if (!days.length) {
      host.append(el('p', 'muted', '插件记录到用量之后，这里会画每日消耗'))
      return
    }
    host.append(trendChart(days))
    const axis = el('div', 'trend-axis')
    axis.append(el('span', null, days[0].date.slice(5)), el('span', null, days[days.length - 1].date.slice(5)))
    host.append(axis)
  }

  // ---- 批量操作 -----------------------------------------------------------

  // 两步确认：第一次点把文案换成「确认执行」，三秒内再点才真提交。
  // 页面沙盒里没有 window.confirm，所以用按钮自身的状态当确认。
  function confirmButton(host, label, patch, hint) {
    const btn = el('button', 'btn ghost batch-btn', label)
    btn.type = 'button'
    let armed = false
    let timer = null
    btn.onclick = async () => {
      if (!armed) {
        armed = true
        btn.textContent = '确认执行'
        btn.classList.add('confirm')
        timer = setTimeout(() => {
          armed = false
          btn.textContent = label
          btn.classList.remove('confirm')
        }, 3000)
        return
      }
      clearTimeout(timer)
      btn.disabled = true
      btn.textContent = '已提交…'
      const hintEl = host.querySelector('.batch-hint')
      if (hintEl) hintEl.textContent = '已提交，宿主重载后执行…'
      try {
        await saveOpts(patch())
        setTimeout(() => location.reload(), 6000)
      } catch {
        btn.disabled = false
        btn.textContent = label
        btn.classList.remove('confirm')
        if (hintEl) hintEl.textContent = '提交失败（页面没有写权限）'
      }
    }
    btn.title = hint || ''
    return btn
  }

  function paintBatch() {
    const host = document.getElementById('batch')
    if (!host) return
    host.replaceChildren()
    const rows = V?.accounts ?? []
    if (!rows.length) {
      host.hidden = true
      return
    }
    host.hidden = false
    const items = [
      { label: '全部签到', patch: () => ({ pendingCheckin: { at: Date.now() } }), hint: '对所有 WorkBuddy 账号跑一轮强制签到' },
      { label: '全部旅行', patch: () => ({ pendingTravel: { at: Date.now() } }), hint: '猫猫旅行推进一步' },
      { label: '全部保活', patch: () => ({ pendingProviderKeepalive: { at: Date.now(), all: true } }), hint: '每个可续期的账号发 1 次续期请求' },
    ]
    // Trae / Qoder 的账号不在顶层 accounts 里，在 providers 各自的面板下
    for (const p of ['trae-cn', 'qoder-cn']) {
      const pa = V?.providers?.[p]?.accounts ?? []
      if (pa.length) {
        items.push({
          label: `${p === 'trae-cn' ? 'Trae' : 'Qoder'} 全部签到`,
          patch: () => ({ pendingProviderCheckin: { at: Date.now(), provider: p } }),
          hint: '手动领该 provider 的每日积分',
        })
      }
    }
    for (const it of items) host.append(confirmButton(host, it.label, it.patch, it.hint))
    host.append(el('span', 'batch-hint', '批量动作要连点两次确认'))
  }

  function boot() {
    try {
      Promise.resolve(mp?.ready).then(() => {
        paintDigest()
        paintHealthDot()
        paintTrend()
        paintBatch()
      }).catch(() => {})
    } catch {
      /* 沙盒外直接渲染 */
    }
  }

  boot()
})()
