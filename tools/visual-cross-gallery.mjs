// Compare the twelve canonical candidates, including C's deliberate page reordering.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'
const dir = process.argv[2]
const read = (p) => readFileSync(join(dir, p))
const json = (p) => JSON.parse(read(p))
const png = (id, n) => id + '/visual-evidence/candidate/slide-' + n + '.png'
const groups = [
  [
    'temple',
    '天坛的圆',
    '祈年殿和皇穹宇各有几重檐？',
    [3, 4],
    [
      [3, 3],
      [4, 4],
      [5, 5],
    ],
  ],
  [
    'sea',
    '最后一束日光',
    '哪束光来自潜器？从哪里开始？',
    [3, 4, 6],
    [
      [3, 2],
      [4, 3],
      [6, 5],
    ],
  ],
  [
    'chip',
    '晶圆上的一道槽',
    '哪一步才把缺口转移到薄膜？',
    [3, 4, 5, 7],
    [
      [3, 3],
      [4, 4],
      [5, 5],
      [7, 7],
    ],
  ],
  [
    'power',
    '两种份额',
    '超过八成的分母是什么？',
    [2, 3, 6],
    [
      [2, 2],
      [6, 4],
      [3, 6],
    ],
  ],
]
const summary = {}
let html = `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>四种读图任务 · P2-3</title><style>
body{margin:4vw;color:#142737;background:#f2f0eb;font:16px/1.6 system-ui}h1{font:600 clamp(30px,5vw,78px) serif;margin:.2em 0}h2{margin:0;font-size:30px}section{margin:3em 0;border-top:2px solid;padding-top:1em}a,small{color:#00665a}nav a{margin-right:2em}article,header{display:grid;grid-template-columns:repeat(3,1fr);gap:1vw}header{position:sticky;top:0;background:#f2f0eb;padding:12px 0}header a{margin-left:1em}img{display:block;width:100%}article a{text-decoration:none;margin-bottom:1em} @media(max-width:800px){article,header{grid-template-columns:1fr}header{position:static}}</style>
<small>PPTX NOVA　 /　 P2-3　 /　 03</small><h1>四种读图任务</h1><p>每题三份八页静态候选。先看问题，再按列比较。C 按内容对齐，页码可能不同。点击缩略图查看原图。</p><nav>${groups.map(([id, t]) => '<a href="#' + id + '">' + t + '</a>').join('')}</nav>`
for (const [topic, title, question, expected, rows] of groups) {
  const changed = []
  const names = ['A 常规', 'B 混合', 'C 艺术指导']
  html += '<section id="' + topic + '"><h2>' + title + '</h2><p>' + question + '</p><header>'
  const versions = ['A', 'B', 'C'].map((v) => topic + v)
  for (const [i, id] of versions.entries()) {
    const run = json(id + 'run.log'),
      check = json(id + '/design-readback.json')
    assert.equal(run.machineGatesPassed, true, id)
    assert.equal(check.status, 'pass', id)
    for (let n = 1; n <= 8; n++) {
      const image = read(png(id, n))
      if (i === 1 && !image.equals(read(png(topic + 'A', n)))) changed.push(n)
    }
    summary[id] = { objects: check.checkedObjects, runMs: run.performance.totalMs }
    html +=
      '<div>' +
      names[i] +
      '<a href="' +
      id +
      '/candidate.pptx">PPTX</a><a href="' +
      id +
      '/visual-evidence/candidate/render.pdf">PDF</a></div>'
  }
  assert.deepEqual(changed, expected, topic)
  summary[topic + 'B'].changed = changed
  const a = json(topic + 'A.json'),
    b = json(topic + 'B.json')
  assert.deepEqual(a.lock.delivery, b.lock.delivery)
  for (const [i, s] of a.content.slides.entries()) {
    const other = b.content.slides[i]
    assert.equal(other.data.title, s.data.title)
    assert.deepEqual(other.imageSlots, s.imageSlots)
    assert.deepEqual(other.data.chart, s.data.chart)
    assert.deepEqual(other.data.rows, s.data.rows)
  }
  for (const [n, c] of rows) {
    html +=
      '<article>' +
      versions
        .map((id, i) => {
          const page = i === 2 ? c : n,
            path = png(id, page)
          return (
            '<a href="' +
            path +
            '"><small>' +
            names[i] +
            '　/　0' +
            page +
            '</small><img loading="lazy" src="' +
            path +
            '" alt="' +
            title +
            ' ' +
            id +
            ' ' +
            page +
            '"></a>'
          )
        })
        .join('') +
      '</article>'
  }
  html += '</section>'
}
writeFileSync(join(dir, 'index.html'), html + '</html>', { flag: 'wx' })
writeFileSync(join(dir, 'summary.json'), JSON.stringify(summary, null, 2), { flag: 'wx' })
