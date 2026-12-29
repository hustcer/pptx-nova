// Example only. Derive a new silhouette and endpoints from the next subject.
export function lighthouse(alt = false) {
  const ink = '112F3A',
    night = '09252F',
    cream = 'FCF4DC',
    fog = 'D8E5DB',
    blue = '37737D',
    red = 'CC4125',
    warm = 'FF8756',
    gold = 'FFC566',
    ice = '79D2CF'
  let objects, n
  const begin = (background) => {
    n = 0
    objects = []
    return { background, objects }
  }
  function txt(name, text, x, y, size, color = ink, w = 1150, bold = false, face = 'Songti SC') {
    objects.push({
      name,
      text,
      box: [x, y, Math.min(1590 - x, w), Math.ceil(size * 2.16)],
      color,
      size,
      font: 'Georgia',
      eastAsian: face,
      bold,
    })
  }
  function path(id, color, ps) {
    const xs = ps.flatMap((a) => a.filter((_, i) => i % 2 === 0)),
      ys = ps.flatMap((a) => a.filter((_, i) => i % 2))
    const x = Math.min(...xs),
      y = Math.min(...ys)
    objects.push({
      name: id + '-' + ++n,
      color,
      box: [x, y, Math.max(...xs) - x, Math.max(...ys) - y],
      path: [
        ...ps.map((p, i) => [
          i === 0 ? 'M' : p.length === 6 ? 'C' : 'L',
          ...p.map((v, j) => v - (j % 2 ? y : x)),
        ]),
        ['Z'],
      ],
    })
  }
  function box(c, x, y, w, h) {
    path('block', c, [
      [x, y],
      [x + w, y],
      [x + w, y + h],
      [x, y + h],
    ])
  }
  function dot(c, x, y, r) {
    const k = Math.round(0.55 * r)
    path('lens', c, [
      [x - r, y],
      [x - r, y - k, x - k, y - r, x, y - r],
      [x + k, y - r, x + r, y - k, x + r, y],
      [x + r, y + k, x + k, y + r, x, y + r],
      [x - k, y + r, x - r, y + k, x - r, y],
    ])
  }
  function tower(x, y, s, light = false) {
    const p = (id, c, ...ps) =>
      path(
        id,
        c,
        ps.map((row) => row.map((a, i) => Math.round(a * s + (i % 2 ? y : x)))),
      )
    const d = light ? fog : ink,
      r = light ? warm : red
    for (const [a, b, u, v] of [
      [-124, -65, 34, 39],
      [-12, 44, 44, 49],
      [100, 150, 55, 62],
    ])
      p('masonry', light ? fog : 'E0C896', [-u, a], [u, a], [v, b], [-v, b])
    p('stripe', r, [-38, -65], [39, -65], [44, -12], [-44, -12])
    p('stripe', r, [-49, 44], [50, 44], [55, 100], [-55, 100])
    p('door', light ? blue : ink, [-21, 150], [-21, 120], [-21, 106, 2, 106, 2, 120], [2, 150])
    p('gallery', d, [-53, -130], [53, -130], [53, -118], [-53, -118])
    p('lantern', d, [-28, -130], [-28, -171], [28, -171], [28, -130])
    p('lens', gold, [-21, -136], [-21, -165], [21, -165], [21, -136])
    p('roof', r, [-39, -170], [0, -197], [39, -170])
    p('finial', d, [-2, -194], [0, -220], [3, -194])
    for (let i = -50; i <= 50; i += 20)
      p('rail', d, [i, -129], [i, -149], [i + 2, -149], [i + 2, -129])
    p('rim', d, [-51, -150], [52, -150], [52, -147], [-51, -147])
  }
  function gull(x, y, c) {
    path('tern', c, [
      [x, y],
      [x + 12, y - 6, x + 30, y - 3, x + 40, y + 6],
      [x + 47, y - 9, x + 70, y - 15, x + 84, y - 13],
      [x + 61, y - 9, x + 46, y, x + 40, y + 16],
      [x + 28, y + 4, x + 15, y + 2, x, y],
    ])
  }
  function sea() {
    path('coast', blue, [
      [0, 719],
      [244, 658, 450, 715, 662, 673],
      [984, 612, 1290, 732, 1600, 647],
      [1600, 900],
      [0, 900],
    ])
    path('rocks', ink, [
      [460, 803],
      [770, 745],
      [801, 698],
      [900, 682],
      [943, 636],
      [1041, 604],
      [1242, 610],
      [1300, 633],
      [1378, 633],
      [1494, 707],
      [1600, 700],
      [1600, 900],
      [460, 900],
    ])
    path('swell', night, [
      [0, 798],
      [385, 690, 650, 836, 883, 767],
      [1116, 704, 1331, 841, 1600, 721],
      [1600, 900],
      [0, 900],
    ])
    for (let j = 0; j < 9; j++) {
      let x = 72 + j * 163,
        y = 813 + (j % 3) * 23
      path('foam', blue, [
        [x, y],
        [x + 41, y - 16, x + 104, y - 10, x + 150, y - 4],
        [x + 94, y - 7, x + 50, y - 8, x, y],
      ])
    }
  }
  const head = (t, c) => txt('folio', t, 88, 58, 14, c, 1000, true, 'PingFang SC')
  function cover(alt) {
    let page = begin(alt ? night : cream)
    if (!alt) {
      dot(gold, 1180, 365, 262)
      tower(1130, 435, 1.28)
      sea()
      gull(776, 315, ink)
      gull(704, 366, ink)
      gull(1412, 144, ink)
    } else {
      box(blue, 845, 0, 755, 900)
      dot(night, 1222, 445, 330)
      tower(1222, 416, -1.46, true)
    }
    const c = alt ? cream : ink
    head('光学手记      /      CAMERA OBSCURA', alt ? ice : blue)
    txt('title', '暗箱里的', 83, 184, 83, c, 700, true)
    txt('tower', '倒立灯塔', 83, 371, 83, alt ? warm : red, 700, true)
    txt('lead', '光走直线，为什么像会倒过来？', 91, 607, 23, c, 720, false, 'PingFang SC')
    return page
  }
  function rays(alt) {
    let page = begin(alt ? cream : night),
      c = alt ? ink : cream
    if (!alt) {
      box(ink, 800, 0, 800, 900)
    }

    txt('title', '灯顶的光，落在屏幕下方。', alt ? 640 : 85, 112, 36, c, 855, true)
    let y = alt ? 475 : 490
    if (!alt) {
      path('ceiling', '214450', [
        [800, 222],
        [1420, 222],
        [1532, 285],
        [905, 285],
      ])
      path('floor', '214450', [
        [800, 758],
        [1420, 758],
        [1532, 695],
        [905, 695],
      ])
      path('screen', cream, [
        [1112, 233],
        [1450, 275],
        [1450, 690],
        [1112, 748],
      ])
      path('slot', blue, [
        [800, 222],
        [905, 285],
        [905, 449],
        [800, 477],
      ])
      path('slot', blue, [
        [800, 503],
        [905, 531],
        [905, 695],
        [800, 758],
      ])
    } else {
      dot(gold, 250, 430, 196)
      box(ink, 88, 654, 335, 112)
      box(ink, 0, 0, 590, 102)
    }
    txt('folio', '光路      /      CROSS SECTION', 88, 58, 14, ice, 450, true, 'PingFang SC')
    tower(250, y, 1, !alt)
    tower(1280, y, -(1280 - 800) / (800 - 250), false)
    for (const [sign, hue] of [
      [-1, alt ? red : warm],
      [1, alt ? blue : ice],
    ]) {
      let a = y + sign * 150,
        b = y - sign * Math.round((150 * (1280 - 800)) / (800 - 250))
      path('ray', hue, [
        [250, a - 2],
        [1280, b - 2],
        [1280, b + 2],
        [250, a + 2],
      ])
      dot(hue, 250, a, 8)
      dot(hue, 1280, b, 8)
    }
    for (const z of [223, 502]) box(c, 792, z + (alt ? -15 : 0), 16, 255)
    dot(c, 800, y, 5)
    txt('object', '实物', 201, alt ? 688 : 708, 19, cream, 160)
    txt('hole', '小孔', 767, alt ? 758 : 773, 19, c, 150)
    txt('image', '屏上的像', 1214, alt ? 688 : 775, 19, c, 300)
    return page
  }
  function end(alt) {
    const page = begin(alt ? ink : cream),
      c = alt ? cream : ink
    head('观察      /      OBSERVATION', alt ? ice : blue)
    if (!alt) {
      dot(ink, 1230, 440, 275)
      tower(1230, 410, -1.18, true)
    } else {
      tower(224, 445, 0.95, true)
      tower(1390, 443, -0.95, true)
    }
    let x = alt ? 420 : 80
    txt('question', '挡住灯顶，', x, 247, 65, c, 778, true)
    txt('where', '哪一端会暗？', x, 399, 65, alt ? warm : red, 780, true)
    txt('hint', '从屏幕往回看，沿直线穿过小孔。', x + 6, 603, 22, c, 730, false, 'PingFang SC')
    return page
  }
  return { slides: [cover(alt), rays(alt), end(alt)] }
}
