// P2-3 round three. Geometry belongs to these studies only.
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { resolve, join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
const [folder, edition, ...filter] = process.argv.slice(2)
if (!edition || !/^[a-z0-9_-]+$/i.test(edition))
  throw Error('Pass an asset directory and a new iteration name')
const base = resolve(folder),
  out = join(base, edition)
const save = (name, value) =>
  writeFileSync(join(out, name + '.json'), JSON.stringify(value, null, 2), { flag: 'wx' })
const files = [
  '8/89/Temple_of_Heaven_-_Hall_of_Prayer_for_Good_Harvests_03.jpg',
  '9/9b/Hall_of_Prayer_for_Good_Harvests_interior_2014.jpg',
  '9/96/Circular_Mound_Altar.JPG',
  'b/bb/Temple_of_Heaven_-_Imperial_Vault_of_Heaven_01.jpg',
  '5/5f/Temple_of_Heaven_20160323_01.jpg',
]
const expected = [
  '335475fb88f414c1c3bc559379479a2183d3f7ee24d1095e9f9a246683657e50',
  'd6657cbd613f7d9f7efeb0030f38ed4c4a053dab633a351e6fb9e24eb3ccab59',
  '2dc4b861577c43850a84aa1090cbb96303b05ba9580d4524d3f6a50c52d7f77e',
  '6735fd7375ff8c6800cedab901a0d9fae25fe7677bd6d5823b141c93dfcca34e',
  '8aee5cf208533c15c95eb7c250b2806fb9853bbe850599537cb82d7b4644e46a',
]
const photos = files.map((file, i) => {
  const [width, height] = [
    [2560, 1707],
    [1280, 2099],
    [1280, 718],
    [2560, 1707],
    [2400, 1597],
  ][i]
  const author = ['xiquinhosilva', 'Daniel Case', 'Zcm11', 'xiquinhosilva', 'Shujianyang'][i]
  const license = ['by/2.0', 'by-sa/3.0', 'by-sa/3.0', 'by/2.0', 'by-sa/4.0'][i]
  const licenseNote = author + ' · CC ' + license.toUpperCase().replace('/', ' ')
  const path = i === 1 ? 'inside.jpg' : i === 2 ? 'altar.jpg' : i + '.jpg'
  const url = 'https://commons.wikimedia.org/wiki/File:' + file.slice(5)
  const original =
    'https://upload.wikimedia.org/wikipedia/commons/' +
    (i === 1 || i === 2 ? 'thumb/' + file + '/1280px-' + file.slice(5) : file)
  const credit =
    licenseNote +
    ' · 版面裁切 · ' +
    url +
    ' · https://creativecommons.org/licenses/' +
    license +
    '/'
  return {
    path,
    original,
    credit,
    hash: expected[i],
    entry: {
      id: 'pic' + i,
      path,
      usage: licenseNote,
      kind: 'photo',
      status: 'available',
      licenseRisk: 'none',
      source: { kind: 'licensed', url, licenseNote },
      pptxUse: { sourcePixels: { width, height }, fitPolicy: 'cover', role: 'photo' },
    },
  }
})
const sources = {
  temple: '北京天坛实景 · Wikimedia Commons',
  sea: 'https://oceanservice.noaa.gov/facts/light_travel.html',
  chip: 'https://www.asml.com/en/company/stories/2021/semiconductor-manufacturing-process-steps',
  power: 'https://www.iea.org/reports/global-energy-review-2025/electricity',
}
const cli = fileURLToPath(new URL('../pptx-nova/scripts/cli/create/', import.meta.url))
const versions = ['A', 'B', 'C']
const candidates = Object.keys(sources).flatMap((topic) => versions.map((v) => topic + v))
for (const id of filter) {
  if (!candidates.includes(id)) throw Error('Unknown candidate: ' + id)
}
mkdirSync(base, { recursive: true })
mkdirSync(out)
const active = (id) => !filter.length || filter.includes(id)
if (versions.some((v) => active('temple' + v))) {
  for (const { path, original, entry, hash } of photos) {
    const dest = join(base, path)
    const cached = existsSync(dest)
    let bytes
    if (cached) bytes = readFileSync(dest)
    else {
      const res = spawnSync('curl', ['-fsSL', '--retry', '2', original], { maxBuffer: 30000000 })
      if (res.error) throw res.error
      if (res.status !== 0) throw Error(String(res.stderr))
      bytes = res.stdout
    }
    entry.sha256 = createHash('sha256').update(bytes).digest('hex')
    if (entry.sha256 !== hash) throw Error('Verify changed source before reusing ' + original)
    if (!cached) writeFileSync(dest, bytes, { flag: 'wx' })
    writeFileSync(join(out, path), bytes, { flag: 'wx' })
  }
  save('assets', {
    schemaVersion: 'pptx-nova-assets-manifest/v1',
    assetRoot: '.',
    entries: photos.map((p) => p.entry),
  })
}
const shape = (id, tone, points, label) => ({ id, tone, points, label })
const box = (id, tone, x, y, w, h, label) =>
  shape(
    id,
    tone,
    [
      [x, y],
      [x + w, y],
      [x + w, y + h],
      [x, y + h],
    ],
    label,
  )
function oval(id, tone, x, y, w, h) {
  return shape(
    id,
    tone,
    Array.from({ length: 24 }, (_, i) => [
      Math.round(x + w * Math.cos((i * Math.PI) / 12)),
      Math.round(y + h * Math.sin((i * Math.PI) / 12)),
    ]),
  )
}
const page = (kind, layoutId, label, title, body, extra = {}) => ({
  type: 'photo' + kind + 'Slide',
  layoutId,
  data: { label, title, body, ...extra },
})
const pause = (l, t, b, dark = false) =>
  page('Statement', dark ? 'statement' : 'interlude', l, t, b)
const table = (l, t, b, rows) =>
  page('Table', 'table', l, t, b, {
    rows: rows.map(([item, start, duration]) => ({ item, start, duration })),
  })
const art = (l, t, b, artwork, caption, cover = false) =>
  page(cover ? 'Cover' : 'Story', cover ? 'hero-split' : 'panoramic-band', l, t, b, {
    artwork,
    captions: [caption],
  })
const photo = (i, l, t, b, layoutId = 'editorial-left', diagram) => ({
  ...page(layoutId.startsWith('hero') ? 'Cover' : 'Story', layoutId, l, t, b, {
    captions: [photos[i].entry.usage],
    diagram,
  }),
  imageSlots: { 'photo.1': 'pic' + i },
})
const pins = (...items) => ({
  kind: 'annotated',
  imageSlot: 'photo.1',
  parts: items.map(([label, note, x, y]) => ({ label, note, pin: [x, y] })),
})
// The two elevations repeat the roof counts visible in the previous photographs.
function roofs() {
  const layers = []
  for (const [x, n] of [
    [245, 3],
    [755, 1],
  ]) {
    layers.push(
      box('base' + n, 'line', x - 189, 860, 378, 62),
      box('hall' + n, 'accent', x - 134, 617, 268, 243),
    )
    for (let j = -2; j <= 2; j++)
      layers.push(box('post' + n + (j + 2), 'signal', x + 53 * j - 4, 617, 8, 243))
    for (let i = 0; i < n; i++) {
      const y = 645 - 181 * i,
        w = 189 - i * 38
      const peak = i === n - 1 ? 105 : y - 246
      if (i === n - 1) layers.push(oval('finial' + n, 'signal', x, peak - 20, 10, 38))
      layers.push(
        shape('roof' + n + i, 'ink', [
          [x, peak],
          [x + 37, n === 1 ? 330 : y - 153],
          [x + w - 39, y - 23],
          [x + w, y],
          [x + w - 11, y + 23],
          [x - w + 11, y + 23],
          [x - w, y],
          [x - w + 39, y - 23],
          [x - 37, n === 1 ? 330 : y - 153],
        ]),
      )
      layers.push(box('trim' + n + i, 'signal', x - w + 14, y + 9, 2 * w - 28, 9))
    }
  }
  return layers
}
function temple(m, c) {
  return [
    photo(
      4,
      '北京天坛   /   TEMPLE OF HEAVEN',
      c ? '从一道圆弧开始' : '天坛的圆',
      c ? '从台阶抬头看檐口，再走进祈年殿。' : '沿着台基、屋檐和殿柱，看圆形怎样组织空间。',
      'hero-split',
    ),
    photo(
      2,
      '01   /   圜丘',
      '从正中的石阶上去',
      '两侧栏杆向外展开。沿中线向上看，最远的一道栏杆也最高。',
      'panoramic-band',
    ),
    photo(
      0,
      '02   /   祈年殿',
      c ? '沿屋檐往上数' : '三重檐，越往上越窄',
      '下檐向两侧展开。视线沿中轴抬高，直到最上面的一重。',
      m ? 'panoramic-dark' : 'editorial-left',
      m ? pins(['上檐', '跨度最小', 0.55, 0.22], ['下檐', '向外伸展', 0.22, 0.76]) : undefined,
    ),
    photo(
      3,
      '03   /   皇穹宇',
      '换一座殿，还能数到三重吗？',
      '从金色宝顶向下看，屋面一次落到檐口。',
      m ? 'hero-full' : 'editorial-left',
    ),
    c
      ? art(
          '04   /   对照',
          '三道檐口，一道檐口',
          '左边是祈年殿，右边是皇穹宇。接下来走进祈年殿，找一找檐下的圆。',
          roofs(),
          '轮廓示意   /   非测绘图',
        )
      : pause('04   /   转身', '走到檐下，圆还看得见吗？', '把视线从屋顶移到柱子之间。'),
    photo(
      1,
      '05   /   殿内',
      '柱子把视线带向穹顶',
      '先看近处的红柱，再顺着彩绘横梁向上找。柱间的空隙露出更远的一圈。',
    ),
    photo(
      4,
      '06   /   回到台阶',
      '屋顶与台基，上下呼应',
      '从中间的石阶向上看。白色栏杆和蓝色檐口都向两侧弯去。',
      'editorial-left',
    ),
    pause(
      '07   /   回望',
      c ? '再走一次中线' : '同一条轴，串起不同的圆',
      '脚下是台阶，两旁是柱列，头顶是逐层收拢的檐口。',
      true,
    ),
  ]
}

function build(topic, palette, question, answer, anchor, make, notes) {
  for (const v of versions) {
    const id = topic + v
    if (!active(id)) continue
    const draft = make(v !== 'A', v === 'C')
    const order =
      v === 'C' ? { power: [0, 1, 4, 5, 6, 2, 3, 7], sea: [0, 2, 3, 4, 5, 1, 6, 7] }[topic] : null
    const slides = order ? order.map((i) => draft[i]) : draft
    const narration = order ? order.map((i) => notes[i]) : notes
    const brief = slides[0].data.title + '，八页静态阅读稿'
    const audience = '首次接触主题的公众读者'
    const outline = {
      visualPlan: {
        audience,
        setting: '独立阅读',
        question,
        answer,
        requirements: [
          {
            id: 'scope',
            quote: brief,
            kind: 'constraint',
            scope: 'deck',
            verify: '核对八页阅读顺序与主题',
          },
        ],
      },
      slides: slides.map(({ data: d, imageSlots }, i) => {
        const [readerTask, kind, alternative] = imageSlots
          ? ['spatial', 'photo', '文字无法呈现实景细节']
          : d.chart
            ? ['compare-values', 'native-chart', '列表不能直观比较高度']
            : d.rows
              ? ['lookup', 'native-table', '柱形无法保留查找条件']
              : d.artwork
                ? ['spatial', 'illustration', '清单不能展示相对位置']
                : ['claim', 'statement', '图解会分散对主句的注意力']
        return {
          pageId: topic + (i + 1),
          title: d.title,
          purpose: d.title,
          layoutIntent: d.body,
          proofObject: {
            readerTask,
            kind,
            alternative,
            focus: d.title,
            proves: narration[i],
            reason: narration[i],
          },
          rhythm: i === 0 || i === 7 ? 'anchor' : d.rows ? 'dense' : 'breathing',
          visualDensity: d.rows ? 'high' : 'medium',
        }
      }),
    }
    const lock = {
      deckkit: { id: 'editorial-photo' },
      artDirection: {
        mode: 'experience',
        idea: answer,
        audience,
        visualAnchor: anchor,
        intentionalRestraint: '静态阅读，保留单页一个阅读焦点',
      },
      delivery: {
        notes: slides.map((s, i) => ({
          pageId: topic + (i + 1),
          text: [
            narration[i],
            sources[topic],
            ...Object.values(s.imageSlots ?? {}).map(
              (x) => photos.find((p) => p.entry.id === x).credit,
            ),
          ].join('\n'),
        })),
      },
    }
    save(id, {
      brief,
      outline,
      lock,
      content: { meta: { deckkit: 'editorial-photo', photoPalette: palette }, slides },
    })
    const assets = topic === 'temple' ? ['--assets', 'assets.json'] : []
    function call(file, args, phase) {
      const r = spawnSync(process.execPath, [join(cli, file + '.mjs'), ...args, ...assets], {
        cwd: out,
        env: { ...process.env, XDOC_FIELD_DATE: '2026-12-29' },
        encoding: 'utf8',
        maxBuffer: 10000000,
      })
      writeFileSync(join(out, id + phase + '.log'), r.stdout)
      writeFileSync(join(out, id + phase + '.err'), r.stderr)
      if (r.status !== 0) {
        console.error(id, phase, r.stderr.slice(-260), r.stdout.slice(0, 450))
        process.exitCode = 1
        return false
      }
      return true
    }
    if (
      call('express', ['prepare', '--draft', id + '.json', '--dir', id + 'p'], 'prep') &&
      call(
        'run',
        [
          '--deckkit',
          'editorial-photo',
          '--content',
          id + 'p/content.json',
          '--lock',
          id + 'p/deck_lock.json',
          '--run-dir',
          id,
          '--output',
          id + '.pptx',
          '--json',
        ],
        'run',
      )
    )
      console.log(id, 'passed')
  }
}
build(
  'temple',
  'saffron',
  '从哪里能看出圆形？',
  '同一条中轴连接台阶、檐口与柱列。',
  '蓝瓦檐口与白石栏杆',
  temple,
  [
    '站在轴线上看，台阶的尽头正对着宝顶。',
    '从近处的开口向远处追踪三道栏杆的弧度。',
    '檐口在两侧露出的长度不同，可以据此区分三层屋面。',
    '皇穹宇的单檐提供了对照，宝顶下只有一道檐口。',
    '换到室内视角，找一条能替代檐口的线。',
    '视线穿过近处红柱时，还能辨出后方柱列。',
    '再看封面原图，比较上下两组弧线的宽度。',
    '从台阶到檐口，站位不变也能看出一层层的圆。',
  ],
)
function dive(level, cover = false) {
  const x = cover ? 430 : 310 + level * 105,
    y = cover ? 542 : 318 + level * 130
  const a = [box('water', 'ink', 0, 0, 1000, 1000)]
  if (level < 2) {
    a.push(
      shape('blue', 'sea', [
        [0, 0],
        [1000, 0],
        [1000, 350],
        [0, level ? 310 : 865],
      ]),
    )
    for (let i = 0; i < 4; i++) {
      const u = 90 + i * 126
      a.push(
        shape('ray' + i, i % 2 ? 'line' : 'signal', [
          [u, 0],
          [u + 92 - i * 14, 0],
          [u + 245, level ? 167 : 600 - i * 63],
        ]),
      )
    }
  }
  a.push(
    shape('ledge', 'body', [
      [0, 510],
      [85, 575],
      [143, 799],
      [345, 955],
      [559, 1000],
      [0, 1000],
    ]),
  )
  if (level === 2)
    a.push(
      shape('beam', 'signal', [
        [x + 68, y - 19],
        [998, 230],
        [998, 813],
        [x + 68, y + 20],
      ]),
    )
  if (level > 0)
    a.push(
      shape('cliff', 'body', [
        [735, 1000],
        [829, 866],
        [873, 680],
        [947, 622],
        [1000, 442],
        [1000, 1000],
      ]),
    )
  const h = cover ? 66 : 139
  a.push(
    box('fin', 'mint', x - 93, y - h, 24, h * 2),
    box('mast', 'line', x - 18, y - h - 37, 28, 65),
    oval('capsule', 'mist', x, y, 84, h),
    oval('seal', 'ink', x + 32, y, 31, Math.round(h * 0.74)),
    oval('window', 'signal', x + 32, y, 21, Math.round(h * 0.52)),
  )
  return a
}
function sea(m, c) {
  const cap = 'NOAA   /   光照分区示意，深度不按比例'
  const stage = (i, l, t, b) =>
    art(
      l,
      t,
      b,
      m
        ? dive(i)
        : ['signal', 'sea', 'ink'].map((tone, j) =>
            box('zone' + j, tone, 0, j * 330, j === i ? 1000 : 723, 310),
          ),
      cap,
    )
  return [
    c
      ? art(
          'OCEAN   /   深海探索',
          '最后一束日光',
          '跟随潜器下沉，寻找日光消失的地方。',
          dive(1, true),
          cap,
          true,
        )
      : pause(
          'OCEAN   /   深海探索',
          '日光能潜多深？',
          '从表层到千米之下，看看太阳能照亮哪一段海水。',
          true,
        ),
    table(
      '地图   /   LIGHT',
      c ? '回看潜器经过的三段水层' : '下潜前，认清三段水层',
      '分界是近似值。水体的透明度会改变光能到达的深度。',
      [
        ['水层', '大致深度', '日光'],
        ['透光层', '海面至 200 米', '最充足'],
        ['弱光层', '200 至 1000 米', '迅速减弱'],
        ['无光层', '1000 米以下', '日光难以到达'],
      ],
    ),
    stage(
      0,
      '01   /   SUNLIGHT',
      c ? '抬头看，海面还亮着' : '透光层靠近海面',
      '在最上方约 200 米内，浮游植物可以借助阳光进行光合作用。',
    ),
    stage(
      1,
      '02   /   TWILIGHT',
      c ? '头顶只剩一线微光' : '弱光层里，日光迅速衰减',
      '越过约 200 米，微弱的日光已难以支持光合作用。',
    ),
    pause(
      '停一停   /   约 1000 米',
      '还能看见光，就有阳光吗？',
      '想象潜器打开探照灯。先看光束从哪里开始。',
      true,
    ),
    stage(
      2,
      '03   /   DARKNESS',
      c ? '这束光从潜器出发' : '无光层里也能开灯',
      '千米之下，日光几乎无法抵达。探照灯只能照亮前方一小片岩壁。',
    ),
    table('复盘   /   SOURCE', '把光源和亮度分开', '判断一束光来自哪里，先看它从哪个方向照进来。', [
      ['线索', '从哪里来', '观察范围'],
      ['海面亮斑', '上方的日光', '水面附近'],
      ['头顶微光', '衰减的日光', '弱光层'],
      ['前方光束', '潜器的灯', '灯前局部'],
    ]),
    pause(
      '返航   /   SURFACE',
      '有光，也可能身在深海',
      '先看光源，再判断深度。潜器开灯时，千米之下也能看清一块岩石。',
    ),
  ]
}
build(
  'sea',
  'azure',
  '日光和灯光怎样区分？',
  '由光源判断日光能否到达。',
  '潜器的圆窗与光束方向',
  sea,
  [
    '沿海面向下追踪光束，留意最后一次看见自然光的位置。',
    '把两个深度记作观察路标，实际水体并没有两条硬边界。',
    '表层的光为浮游植物提供能量。',
    '探测到光和有足够的光合作用条件是两个问题。',
    '如果明亮的起点在潜器上，应当把它归到哪一类？',
    '人工光照范围有限，岩壁以外仍可能一片漆黑。',
    '把观察到的方向和潜器的开灯记录放在一起判断。',
    '一次局部照明不足以说明阳光到达了这里。',
  ],
)
function section(step, depth) {
  const a = []
  function slab(id, x, y, w, h, tone, top) {
    if (!depth) a.push(box(id, tone, x, y, w, h))
    if (depth) {
      a.push(
        shape(id, tone, [
          [x, y],
          [x + w, y],
          [x + w + 38, y - 68],
          [x + w + 38, y + h - 68],
          [x + w, y + h],
          [x, y + h],
        ]),
        ...((step === 2 || step === 0) && id.startsWith('film')
          ? []
          : [
              shape(id + 'Top', top, [
                [x, y],
                [x + 38, y - 68],
                [x + w + 38, y - 68],
                [x + w, y],
              ]),
            ]),
      )
    }
  }
  slab('wafer', 66, 673, 788, 267, 'ink', 'body')
  function sides(id, y, h, tone, top, split) {
    if (split) {
      slab(id + 'L', 66, y, 310, h, tone, top)
      slab(id + 'R', 544, y, 310, h, tone, top)
    } else slab(id, 66, y, 788, h, tone, top)
  }
  sides('film', 587, 86, 'sea', 'accent', step >= 2)
  if (step < 3) sides('resist', 350, 237, 'signal', 'mist', step > 0)
  if (step === 0) {
    a.push(box('exposed', 'accent', 376, 350, 168, 237))
    if (depth)
      a.push(
        shape('exposedTop', 'accent', [
          [376, 350],
          [414, 282],
          [582, 282],
          [544, 350],
        ]),
      )
  }
  if (step === 0 && depth)
    for (let i = 0; i < 3; i++) {
      const x = 422 + i * 49
      a.push(
        shape('arrow' + i, 'accent', [
          [x, 16],
          [x + 8, 16],
          [x + 8, 131],
          [x + 19, 131],
          [x + 4, 192],
          [x - 11, 131],
          [x, 131],
        ]),
      )
    }
  return a
}
function chip(m, c) {
  const cap = '正胶工艺   /   局部剖面，非实际比例'
  const cut = (i, l, t, b) => art(l, t, b, section(i, m), cap)
  return [
    c
      ? art(
          'FAB   /   光刻与刻蚀',
          '一道槽怎样刻出来',
          '跟着中央的缺口，从胶层走到薄膜。',
          section(2, true),
          cap,
          true,
        )
      : pause(
          'FAB   /   光刻与刻蚀',
          '晶圆上的一道槽',
          '用正性光刻胶，在一层薄膜中留下图案。',
          true,
        ),
    table('图例   /   STACK', '先从下往上读', '以下只追踪一层图案。颜色标记材料，厚度经过放大。', [
      ['位置', '材料', '作用'],
      ['上层', '浅橙色正胶', '接收曝光图案'],
      ['中层', '棕色薄膜', '接受刻蚀'],
      ['底层', '深色晶圆', '承载薄膜'],
    ]),
    cut(
      0,
      '01   /   EXPOSE',
      c ? '光先改变中央的胶' : '曝光选中正胶的一段',
      '中央的深橙色标记曝光区。这里的正胶变得更容易被显影液溶解。',
    ),
    cut(
      1,
      '02   /   DEVELOP',
      c ? '缺口只到薄膜表面' : '显影去掉曝光区的胶',
      '中间的胶被洗去。沿着缺口往下看，棕色薄膜仍然连成一片。',
    ),
    cut(
      2,
      '03   /   ETCH',
      c ? '缺口再向下走一层' : '刻蚀移走露出的薄膜',
      '两侧的胶保护下方薄膜。中间没有遮挡，槽底露出深色晶圆。',
    ),
    pause(
      '判断   /   CHECK',
      '现在去掉剩下的胶，会留下什么？',
      '先忽略最上方的浅橙色，只看棕色薄膜是否还连在一起。',
    ),
    cut(
      3,
      '04   /   STRIP',
      '胶已去掉，槽还在',
      '棕色薄膜中央的开口保留下来。晶圆在下方仍然连续。',
    ),
    pause(
      '回看   /   TRANSFER',
      '同一个图案，先后落在两层材料上',
      '显影在胶上开窗，刻蚀再把开口转移到薄膜。',
      true,
    ),
  ]
}
build(
  'chip',
  'clay',
  '开口在哪一步进入薄膜？',
  '显影只开胶窗，刻蚀才去掉暴露的薄膜。',
  '中央开口与连续的底层',
  chip,
  [
    '这里只讨论一个理想化的图案转移过程。',
    '把底部连续的深色层当作比较基准。',
    '正胶和负胶的响应不同，本例只追踪正胶。',
    '显影后，中央仍能沿棕色层从左走到右。',
    '此时从顶部向下看，中央已没有薄膜覆盖。',
    '想象拿走左右两块保护层，再预测槽底会露出什么。',
    '对比显影后的剖面，观察同一位置少了哪一种材料。',
    '这只是单层示例，真实芯片需要反复形成许多层。',
  ],
)
function power(m, c) {
  const source = 'IEA   /   Global Energy Review 2025'
  function share(growth) {
    const label = growth ? '02   /   增量' : '01   /   总量'
    const title = growth ? '新增电量主要来自哪里？' : '全年电量有多少来自清洁电源？'
    const body = growth
      ? '可再生能源与核电贡献了全年发电增量的 80% 以上。'
      : '可再生能源与核电合计约占全年发电量的 40%。'
    const caption = growth ? 'IEA   /   2024 年全球发电增量' : 'IEA   /   2024 年全球发电总量'
    const a = []
    for (let i = 0; i < 5; i++) {
      const x = 10 + 198 * i
      a.push(box('part' + i, i < (growth ? 4 : 2) ? 'sea' : 'mint', x, 110, 184, 780))
    }
    if (growth)
      a.push(
        shape('beyond', 'sea', [
          [802, 110],
          [848, 500],
          [802, 890],
        ]),
      )
    return art(
      label,
      c ? (growth ? '增量中，超过五分之四' : '总量中，约五分之二') : title,
      body,
      m
        ? a
        : [
            box('total', 'mint', 0, 110, 1000, 780),
            box('share', 'sea', 0, 110, growth ? 800 : 400, 780),
            ...(growth
              ? [
                  shape('more', 'sea', [
                    [800, 110],
                    [846, 500],
                    [800, 890],
                  ]),
                ]
              : []),
          ],
      caption + (growth ? ' · 尖角表示超过' : ''),
    )
  }
  const values = [14, 8, 7]
  const names = ['水电', '风电', '光伏']
  return [
    pause(
      '全球能源转型   /   2024',
      c ? '两种份额，一场转型' : '全球电力从哪里来？',
      '把全年发电量和比上年多发的电分开看。这里的清洁电源指可再生能源与核电。',
      true,
    ),
    share(false),
    page(
      'Chart',
      'chart',
      '拆分   /   2024',
      '水电仍是最大的可再生电源',
      '三项都以全球全年发电量为分母。' + (m ? '' : '水电占比约 14%。'),
      {
        source,
        chart: { categories: names, series: [{ name: '占全球发电量（%）', values }] },
        ...(m ? { metric: '14%', unit: '水电占全球发电量' } : {}),
      },
    ),
    table(
      '查数   /   2024',
      '同一个分母，逐项比较',
      '均为全球发电量占比的近似值。这里只列三种可再生电源。',
      [['电源', '全年占比', '分母'], ...names.map((n, i) => [n, values[i] + '%', '全球发电量'])],
    ),
    pause(
      '换个问题   /   2024',
      c ? '从今年总量中减去去年总量' : '再看比上年多发的电',
      '2024 年全球发电量比上年增加超过 1200 太瓦时。接下来只看这部分增量。',
      true,
    ),
    share(true),
    table(
      '核对   /   2024',
      '同一组电源，两个分母',
      '清洁电源在增量中的份额更大。两行相减，得不到年度份额的变化。',
      [
        ['问题', '分母', '清洁电源份额'],
        ['全年发了多少', '全年总量', '约 40%'],
        ['同比多发多少', '同比增量', '超过 80%'],
      ],
    ),
    pause(
      '结论   /   2024',
      c ? '增长的主力，还没占到总量的一半' : '先问份额的分母',
      '清洁电源贡献了大部分新增电量。看全年供电结构时，仍要回到总量。',
    ),
  ]
}
build(
  'power',
  'indigo',
  '超过八成指的是哪一部分电量？',
  '清洁电源在新增电量中的份额超过八成。',
  '同一组电源，两个分母',
  power,
  [
    '观察发电量，不能把装机容量当作发电量。',
    '把全年发电量看作五份，可再生能源与核电合计约两份。',
    '水电占全球发电量的比例约为光伏的两倍。',
    '三种电源之外还有其他可再生电源，不能把三项之和当作可再生能源总份额。',
    '从今年总量减去去年总量，才得到用于下一页的分母。',
    '超过八成只是下限，尖角不代表一个确定的小数。',
    '要算年度份额变化，需要再查上一年的总量占比。',
    '比较转型速度与当前结构时，要分别说明统计范围。',
  ],
)
