// Self-contained local reviewer. Only anonymous PNGs, public questions and a nonce enter the page.
function review(packet) {
  const { token, rounds, images } = packet
  const body = document.querySelector('main')
  const ballot = { token, single: [], pairs: [] }
  let step = 0
  const element = (tag, text, parent = body) => {
    const node = document.createElement(tag)
    if (text) node.textContent = text
    parent.append(node)
    return node
  }
  const button = (text, action, parent) => {
    const b = element('button', text, parent)
    b.onclick = action
    return b
  }
  const gallery = (deck, parent) => {
    const grid = element('div', '', parent)
    grid.className = 'deck'
    deck.forEach((id, i) => {
      const fig = element('figure', '', grid)
      const image = element('img', '', fig)
      image.src = images[id]
      image.alt = '第 ' + (i + 1) + ' 页'
      image.onclick = () => {
        const dialog = element('dialog')
        const full = element('img', '', dialog)
        full.src = image.src
        dialog.onclick = () => dialog.close()
        dialog.onclose = () => dialog.remove()
        dialog.showModal()
      }
      element('figcaption', String(i + 1), fig)
    })
  }
  function next() {
    body.replaceChildren()
    window.scrollTo(0, 0)
    const round = rounds[step]
    if (!round) {
      element('h1', '已完成，请保存答卷')
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(ballot)], { type: 'application/json' }),
      )
      const a = element('a', '下载答卷')
      a.href = url
      a.download = token + '.json'
      return
    }
    const single = round.decks.length === 1
    element('small', step + 1 + ' / ' + rounds.length + '　' + (single ? '单稿阅读' : '成对比较'))
    element('h1', single ? '阅读整稿后选择答案' : '哪一版更适合这次演示？')
    element('p', round.audience + '　·　点开图片看原尺寸，再点一次返回。请勿刷新。')
    const start = button(single ? '开始计时' : '查看两稿', async () => {
      start.disabled = true
      try {
        await Promise.all(
          round.decks.flat().map((id) => {
            const image = new Image()
            image.src = images[id]
            return image.decode()
          }),
        )
      } catch {
        start.textContent = '图片加载失败，请联系主持人'
        return
      }
      start.remove()
      if (single) {
        const heading = element('h2', round.question)
        const panel = element('div')
        gallery(round.decks[0], panel)
        const choices = element('div')
        const t = performance.now()
        round.options.forEach((value, choice) =>
          button(
            value,
            () => {
              ballot.single.push({ choice, ms: Math.max(1, Math.round(performance.now() - t)) })
              step++
              next()
            },
            choices,
          ),
        )
        heading.scrollIntoView()
      } else {
        const columns = element('div')
        columns.className = 'compare'
        round.decks.forEach((deck, i) => {
          const panel = element('section', '', columns)
          element('h2', i ? '右稿' : '左稿', panel)
          gallery(deck, panel)
        })
        function choice(label, options) {
          const line = element('label', label)
          const select = element('select', '', line)
          for (const option of ['请选择', ...options]) element('option', option, select)
          return select
        }
        const beauty = choice('视觉吸引力', ['左', '右', '相当'])
        const preference = choice('更愿意正式使用', ['左', '右', '相当'])
        const page = choice(
          '证据页码',
          round.decks[0].map((_, i) => String(i + 1)),
        )
        const reason = element('textarea')
        reason.placeholder = '描述该页影响判断的一个具体元素'
        const error = element('p')
        button('记录并继续', () => {
          if (
            !beauty.selectedIndex ||
            !preference.selectedIndex ||
            !page.selectedIndex ||
            !reason.value.trim()
          ) {
            error.textContent = '请完成两项判断、页码和理由。'
            return
          }
          ballot.pairs.push({
            beauty: beauty.selectedIndex - 1,
            preference: preference.selectedIndex - 1,
            page: page.selectedIndex,
            reason: reason.value.trim(),
          })
          step++
          next()
        })
      }
    })
  }
  next()
}
export function reviewPage(packet) {
  return `<!doctype html><html lang="zh"><meta charset="utf-8"><title>阅读与设计评审</title>
 <style>body{margin:4vw;background:#f6f4ef;color:#1d2828;font:17px/1.6 system-ui}main{max-width:1540px;margin:auto}h1{font:600 34px serif}small,figcaption{color:#376960;font-weight:600}button,a,select,textarea{font:inherit;padding:.7em 1em;border-radius:6px;border:1px solid #9ca9a7;background:white;margin:6px;cursor:pointer}button:hover,a{background:#135548;color:white}textarea{display:block;width:85%}.deck,.compare{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.deck{grid-template-columns:repeat(3,minmax(0,1fr))}.compare .deck{grid-template-columns:repeat(2,minmax(0,1fr))}figure{margin:0}figure img{width:100%;cursor:zoom-in;box-shadow:0 2px 8px #18222123}dialog{padding:0;border:none;cursor:zoom-out}dialog::backdrop{background:#121e22db}label{display:inline-block;margin-right:16px}</style>
 <main></main><script>(${review.toString()})(${JSON.stringify(packet).replaceAll('<', '\\u003c')})</script></html>`
}
