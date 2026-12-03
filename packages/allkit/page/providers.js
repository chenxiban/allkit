// provider tab 切换：WorkBuddy 走 allkit(原 wbkit) 的渲染，MiniMax Code 用这里的面板。
// 不改 wbkit 的 WorkBuddy 逻辑；MiniMax 支持卡片/紧凑（默认收起、每行「展开」）与独立导入导出。
//
// 作者：sunnychen
;(function () {
  const V = globalThis.ALLKIT || null
  const mm = V?.providers?.['minimax-code'] || null
  if (!mm) return

  let active = 'workbuddy'
  let mmMode = 'used'
  let wbMode = 'used'
  let mmDensity = 'card'

  const el = (t, c, x) => {
    const n = document.createElement(t)
    if (c) n.className = c
    if (x != null) n.textContent = x
    return n
  }
  const fmtNum = (n) => (n == null ? '暂无' : Number(n).toLocaleString('zh-CN', { maximumFractionDigits: 2 }))
  const fmtDate = (ms) => {
    const n = Number(ms)
    if (!Number.isFinite(n) || n <= 0) return '暂无'
    const d = new Date(n)
    const p = (x) => String(x).padStart(2, '0')
    return `${p(d.getFullYear()).slice(2)}/${p(d.getMonth() + 1)}/${p(d.getDate())}`
  }
  const loginDays = (ms) => {
    const n = Number(ms)
    if (!Number.isFinite(n) || n <= 0) return null
    return Math.ceil((n - Date.now()) / 864e5)
  }
  const OUT = { claimed: ['已签到', 'ok'], done: ['今天已签过', 'ok'], ineligible: ['无资格', 'warn'], inactive: ['未开启', 'warn'], failed: ['失败', 'bad'] }
  const statusOf = (a) => {
    if (!a.checkin) return ['无记录', 'idle']
    const o = OUT[a.checkin.outcome] || [a.checkin.outcome || '未知', 'idle']
    if (!a.checkin.isToday) return [`上次 ${a.checkin.day}`, 'idle']
    return o
  }
  const initial = (a) => {
    const s = String(a.accountId || a.uid || '?').trim()
    const m = s.match(/[A-Za-z]/)
    return m ? m[0].toUpperCase() : s.slice(0, 1) || '?'
  }
  const dot = (cls, title) => {
    const d = el('span', `c-dot ${cls}`)
    d.title = title
    return d
  }
  function secKV(title, pairs) {
    const w = el('div', 'c-sec')
    w.append(el('div', 'c-sec-h', title))
    for (const p of pairs) {
      if (p == null || p === '') continue
      w.append(el('div', 'c-kv', p))
    }
    return w
  }

  function makeTabs() {
    let bar = document.getElementById('ptabs')
    if (bar) return bar
    bar = el('div', 'seg ptabs')
    bar.id = 'ptabs'
    const overview = document.querySelector('.overview')
    if (overview && overview.parentNode) overview.parentNode.insertBefore(bar, overview)
    else document.querySelector('main')?.prepend(bar)
    return bar
  }

  function paintTabs() {
    const bar = makeTabs()
    bar.replaceChildren()
    const items = [
      { id: 'workbuddy', label: `WorkBuddy ${V?.totals?.accounts ?? (V?.accounts?.length || 0)}` },
      { id: 'minimax-code', label: `MiniMax Code ${mm.stats?.total ?? 0}` },
    ]
    for (const it of items) {
      const b = el('button', `seg-btn${it.id === active ? ' on' : ''}`, it.label)
      b.type = 'button'
      b.setAttribute('aria-pressed', it.id === active ? 'true' : 'false')
      b.onclick = () => {
        active = it.id
        render()
      }
      bar.append(b)
    }
  }

  function buildTotalBar(stats, mode, setMode) {
    const limit = Number(stats.totalLimit) || 0
    const remain = Number(stats.totalRemaining) || 0
    const used = Math.max(0, limit - remain)
    const up = limit > 0 ? (used / limit) * 100 : 0
    const rp = limit > 0 ? (remain / limit) * 100 : 0
    const pct = mode === 'remaining' ? rp : up
    const wrap = el('div', 'mm-total')
    const head = el('div', 'mm-total-head')
    head.append(el('span', 'mm-total-label', '总量进度'))
    const seg = el('div', 'seg')
    for (const opt of [['used', '已用'], ['remaining', '剩余']]) {
      const b = el('button', `seg-btn${opt[0] === mode ? ' on' : ''}`, opt[1])
      b.type = 'button'
      b.onclick = () => setMode(opt[0])
      seg.append(b)
    }
    head.append(seg)
    wrap.append(head)
    const bar = el('div', 'mm-bar')
    const fill = el('span', mode === 'remaining' ? 'rem' : null)
    fill.style.width = `${Math.min(pct, 100).toFixed(2)}%`
    bar.append(fill)
    wrap.append(bar)
    const nums = el('div', 'mm-total-nums')
    nums.append(el('b', null, mode === 'used' ? `已用 ${fmtNum(used)} 分` : `剩余 ${fmtNum(remain)} 分`))
    nums.append(el('span', null, `${pct.toFixed(2)}% / 共 ${fmtNum(limit)} 分`))
    wrap.append(nums)
    return wrap
  }

  function detailBlock(a) {
    const d = el('div', 'mm-detail')
    const usage = el('div', 'mm-usage')
    const uh = el('div', 'mm-usage-head')
    uh.append(el('span', null, `已用 ${fmtNum(a.used)} / ${fmtNum(a.limit)}`))
    uh.append(el('b', null, `${a.usedPct ?? 0}%`))
    usage.append(uh)
    const bar = el('div', 'mm-bar')
    const fill = el('span', null)
    fill.style.width = `${Math.min(a.usedPct || 0, 100)}%`
    bar.append(fill)
    usage.append(bar)
    d.append(usage)

    const dl = loginDays(a.expires)
    const leftCls = dl == null ? '' : dl <= 0 ? 'bad' : dl <= 3 ? 'warn' : ''
    const leftText = dl == null ? '登录未知' : dl <= 0 ? '登录已过期' : `登录剩余 ${dl} 天`
    const meta = el('div', 'mm-meta')
    meta.append(el('span', `mm-exp ${leftCls}`.trim(), leftText))
    meta.append(el('span', 'mm-exp', `到期 ${fmtDate(a.expires)}`))
    d.append(meta)

    const line = el('div', 'mm-today')
    line.append(el('span', null, `今日所得 +${fmtNum(a.todayEarned)}`))
    line.append(el('span', null, `今日消耗 ${fmtNum(a.todayUsed)}`))
    line.append(el('span', null, `连签 ${a.checkin?.streak || 0} 天`))
    d.append(line)
    return d
  }

  function mmCard(a) {
    const card = el('article', 'mm-card')
    const top = el('div', 'card-top')
    const who = el('div', 'who')
    who.append(el('div', 'avatar', initial(a)))
    const names = el('div', 'names')
    names.append(el('strong', null, a.accountId || a.uid || a.key))
    names.append(el('span', 'sub', a.uid || a.key))
    who.append(names)
    top.append(who)
    const flags = el('div', 'flags')
    const st = statusOf(a)
    flags.append(el('span', `pill ${st[1]}`, st[0]))
    if (a.plan) flags.append(el('span', 'pill', a.plan))
    top.append(flags)
    card.append(top)
    const rem = el('div', 'mm-rem')
    rem.append(el('strong', null, fmtNum(a.remaining)))
    rem.append(el('span', null, `剩余 / 共 ${fmtNum(a.limit)}`))
    card.append(rem)
    card.append(detailBlock(a))
    return card
  }

  // 紧凑行：和 wbkit 同一套 .crow 结构（余额进度条 + 状态点 + chevron，点行展开两列明细）
  function compactRow(a) {
    const row = el('div', 'crow')
    const who = el('div', 'c-who')
    who.append(el('span', 'avatar sm', initial(a)))
    const names = el('div', 'c-names')
    names.append(el('strong', null, a.accountId || a.uid || a.key))
    const dl = loginDays(a.expires)
    names.append(el('span', 'sub', [a.plan, dl != null ? `登录态 ${dl} 天` : '登录态未知'].filter(Boolean).join(' · ')))
    who.append(names)

    const bal = el('div', 'c-bal')
    const balTop = el('div', 'c-bal-top')
    balTop.append(el('strong', null, fmtNum(a.remaining)), el('span', 'c-bal-sub', `/ ${fmtNum(a.limit)}`))
    const meter = el('div', 'c-bal-meter')
    const fill = el('span')
    const pct = a.limit > 0 ? Math.max(2, Math.min(100, (a.remaining / a.limit) * 100)) : 2
    fill.style.width = `${pct}%`
    meter.append(fill)
    bal.append(balTop, meter)

    const dots = el('div', 'c-dots')
    dots.append(dot(dl === null || dl > 0 ? 'ok' : 'warn', '登录'))
    const st = statusOf(a)
    dots.append(dot(a.checkin && a.checkin.isToday && a.checkin.outcome === 'claimed' ? 'ok' : '', st[0]))

    const chev = el('span', 'c-chevron')
    chev.innerHTML =
      '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" aria-hidden="true"><path d="M6 3.5 10.5 8 6 12.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>'
    row.append(who, bal, dots, chev)

    const detail = el('div', 'c-detail')
    const inner = el('div', 'c-detail-in')
    const grid = el('div', 'c-detail-grid')
    const left = el('div', 'c-col')
    left.append(secKV('登录态', [`到期 ${fmtDate(a.expires)}`, dl != null ? `剩 ${dl} 天` : '']))
    left.append(secKV('用量', [`已用 ${fmtNum(a.used)} / ${fmtNum(a.limit)}`, `${a.usedPct ?? 0}%`]))
    const right = el('div', 'c-col')
    right.append(secKV('每日签到', [st[0], a.checkin ? `连签 ${a.checkin.streak || 0} 天` : '']))
    right.append(secKV('今日', [`所得 +${fmtNum(a.todayEarned)}`, `消耗 ${fmtNum(a.todayUsed)}`]))
    grid.append(left, right)
    inner.append(grid)
    detail.append(inner)
    detail.setAttribute('aria-hidden', 'true')

    let open = false
    const apply = () => {
      detail.classList.toggle('open', open)
      detail.setAttribute('aria-hidden', String(!open))
      row.setAttribute('aria-expanded', String(open))
      chev.style.transform = open ? 'rotate(90deg)' : ''
    }
    row.addEventListener('click', (e) => {
      if (e.target.closest('button')) return
      open = !open
      apply()
    })
    chev.addEventListener('click', (e) => {
      e.stopPropagation()
      open = !open
      apply()
    })
    apply()
    return [row, detail]
  }

  function ensureMdensity() {
    let seg = document.getElementById('mmdensity')
    if (seg) return seg
    const tools = document.querySelector('.list-head .list-tools')
    if (!tools) return null
    seg = el('div', 'seg')
    seg.id = 'mmdensity'
    const items = [['card', '卡片'], ['compact', '紧凑']]
    for (const [id, label] of items) {
      const b = el('button', `seg-btn${id === mmDensity ? ' on' : ''}`, label)
      b.type = 'button'
      b.onclick = () => {
        mmDensity = id
        renderMinimax()
      }
      seg.append(b)
    }
    tools.append(seg)
    return seg
  }
  function syncMdensity() {
    const seg = document.getElementById('mmdensity')
    if (!seg) return
    for (const b of seg.querySelectorAll('.seg-btn')) {
      const on = b.textContent === (mmDensity === 'compact' ? '紧凑' : '卡片')
      b.className = `seg-btn${on ? ' on' : ''}`
    }
  }

  function buildTransferBlock(accountsHost) {
    let tf = document.getElementById('mmtransfer')
    if (tf || !accountsHost) return tf
    tf = el('section', 'control transfer')
    tf.id = 'mmtransfer'
    tf.innerHTML = `
      <div class="tf-top">
        <div class="tf-head">
          <span class="ctl-title">导入 / 导出账号</span>
          <span class="ctl-sub">导出成 MiniMax JSON（含令牌，等同密码）；导入默认只预览，不写库。</span>
        </div>
        <div class="tf-actions">
          <button type="button" class="btn" data-preview>导入到 magpie</button>
          <button type="button" class="btn ghost" data-export>导出 JSON</button>
          <button type="button" class="btn ghost" data-toggle aria-expanded="false">展开</button>
        </div>
      </div>
      <textarea class="tf-text" data-text rows="4" spellcheck="false" hidden placeholder='粘贴账号 JSON：[{"uid":"…","access":"…","refresh":"…","expires":1796312436055}]'></textarea>
      <div class="tf-info" data-status></div>`
    accountsHost.insertAdjacentElement('afterend', tf)
    const ta = tf.querySelector('[data-text]')
    const toggle = tf.querySelector('[data-toggle]')
    const st = tf.querySelector('[data-status]')
    toggle.onclick = () => {
      const show = ta.hidden
      ta.hidden = !show
      toggle.textContent = show ? '收起' : '展开'
      toggle.setAttribute('aria-expanded', show ? 'true' : 'false')
      if (show) ta.focus()
    }
    tf.querySelector('[data-preview]').onclick = async () => {
      const text = (ta.value || '').trim()
      if (!text) {
        st.textContent = '先把账号 JSON 粘到上面的框里（点「展开」）'
        return
      }
      try {
        const opts = (await magpie.options.get()) || {}
        await magpie.options.set({ ...opts, pendingMinimaxImport: { at: Date.now(), text, dryRun: true } })
        st.textContent = '已提交，宿主重载后预览…'
        setTimeout(() => location.reload(), 7000)
      } catch {
        st.textContent = '提交失败（页面没有写权限）'
      }
    }
    tf.querySelector('[data-export]').onclick = async () => {
      try {
        const opts = (await magpie.options.get()) || {}
        await magpie.options.set({ ...opts, pendingMinimaxExport: { at: Date.now() } })
        st.textContent = '已提交，宿主重载后导出…'
        setTimeout(() => location.reload(), 7000)
      } catch {
        st.textContent = '提交失败（页面没有写权限）'
      }
    }
    const tr = mm.transfer || {}
    if (tr.lastImport) {
      st.textContent = tr.lastImport.ok
        ? `上次导入：${tr.lastImport.dryRun === false ? '写入 ' + (tr.lastImport.written ?? 0) : '预览 ' + (tr.lastImport.toWrite ?? 0)} 个`
        : `上次导入失败：${tr.lastImport.error || ''}`
    }
    if (tr.lastExport && tr.lastExport.ok) st.append(el('div', 'mm-tf-path', `上次导出：${tr.lastExport.count ?? 0} 个 · ${tr.lastExport.file || ''}`))
    return tf
  }

  function renderMinimax() {
    const ov = document.getElementById('overview')
    if (ov) {
      ov.replaceChildren()
      const addMetric = (k, v, u) => {
        const b = el('div', 'ov')
        b.append(el('div', 'ov-k', k))
        const vv = el('div', 'ov-v')
        vv.append(el('strong', null, String(v)))
        if (u) vv.append(el('span', 'ov-sub', u))
        b.append(vv)
        ov.append(b)
      }
      addMetric('剩余积分', mm.stats.totalRemaining, '分')
      addMetric('总积分', mm.stats.totalLimit, '分')
      // 账号 / 可用
      const accBox = el('div', 'ov')
      accBox.append(el('div', 'ov-k', '账号'))
      const accV = el('div', 'ov-v')
      accV.append(el('strong', null, String(mm.stats.total ?? mm.accounts.length)))
      accV.append(el('span', 'ov-sub', `可用 ${mm.stats.usable ?? mm.accounts.length}`))
      accBox.append(accV)
      ov.append(accBox)
      addMetric('今日所得', `+${fmtNum(mm.stats.todayEarned)}`, '分')
      addMetric('今日消耗', fmtNum(mm.stats.todayUsed), '分')
      // 最近到期（登录）
      const ne = mm.stats.nearestExpiry
      const nearBox = el('div', 'ov')
      nearBox.append(el('div', 'ov-k', '最近到期'))
      const nearV = el('div', 'ov-v mm-near')
      if (ne && ne.at) {
        const d = new Date(ne.at)
        const p = (x) => String(x).padStart(2, '0')
        nearV.append(el('strong', null, `${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`))
        const dl = loginDays(ne.at)
        nearV.append(el('span', 'ov-sub', `${dl > 0 ? dl + ' 天后' : '已过期'} · ${ne.accountId} · 剩 ${fmtNum(ne.remaining)} 分`))
      } else {
        nearV.append(el('strong', null, '暂无'))
      }
      nearBox.append(nearV)
      ov.append(nearBox)
      ov.append(buildTotalBar(mm.stats, mmMode, (m) => { mmMode = m; renderMinimax() }))
    }

    // 立即签到条
    let bar = document.getElementById('mmcheckin')
    const accountsHost = document.getElementById('accounts')
    if (!bar) {
      bar = el('div', 'mm-checkinbar')
      bar.id = 'mmcheckin'
      bar.append(el('span', 'mm-checkin-info', `MiniMax Code：今日已签 ${mm.stats.claimedToday ?? 0} / ${mm.stats.total ?? 0}`))
      const btn = el('button', 'btn primary', '立即签到')
      btn.type = 'button'
      btn.onclick = async () => {
        btn.disabled = true
        btn.textContent = '已提交…'
        try {
          const opts = (await magpie.options.get()) || {}
          await magpie.options.set({ ...opts, pendingMinimaxCheckin: { at: Date.now() } })
          setTimeout(() => window.location.reload(), 9000)
        } catch {
          btn.disabled = false
          btn.textContent = '立即签到'
        }
      }
      bar.append(btn)
      if (accountsHost && accountsHost.parentNode) accountsHost.parentNode.insertBefore(bar, accountsHost)
    }

    // 密度控件（卡片/紧凑），放到列表头工具栏
    ensureMdensity()
    syncMdensity()

    if (accountsHost) {
      accountsHost.className = mmDensity === 'compact' ? 'rows' : 'cards'
      accountsHost.replaceChildren()
      if (mmDensity === 'compact') {
        for (const a of mm.accounts) {
          const [r, d] = compactRow(a)
          accountsHost.append(r)
          accountsHost.append(d)
        }
      } else {
        for (const a of mm.accounts) accountsHost.append(mmCard(a))
      }
    }
    const count = document.getElementById('count')
    if (count) count.textContent = String(mm.stats?.total ?? mm.accounts.length)
    buildTransferBlock(accountsHost)
    const tf = document.getElementById('mmtransfer')
    if (tf) tf.style.display = ''
  }

  function renderWorkbuddy() {
    const bar = document.getElementById('mmcheckin')
    if (bar) bar.remove()
    const tf = document.getElementById('mmtransfer')
    if (tf) tf.style.display = 'none'
    const md = document.getElementById('mmdensity')
    if (md) md.style.display = 'none'
    try {
      if (typeof paintOverview === 'function') paintOverview()
      const ov = document.getElementById('overview')
      if (ov) {
        ov.append(
          buildTotalBar({ totalLimit: V?.totals?.size || 0, totalRemaining: V?.totals?.balance || 0 }, wbMode, (m) => {
            wbMode = m
            renderWorkbuddy()
          }),
        )
      }
      if (typeof paintAccounts === 'function') {
        const host = document.getElementById('accounts')
        if (host) host.className = 'cards'
        paintAccounts()
      }
      if (typeof paintControl === 'function' && document.getElementById('control')) paintControl()
      if (typeof paintTravel === 'function' && document.getElementById('travel')) paintTravel()
      if (typeof paintTransfer === 'function' && document.getElementById('transfer')) paintTransfer()
      if (typeof paintFooter === 'function') paintFooter()
    } catch (e) {
      /* 忽略 */
    }
  }

  function render() {
    const isMM = active === 'minimax-code'
    document.querySelectorAll('section').forEach((s) => {
      if (s.id === 'overview') return
      if (s.id === 'allkit-servicebar') return
      if (s.id === 'mmtransfer') {
        s.style.display = isMM ? '' : 'none'
        return
      }
      if (s.id === 'accounts' || s.querySelector('#accounts')) return
      s.style.display = isMM ? 'none' : ''
    })
    const seg = document.getElementById('seg')
    if (seg) seg.style.display = isMM ? 'none' : ''
    const dens = document.getElementById('density')
    if (dens) dens.style.display = isMM ? 'none' : ''
    const md = document.getElementById('mmdensity')
    if (md) md.style.display = isMM ? '' : 'none'
    document.body.classList.toggle('mm-active', isMM)
    if (isMM) renderMinimax()
    else renderWorkbuddy()
    paintTabs()
  }

  function init() {
    paintTabs()
    render()
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(init, 600))
  else setTimeout(init, 600)
})()
