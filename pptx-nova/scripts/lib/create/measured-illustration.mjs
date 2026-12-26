// Native study profile. The caller owns the measurement scale, layout and ink roles.
export function lampProfile({ slide, name, box, extended, line }) {
  const [x, y, w, h] = box
  const { color, width } = line
  if (!box.every(Number.isFinite) || w <= 0 || h <= 0)
    throw Error('Invalid measured profile bounds')
  const points = [
    [
      [6, 100],
      [63, 100],
      [60, 96],
      [9, 96],
      [6, 100],
    ],
    extended
      ? [
          [29, 96],
          [13, 47],
          [40, 18],
        ]
      : [
          [29, 96],
          [11, 35],
          [40, 18],
        ],
    [
      [49, 0],
      [71, 0],
      [80, 18],
      [40, 18],
      [49, 0],
    ],
    [
      [88, 0],
      [100, 0],
    ],
    [
      [94, 0],
      [94, 100],
    ],
    [
      [88, 100],
      [100, 100],
    ],
  ]
  const inch = (v) => Number(v.toFixed(5)) + 'in'
  return [
    {
      op: 'add-freeform',
      slide,
      name,
      x: inch(x),
      y: inch(y),
      w: inch(w),
      h: inch(h),
      path: {
        width: 10000,
        height: 10000,
        commands: points.flatMap((path) =>
          path.map(([a, b], j) => ({ type: j ? 'line' : 'move', x: a * 100, y: b * 100 })),
        ),
      },
    },
    {
      op: 'set-shape',
      slide,
      shape: { name },
      fill: { type: 'none' },
      line: { color, width },
    },
  ]
}
