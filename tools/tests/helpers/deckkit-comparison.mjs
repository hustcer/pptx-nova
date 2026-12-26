// Matched four-page excerpts. One set of titles, observations and decisions
// per subject. Only presentations of those facts depend on the kit.
export const groups = [
  ['sky-compass', 'amber-ledger'],
  ['blue-research', 'clear-impact'],
  ['warm-clay'],
]
export function brief(id, topic, edit = false) {
  const [subject, unit, labels, actions] =
    topic === 'orders'
      ? [
          'Order flow',
          'orders',
          ['Supply', 'Returns', 'Direct'],
          ['Restock', 'Call buyers', 'Check returns'],
        ]
      : [
          'Museum visits',
          'visits',
          ['Closures', 'Weather', 'Schools'],
          ['Reopen halls', 'Add shelters', 'Call schools'],
        ]

  const source = 'Source: synthetic pilot log',
    period = 'Jan to Jun',
    basis = 'Monthly totals',
    subtitle = 'June plan follows five observed months'
  const titles = [
    subject,
    'April marks the low point',
    labels[0] + ' leads the decline',
    actions[0] + ' first',
  ]
  const sections = ['Review', 'Trend', 'Scenario', 'Action']
  const start = 100,
    end = edit ? 80 : 88,
    values = topic === 'orders' ? [102, 96, 100, 76, 84, 92] : [93, 89, 98, 76, 84, 92]
  const points = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun plan'].map((label, i) => ({
    label,
    value: values[i],
  }))
  // Independent planning scenario, separate from observed history.
  const drivers = labels.map((label, i) => ({ label, value: [-10, -6, edit ? -4 : 4][i] }))
  const caption = 'Scenario only · ' + unit,
    equation = '100 − 10 − 6 ' + (edit ? '−' : '+') + ' 4 = ' + end
  const notes = [
    { heading: 'April', body: '76 ' + unit + ' in April.' },
    { heading: 'May', body: 'May reached 84 ' + unit + ', up eight from April.' },
  ]
  const targets = [
    ['Apr', 76],
    ['May', 84],
    ['Jun plan', 92],
  ]
  const metrics = targets.map(([label, v]) => ({ label, value: String(v), unit }))
  const owners = ['Lee', 'Sam', 'Pat'],
    dates = ['1 Jun', '5 Jun', '9 Jun']
  const tasks = actions.map((request, i) => ({
    request,
    owner: owners[i],
    date: dates[i],
    rationale: 'Address the ' + labels[i].toLowerCase() + ' change in June.',
    consequence: 'Delay to July',
  }))
  const verdicts = [titles[1], 'June plan is 92 ' + unit, equation, 'Lee leads the first action']
  const seriesName = subject,
    trend = { seriesName, unit, points, notes }
  const [openingLabel, closingLabel] = ['Old plan', 'New plan']
  const bridge = { openingLabel, closingLabel, opening: start, closing: end, unit, drivers }
  const changes = { startLabel: openingLabel, endLabel: closingLabel, start, end, unit }
  const make = (type, i, data) => ({
    type: type + 'Slide',
    data: { title: titles[i], source, ...data },
  })
  const common = (i) => ({ period, section: sections[i], verdict: verdicts[i] })
  const colLabels = ['Driver', 'Change', 'Owner', 'Date', 'Status']
  const rows = drivers.map((d, i) => [
    d.label,
    String(d.value),
    owners[i],
    dates[i],
    d.value < 0 ? 'Review' : 'Ready',
  ])
  const steps = tasks.map((t) => ({ title: t.request, body: t.owner + ' · ' + t.date }))
  let slides
  if (id === 'sky-compass') {
    const s = (name, i, d) =>
      make('sky' + name, i, { ...common(i), basis: i === 2 ? caption : basis, ...d })
    slides = [
      s('Cover', 0, {
        description: subtitle,
        metrics: targets.map(([label, actual]) => ({ label, actual, target: 100, unit })),
        masthead: period,
        reportLabel: 'Pilot',
      }),
      s('Trend', 1, { ...trend, boundaryIndex: 4, observedLabel: 'Observed', planLabel: 'Plan' }),
      s('Bridge', 2, {
        ...bridge,
        notes: [
          { heading: labels[0], body: 'Largest negative change.' },
          { heading: 'Scope', body: caption },
        ],
      }),
      s('Decisions', 3, {
        headers: ['Action', 'Reason', 'Owner / date', 'Delay'],
        items: tasks,
        commitment: 'Review all three actions on 9 Jun.',
      }),
    ]
  } else if (id === 'amber-ledger') {
    const s = (name, i, d) =>
      make('amber' + name, i, { ...common(i), subtitle: i === 2 ? caption : subtitle, ...d })
    slides = [
      s('Cover', 0, {
        edition: '06',
        description: basis,
        metadata: targets.map(([label, v]) => ({ label, value: v + ' / 100 ' + unit })),
      }),
      s('Trend', 1, { ...trend, annotation: { from: 3, to: 4, text: 'May recovery' } }),
      s('Bridge', 2, {
        ...changes,
        seriesName,
        steps: drivers.map((v, i) => ({ ...v, focus: i === 0 })),
        baseline: 0,
        analysis: caption,
        tableColumns: ['Month', 'Actual', 'Target'].map((label, i) => ({
          label,
          weight: i ? 1 : 3,
          align: i ? 'right' : 'left',
        })),
        tableRows: [
          ['Apr', '76', '100'],
          ['May', '84', '100'],
        ],
        tableNote: basis,
      }),
      s('Decisions', 3, {
        headers: ['Action', 'Reason', 'Delay', 'Owner / date'],
        items: tasks.map(({ owner, date, ...t }) => ({ ...t, deadline: owner + ' · ' + date })),
        closing: 'Review all three actions on 9 Jun.',
      }),
    ]
  } else if (id === 'blue-research') {
    const s = (name, i, d) =>
      make('research' + name, i, {
        eyebrow: sections[i],
        period,
        subtitle: i === 2 ? caption : subtitle,
        ...(i ? { reportTitle: subject, verdict: verdicts[i], synthesisLabel: 'Finding' } : {}),
        ...d,
      })
    slides = [
      s('Cover', 0, {
        edition: '06',
        masthead: 'Pilot',
        editionLabel: 'Issue',
        disclosure: verdicts[0],
      }),
      s('Evidence', 1, {
        chart: {
          kind: 'column',
          unit,
          categories: points.map((p) => p.label),
          series: [{ name: subject, values }],
          forecastFrom: 4,
          phaseLabel: subtitle,
        },
        notes,
        metric: { value: '76', label: 'April' },
      }),
      s('Bridge', 2, {
        ...bridge,
        drivers: drivers.map((v, i) => ({ ...v, body: tasks[i].rationale })),
      }),
      s('Findings', 3, {
        items: tasks.map((t, i) => ({
          heading: t.request,
          body: t.owner + ' · ' + t.date,
          emphasis: t.owner,
          evidence: t.rationale,
          icon: ['door', 'clipboard-check', 'layout'][i],
        })),
      }),
    ]
  } else if (id === 'clear-impact') {
    const s = (name, i, d) =>
      make('impact' + name, i, {
        document: subject,
        section: sections[i],
        ...(i ? { subtitle: i === 2 ? caption : subtitle } : {}),
        ...d,
      })
    slides = [
      s('Overview', 0, {
        highlight: verdicts[0],
        verdict: verdicts[1],
        description: subtitle,
        sections: sections.slice(1).map((label, i) => ({ label, reference: '0' + (i + 2) })),
        metrics,
      }),
      s('Chart', 1, {
        ...trend,
        notes: notes.map(({ heading: label, body }) => ({ label, body })),
        summary: verdicts[1],
      }),
      s('Variance', 2, { ...changes, drivers, explanation: equation }),
      s('Decisions', 3, {
        items: tasks.map(({ request: ask, owner, date: due, rationale: impact }) => ({
          ask,
          impact,
          owner,
          due,
        })),
        consequence: verdicts[3],
      }),
    ]
  } else if (id === 'warm-clay') {
    const s = (name, i, d) =>
      make('clay' + name, i, {
        section: sections[i],
        subtitle: i === 2 ? caption : period,
        verdict: i === 1 ? notes[0].body : verdicts[i],
        ...d,
      })
    const stats = metrics.slice(0, 2).map((v, i) => ({ ...v, note: basis, focus: i === 0 }))
    slides = [
      s('Cover', 0, {
        quote: titles[3],
        description: basis,
        metrics: stats,
        assetLabel: 'Pilot',
        assetCaption: period,
      }),
      s('Chart', 1, {
        seriesName,
        unit,
        points: points.slice(0, 4),
        caption: basis,
        analysisLabel: 'April',
        analysis: notes[0].body,
        conclusion: stats[0],
      }),
      s('Status', 2, {
        columns: colLabels.map((label) => ({
          label,
          weight: 1.5,
          kind: label === 'Status' ? 'status' : 'text',
        })),
        rows: rows.map((cells) => ({
          cells,
          status: cells.at(-1) === 'Review' ? 'attention' : 'normal',
        })),
        tableNote: caption,
      }),
      s('Process', 3, { metrics: stats, steps }),
    ]
  } else throw Error('Unknown kit')
  return { meta: { deckkit: id, designScope: 'excerpt' }, slides }
}
