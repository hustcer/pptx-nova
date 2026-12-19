// Coordinator-only report. Keep both anonymous packets unchanged and link
// to their verified previews without copying the original authoring paths.
import { dirname, join, relative, sep } from 'node:path'
import { realpathSync } from 'node:fs'
import { ensure } from '../../pptx-nova/scripts/lib/images/common.mjs'

const escape = (s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const number = (n) => n.toFixed(2)
const delta = (n) => (n > 0 ? '+' : '') + number(n)
const range = (bounds) => bounds.map(delta).join(' 至 ')
const result = { win: '胜', tie: '平', loss: '负' }
const axes = {
  relevance: '图文相关',
  consistency: '风格一致',
  composition: '构图排版',
  imageQuality: '图片质量',
  rhythm: '页面节奏',
  editability: '原生可编辑性',
}

export function reviewRoot(path, out) {
  const root = realpathSync(join(dirname(dirname(realpathSync(path))), 'blind'))
  const parent = realpathSync(dirname(out))
  ensure(
    parent !== root && !parent.startsWith(root + sep),
    'Keep scores outside the blind directory',
  )
  return relative(out, root).split(sep).map(encodeURIComponent).join('/')
}

function strip(pair, side, title, root) {
  const { initial, edit } = pair[side]
  if (!initial.delivered) return '<h3>' + title + ' · 未交付</h3>'
  const prefix =
    root + '/' + encodeURIComponent(pair.id) + '/' + (pair.A === side ? 'A' : 'B') + '-'
  const page = (n, tag) => {
    const url = prefix + tag + '/slide-00' + n + '.png'
    return `<a href="${url}"><img src="${url}" loading="lazy" alt="${tag} · ${n}"></a>`
  }
  const revised = edit?.delivered
  return `<h3>${title}　<a href="${prefix}initial/deck.pptx">初稿</a>
 ${revised ? '<a href="' + prefix + 'edit/deck.pptx">改稿</a>' : '未交改稿'}</h3>
 <div class="pages">${[1, 2, 3, 4, 5].map((n) => page(n, 'initial')).join('')}${revised ? page(5, 'edit') : ''}</div>`
}
function notes(name, row) {
  const status = row.edited ? '换图通过' : '换图未通过或缺交'
  return (
    '<h3>' +
    name +
    ' · ' +
    status +
    '</h3>' +
    [...row.failures, ...row.observations]
      .filter(Boolean)
      .map((s) => '<p>' + escape(s) + '</p>')
      .join('')
  )
}

export function coordinatorReport(report, pack, root, baseline) {
  const { overall: o, panel, retest: r } = report
  const cards = report.rows
    .map((row, i) => {
      const p = pack.pairs[i]
      const old = baseline
        ? strip(baseline.pack.pairs[i], 'nova', 'Nova · 上轮', baseline.root)
        : ''
      return `<section id="${row.id}"><h2>${row.id}　${result[row.result]} ${delta(row.difference)}</h2>
   <div class="scroll">${old}
   ${strip(p, 'nova', 'Nova · ' + number(row.nova.score), root)}
   ${strip(p, 'master', 'ppt-master · ' + number(row.master.score), root)}</div>
   <details><summary>评审意见 · ${row.votes.map((v) => result[v]).join(' / ')}</summary>
   ${notes('Nova', row.nova)}${notes('ppt-master', row.master)}</details></section>`
    })
    .join('')
  const scores = Object.entries(axes)
    .map(
      ([k, title]) =>
        `<tr><td>${title}</td><td>${number(report.metrics.nova.dimensions[k])}</td><td>${number(report.metrics.master.dimensions[k])}</td><td>${delta(panel.contributions[k])}</td>${r ? '<td>' + delta(r.dimensions[k]) + '</td>' : ''}</tr>`,
    )
    .join('')
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
 <title>整套盲评 · 评审后对照</title><style>
 body{margin:auto;padding:3% 4%;max-width:1560px;font:16px/1.6 system-ui,sans-serif;background:#f7f6f1;color:#143247}
 h1,h2{font-family:Georgia,serif;margin:.45em 0}h3{font-size:15px;margin:.8em 0 .36em}a,summary{color:#03676d;cursor:pointer}a{margin-right:.7em}
 section{border-top:1px solid #a9b9bd;padding:1em 0}details{margin:.5em 0}details p{margin:.25em 0}
 .scroll{overflow:auto;padding:0 3px 6px}.pages{display:grid;grid-template-columns:repeat(6,1fr);gap:6px;min-width:930px}
 .pages a{margin:0;align-self:center}.pages img{width:100%;display:block;box-shadow:0 1px 4px #223c}.pages a:nth-child(6){outline:2px solid #c36031;margin-left:6%}
 table{border-collapse:collapse;text-align:right}th,td{padding:.22em .9em;border-bottom:1px solid #cad6d4}nav{margin:1em 0}nav a{display:inline-block}
 </style><small>评审后对照　 /　 ${report.track}　 /　 ${report.reviewers.length} 份评分表</small>
 <h1>Nova　${o.wins} 胜　${o.ties} 平　${o.losses} 负</h1>
 <p>相对 ppt-master 平均分差 ${delta(o.difference)}，题材聚类 95% 区间为 ${range(report.interval95)}。判定一致 ${panel.unanimous} 对，出现相反胜负票 ${panel.opposed.length} 对。</p>
 ${r ? `<p>相对上轮，Nova 均分变化 ${delta(r.novaChange)}，固定对照变化 ${delta(r.controlDrift)}，分差变化 ${delta(r.difference)}。分差变化的 95% 区间为 ${range(r.interval95)}。</p>` : ''}
 <div class="scroll"><table><thead><tr><th>维度</th><th>Nova / 5</th><th>ppt-master / 5</th><th>加权分差</th>${r ? '<th>分差变化</th>' : ''}</tr></thead><tbody>${scores}</tbody></table></div>
 <p>前五张为初稿，橙框是换图后的第五页。点图放大，展开评审意见可核查改稿。<a href="report.json">完整记录</a></p>
 <nav>${report.topics.map((t) => '<a href="#' + report.rows.find((row) => row.topic === t.topic).id + '">' + t.topic + ' ' + delta(t.difference) + '</a>').join('')}</nav>
 ${cards}</html>`
}
