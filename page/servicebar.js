// 面板顶部条：只有「刷新」，没有后台服务了。
// 面板数据是插件加载时写的一份快照；点刷新 = 改一次 options（refreshAt）→ 宿主重载插件
// → 重新生成 page/data.js → 稍后整页重载拿新快照。沙盒页自己连不了网，只能这么刷。
//
// 刷新会重新问各 provider 上游要一次额度（Trae / Qoder / MiniMax 也一样），
// 不是只重画 WorkBuddy；所以要等新快照落地再重载页面。
;(async () => {
  if (typeof document === 'undefined') return
  const mp = globalThis.magpie
  let opts = {}
  try {
    if (mp?.ready) await mp.ready
    if (mp?.options?.get) opts = (await mp.options.get()) || {}
  } catch {}

  const V = globalThis.ALLKIT || {}
  const generated = V.generatedAt ? new Date(V.generatedAt).toLocaleString('zh-CN', { hour12: false }) : '—'

  const host = document.querySelector('header.top') || document.body.firstElementChild
  if (!host) return

  const bar = document.createElement('section')
  bar.id = 'allkit-servicebar'
  bar.className = 'svc'
  bar.innerHTML = `
    <div class="svc-text">快照时间：<b data-gen>${escapeHtml(generated)}</b>
      <span class="svc-hint">页面只读快照；刷新会重新拉各 provider 的实时额度</span></div>
    <button data-refresh class="btn svc-btn"><span class="spin" data-spin hidden></span><span data-label>刷新</span></button>`
  host.insertAdjacentElement('afterend', bar)
  const genEl = bar.querySelector('[data-gen]')
  const btn = bar.querySelector('[data-refresh]')
  const spin = bar.querySelector('[data-spin]')
  const label = bar.querySelector('[data-label]')
  const setBusy = (busy) => {
    if (spin) spin.hidden = !busy
    if (label) label.textContent = busy ? '刷新中…' : '刷新'
    if (btn) btn.disabled = busy
  }

  btn?.addEventListener('click', async () => {
    setBusy(true)
    try {
      if (genEl) genEl.textContent = '刷新中…（重载插件并重生成快照）'
      if (!mp?.options?.set) {
        try { location.reload() } catch {}
        return
      }
      const cur = (await mp.options.get?.()) || opts || {}
      const stamp = Date.now()
      await mp.options.set({ ...cur, refreshAt: stamp })
      // 宿主重载插件 → 重生成快照 → data.js 的 generatedAt 变了才重载页面。
      // 提前重载会拿到旧快照，看着就是「按了没反应」。
      const deadline = Date.now() + 30000
      for (;;) {
        await sleep(1500)
        if (Date.now() > deadline) break
        const fresh = await readGenerated()
        if (fresh && fresh !== generated) {
          try { location.reload() } catch {}
          return
        }
      }      // 30 秒还没等到新快照：多半是这次重算没写盘（内容没变）。照样重载，
      // 让页面显示的「快照时间」至少是新的。
      try { location.reload() } catch {}
    } catch (e) {
      setBusy(false)
      if (genEl) genEl.textContent = '刷新失败：' + (e?.message ?? e)
    }
  })

  // 页面沙盒里 connect-src 是 'none'，fetch 不通；但 script-src 允许同源脚本，
  // 所以用「再加载一次 data.js」来探新快照——它会重新覆盖 globalThis.ALLKIT。
  function readGenerated() {
    return new Promise((resolve) => {
      const s = document.createElement('script')
      s.src = `data.js?probe=${Date.now()}`
      s.onload = () => {
        const g = globalThis.ALLKIT?.generatedAt
        resolve(g ? String(g) : '')
      }
      s.onerror = () => resolve('')
      document.head.appendChild(s)
    })
  }

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

  function escapeHtml(s) {
    return String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
  }
})()
