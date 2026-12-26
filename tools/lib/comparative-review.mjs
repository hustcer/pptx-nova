import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileSha256 } from '../../pptx-nova/scripts/lib/review/canonical-visual-evidence.mjs'
import { same, save } from './study-evidence.mjs'
import { cases, fixture, packets } from './comparative-run.mjs'
import { protocol } from './comparative-study.mjs'
import { checkObservations, scoreComparisons } from './comparative-score.mjs'

function closing(root, id, arm, record) {
  const dir = join(root, id, arm)
  const file = join(
    dir,
    arm === 'claim' || arm === 'pair'
      ? 'preview/slide-003.png'
      : 'visual-evidence/candidate/slide-3.png',
  )
  const pptx = join(dir, 'candidate.pptx')
  same(fileSha256(file), record.pages[2], 'Wrong closing image')
  same(fileSha256(pptx), record.deck, 'Wrong deck')
  return { file, pptx }
}

// Keep the key, source paths, first two slides and other versions out of each packet.
export function exportPackets(root, out) {
  const obs = fixture('observations')
  checkObservations(obs)
  mkdirSync(out)
  for (const [i, rows] of packets.entries()) {
    const dir = join(out, 'r' + (i + 1))
    mkdirSync(dir)
    const prompts = rows.map(([id, arm], index) => {
      const { file } = closing(root, id, arm, obs.records[id][arm])
      copyFileSync(file, join(dir, index + 1 + '.png'))
      return [index + 1, cases.find((b) => b.id === id).question]
    })
    save(join(dir, 'review.json'), { instructions: protocol.instructions, prompts })
  }
}

// This page reveals the assignments and is never a reader packet.
function show({ cases, scores, images }) {
  const q = (s) => document.querySelector(s)
  const add = (el, tag, text) => {
    const node = document.createElement(tag)
    node.textContent = text
    el.append(node)
    return node
  }
  const labels = {
    value: '只给单值',
    claim: '胜出关系与数值',
    pair: '同口径并列',
    mismatch: '检查题 · 口径不一致',
    conflict: '检查题 · 结论冲突',
  }
  const states = { enough: '可核实', missing: '依据不足', conflict: '有矛盾' }
  for (const [arm, c] of Object.entries(scores.summary)) {
    const tr = add(q('tbody'), 'tr', '')
    for (const v of [labels[arm], c.n, c.choice, c.category, c.verified, c.exact]) add(tr, 'td', v)
  }
  const zoom = (src, alt) => {
    const dialog = q('dialog')
    dialog.querySelector('img').src = src
    dialog.querySelector('img').alt = alt
    dialog.showModal()
  }
  q('dialog').onclick = () => q('dialog').close()
  function draw(i) {
    const b = cases[i],
      id = b.id
    Array.from(q('nav').children).forEach((n, j) => n.setAttribute('aria-pressed', i === j))
    q('h2').textContent = b.question
    q('#scope').textContent = b.control
      ? '检查题含不可比数据或错误结论，仅供评审研究。'
      : '三稿的前两页完全相同，末页只替换主句。点击图片放大。'
    const region = q('section')
    region.replaceChildren()
    for (const [arm, stat] of Object.entries(scores.perCase[id])) {
      const card = add(region, 'article', '')
      add(card, 'h3', labels[arm])
      const img = add(card, 'img', '')
      img.src = images[id][arm]
      img.alt = b[arm] ?? b.value
      img.tabIndex = 0
      img.onclick = () => zoom(img.src, img.alt)
      img.onkeydown = (e) => {
        if (e.key === 'Enter') img.click()
      }
      const link = add(card, 'a', '可编辑 PPTX ↓')
      link.href = id + '-' + arm + '.pptx'
      link.download = ''
      add(
        card,
        'strong',
        '证据判断正确 ' + stat.category + '/' + stat.n + '　完整作答 ' + stat.exact + '/' + stat.n,
      )
      for (const row of scores.votes.filter((r) => r.id === id && r.arm === arm)) {
        const [name, value, state, gap, reason] = row.answer
        const label = add(
          card,
          'div',
          [
            '读者 ' + row.reader,
            name ? name + ' ' + (value ?? '—') : '未选',
            states[state],
            '差 ' + (gap ?? '—'),
          ].join(' · '),
        )
        if (!row.exact) label.className = 'miss'
        add(card, 'p', reason)
      }
    }
  }
  cases.forEach((b, i) => {
    add(q('nav'), 'button', b.title).onclick = () => draw(i)
  })
  draw(0)
}
export function exportReview(root, out) {
  const scores = scoreComparisons(),
    obs = fixture('observations'),
    images = {}
  mkdirSync(out)
  for (const b of cases) {
    const id = b.id
    images[id] = {}
    for (const [arm, record] of Object.entries(obs.records[id])) {
      const { file, pptx } = closing(root, id, arm, record)
      images[id][arm] = 'data:image/png;base64,' + readFileSync(file, 'base64')
      copyFileSync(pptx, join(out, id + '-' + arm + '.pptx'))
    }
  }
  save(join(out, 'scores.json'), scores)
  const data = JSON.stringify({ cases, scores, images }).replaceAll('<', '\\u003c')
  const page = `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>末页能证明结论吗？</title>
<style>
*{box-sizing:border-box}body{color:#173536;background:#f6f5ef;max-width:1740px;margin:auto;padding:4vw;font:16px/1.6 system-ui,sans-serif}small,h3,strong{color:#08665c}small{letter-spacing:.16em}h1,h2{letter-spacing:-.03em;line-height:1.2}h1{font-size:clamp(32px,4vw,64px);margin:16px 0}p{max-width:920px}nav{display:flex;overflow:auto;white-space:nowrap;gap:6px;padding:14px 0;position:sticky;top:0;background:#f6f5effa;border-bottom:1px solid #b0c6be}button{font:inherit;border:1px solid #82a098;background:transparent;color:inherit;border-radius:4px;padding:6px 12px;cursor:pointer}button[aria-pressed=true]{background:#185e52;color:white}section{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(380px,100%),1fr));gap:1.6vw}article{min-width:0}article:only-child{max-width:920px}article img{width:100%;cursor:zoom-in;border:1px solid #c0c8c0}article div{padding-top:16px;font-size:14px;border-top:1px solid #aec1ba;margin-top:14px;font-weight:600}article p{margin:6px 0 0}a{display:block;color:#155e54;margin:5px 0}dialog{border:0;padding:0;max-width:98vw}dialog img{max-height:94vh;max-width:96vw;display:block;cursor:zoom-out}dialog::backdrop{background:#132c2cef}.miss{color:#aa3b18}table{width:100%;text-align:left;border-collapse:collapse;white-space:nowrap}th,td{padding:8px 16px 8px 0;border-bottom:1px solid #b8c2b9}#score{overflow:auto}
</style>
<small>PPTX NOVA　/　M3.5 + M3.6</small><h1>末页能证明结论吗？</h1>
<p>九道比较题，三道检查题。每位 AI 读者每题只看一张末页。选对要求对象和数值均正确，独立核实还要求判断证据状态并算对差值。只给单值和口径不一的题应当保留判断。完整作答包括这些正确保留的情况。</p>
<div id="score"><table><thead><tr><th>末页表达</th><th>阅读数</th><th>选对</th><th>证据判断正确</th><th>独立核实</th><th>完整作答</th></tr></thead><tbody></tbody></table></div>
<nav></nav><h2></h2><p id="scope"></p><section></section><dialog><img alt="放大图"></dialog><script>(${show.toString()})(${data})</script></html>`
  writeFileSync(join(out, 'index.html'), page, { flag: 'wx' })
}
