import { assessVisualPlan } from '../../../pptx-nova/scripts/lib/create/visual-plan.mjs'

export const brief =
  'Brief ferry dispatchers on the longest waits, then help them look up individual departures.'
const gates = ['A', 'B', 'C', 'D']
const departures = ['07:05', '07:20', '07:35', '07:50']
const days = [
  ['Monday', [8, 20, 12, 5], 'Watch the queue at B before assigning the relief crew.'],
  ['Tuesday', [10, 8, 20, 6], 'The pressure moves east to gate C.'],
  ['Wednesday', [20, 6, 5, 9], 'Move the relief crew back to the west entrance.'],
  ['Thursday', [9, 17, 14, 11], 'Check the second departure before releasing the crew.'],
  ['Friday', [18, 13, 11, 8], 'Confirm the third departure before the crew changes.'],
  ['Saturday', [8, 10, 12, 16], 'Verify the last sailing before closing the queue.'],
]

// One frozen source. Split the same category labels into cells for exact lookup.
export function dispatch(arm, lookupValues) {
  const outline = {
    visualPlan: {
      schemaVersion: 'pptx-nova-visual-plan/v1',
      audience: 'Ferry dispatchers',
      setting: 'Shift handoff',
      question: 'Where is relief needed and how long will a given departure wait?',
      answer: 'Peak demand moves between gates. Read dispatch times by gate.',
      requirements: [],
    },
    slides: [],
  }
  const kit = 'editorial-photo'
  const content = { meta: { deckkit: kit }, slides: [] }
  const queries = []
  days.forEach(([day, original, note], i) => {
    const values = lookupValues?.[i - 3] ?? original
    const lookup = i >= 3,
      table = arm === 'B' && lookup
    const pageId = 'day-' + (i + 1)
    const gate = gates[lookup ? i - 2 : values.indexOf(Math.max(...values))]
    if (lookup) queries.push({ page: i + 1, gate, correct: values[gates.indexOf(gate)] })
    const title = day + ' waits'
    const common = { label: 'FERRY DRILL  /  0' + (i + 1), title, body: note }
    const fields = ['Gate', 'Start', 'Minutes']
    const rows = [fields, ...values.map((n, j) => [gates[j], departures[j], String(n)])]
    content.slides.push({
      pageId,
      ...(table
        ? {
            type: 'photoTableSlide',
            layoutId: 'table',
            data: {
              ...common,
              rows: rows.map(([item, start, duration]) => ({ item, start, duration })),
            },
          }
        : {
            type: 'photoChartSlide',
            layoutId: 'chart',
            data: {
              ...common,
              source: fields.slice(0, 2).join(' / '),
              chart: {
                categories: rows.slice(1).map(([g, t]) => g + ' ' + t),
                series: [{ name: fields[2], values }],
              },
            },
          }),
    })
    outline.slides.push({
      pageId,
      purpose: lookup
        ? `How long is the wait at ${gate} on ${day}?`
        : `Where does the queue peak on ${day}?`,
      proofObject: {
        kind: table ? 'native-table' : 'native-chart',
        readerTask: lookup ? 'lookup' : 'compare-values',
        proves: `Gate ${gate} has a ${values[gates.indexOf(gate)]} minute wait on ${day}`,
        focus: table ? 'the row for gate ' + gate : 'the bar for gate ' + gate,
        alternative: table
          ? 'A route diagram shows order but omits precise waits.'
          : 'A grid would hide the relative heights.',
        ...(lookup && !table
          ? { reason: 'The control preserves a common chart layout across the full week.' }
          : {}),
      },
      layoutIntent: table
        ? 'Follow the gate to the departure time, then read the last column.'
        : 'Scan bar heights, then read the gate under the selected bar.',
      rhythm: i % 3 ? 'dense' : 'anchor',
      visualDensity: 'medium',
    })
  })
  const { planSha256 } = assessVisualPlan(outline, brief)
  const lock = {
    schemaVersion: 'pptx-nova-deck-lock/v1',
    mode: 'express',
    canvas: { format: 'ppt169' },
    deckkit: { id: kit },
    artDirection: {
      mode: 'read',
      audience: 'Ferry dispatchers',
      idea: 'Hold gate order constant',
      visualAnchor: 'Use the print room sample’s ink and left-hand titles',
      intentionalRestraint: 'No decorative pictures',
    },
    outline,
    visualPlanSha256: planSha256,
    slides: outline.slides.map((s, i) => ({
      ...s,
      slideType: content.slides[i].type,
      title: content.slides[i].data.title,
    })),
  }
  return { content, lock, queries }
}
