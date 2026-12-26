import { planRouteContinuity } from './route-continuity.mjs'
import { routePathName } from './route-study.mjs'

// Rebuild from the current lock, never from the IDs of an earlier candidate.
export function routeChoreography(study) {
  const { focus, pages, adjacent } = planRouteContinuity(study)
  const ops = []
  for (const pair of adjacent) {
    const from = pages[pair.from - 1],
      to = pages[pair.to - 1]
    const slide = pair.to - 1
    const transition = { op: 'set-slide-transition', slide, advanceOnClick: true }
    // Only enlarge the original map. A logical handoff changes the meaning
    // of position, and a new photograph changes the subject of the view.
    if (
      from.view === 'comparison' &&
      to.view === 'overview' &&
      from.panels[0].kind === 'physical' &&
      to.panels[0].kind === 'physical' &&
      pair.retained.includes(focus)
    ) {
      for (const page of [from, to]) {
        const actors = page.panels
          .filter((p) => p.role === pair.role)
          .flatMap((p) => p.stations.filter((s) => s.id === focus))
        if (actors.length !== 1) throw Error('Expected one original route focus per slide')
        ops.push({
          op: 'set-shape',
          slide: page.slide - 1,
          shape: { name: actors[0].name },
          name: '!!route-' + focus,
        })
      }
      ops.push({ ...transition, kind: 'morph', morphMode: 'by-object', duration: 800 })
    } else {
      ops.push({ ...transition, kind: 'fade', duration: 300 })
    }
    if (to.view !== 'detail') continue
    // Keep the first station visible. Each arrival and its incoming arrow
    // share a start time. The next handoff starts when the prior one settles.
    const { stations } = to.panels[0]
    const animations = stations.slice(1).flatMap((station, i) => {
      const path = routePathName(slide, 0, stations[i].id, station.id)
      return [path, station.name].map((name, member) => ({
        shape: { name },
        effect: 'fade',
        duration: 350,
        delay: 0,
        trigger: i > 0 && member === 0 ? 'after-previous' : 'with-previous',
      }))
    })
    ops.push({ op: 'set-slide-animations', slide, mode: 'replace', animations })
  }
  return { schemaVersion: 'pptx-patch/v1', ops }
}

export function supportsRouteCreation(capabilities, feature, subset) {
  const entry = capabilities?.capabilityTruth?.entries?.find(
    (e) => e.feature === feature && e.subset === subset,
  )
  return (entry?.axes ? entry.axes.create?.status : entry?.status) === 'supported'
}

export function supportsRouteMotion(schema, capabilities, morph) {
  const operation = (op) => schema.operations?.find((o) => o.op === op)?.jsonSchema
  const transition = operation('set-slide-transition')?.$defs
  const animation = operation('set-slide-animations')?.$defs?.slideAnimationPatch
  return (
    supportsRouteCreation(capabilities, 'slide-animation', 'basic-shape-and-text-builds') &&
    supportsRouteCreation(capabilities, 'slide-transition', 'basic-editing') &&
    animation?.oneOf?.some(
      ({ properties }) =>
        properties?.effect?.enum?.includes('fade') &&
        ['with-previous', 'after-previous'].every((t) => properties.trigger?.enum?.includes(t)),
    ) &&
    transition?.transitionType?.enum?.includes('fade') &&
    (!morph ||
      (supportsRouteCreation(capabilities, 'slide-transition', 'morph-authoring') &&
        operation('set-shape')?.properties?.name?.type === 'string' &&
        capabilities.pptxSubcommands?.includes('morph-check') &&
        transition.transitionType.enum.includes('morph') &&
        transition.morphMode?.enum?.includes('by-object')))
  )
}

function verifyPair(report, continuity, slide) {
  const pair = report.pairs?.[0]
  const match = pair?.matched?.[0]
  const actor = (i) => continuity.pages[i].panels[0].stations.find((s) => s.id === continuity.focus)
  const original = actor(slide - 1),
    enlarged = actor(slide)
  if (
    report.schemaVersion !== 'pptx-morph-check/v1' ||
    report.status !== 'success' ||
    report.scope !== 'explicit-pair' ||
    report.pairs?.length !== 1 ||
    pair?.fromSlide?.slideNumber !== slide ||
    pair.toSlide?.slideNumber !== slide + 1 ||
    pair.transition?.kind !== 'morph' ||
    pair.transition.morphMode !== 'by-object' ||
    pair.findings?.length !== 0 ||
    pair.explicitNameCount !== 1 ||
    pair.matched?.length !== 1 ||
    match.name !== '!!route-' + continuity.focus ||
    match.name !== original.name ||
    match.name !== enlarged.name ||
    match.fromShape?.shapeId !== original.objectId ||
    match.toShape?.shapeId !== enlarged.objectId ||
    match.typeChanged !== false ||
    match.textChanged !== false ||
    match.geometryChanged !== true
  )
    throw Error('Route Morph pair does not match the original focus')
}

function matchesTransition(actual, expected) {
  if (!expected) return !actual
  return (
    actual?.kind === expected.kind &&
    actual.durationMs === expected.duration &&
    actual.advanceOnClick === true &&
    !Object.hasOwn(actual, 'advanceAfterMs') &&
    (expected.kind !== 'morph' ||
      (actual.morphMode === expected.morphMode &&
        actual.extensionWrapped === true &&
        actual.fallbackKind === 'fade'))
  )
}

export function verifyRouteMotion(continuity, inspect, choreography, morphCheck) {
  if (inspect.slides.length !== continuity.pages.length)
    throw Error('Route motion page count changed')
  const pages = []
  for (const [i, page] of inspect.slides.entries()) {
    const ops = choreography.ops.filter((o) => o.slide === i)
    const expected = ops.find((o) => o.op === 'set-slide-transition')
    const actual = page.transition
    if (!matchesTransition(actual, expected))
      throw Error('Route transition drift on slide ' + (i + 1))
    if (actual?.kind === 'morph') verifyPair(morphCheck(i, i + 1), continuity, i)

    const builds = ops.find((o) => o.op === 'set-slide-animations')?.animations ?? []
    if (page.animations?.length !== builds.length) throw Error('Route reveal count changed')
    let start = 0
    const reveals = builds.map((build, j) => {
      const effect = page.animations[j]
      const name = build.shape.name
      const targets = page.shapes.filter((s) => s.name === name)
      // inspect reports the resolved offset in this automatic sequence.
      if (build.trigger === 'after-previous') start += builds[j - 1].duration
      if (
        targets.length !== 1 ||
        effect.targets?.length !== 1 ||
        effect.targets[0].shapeId !== targets[0].id ||
        effect.targets[0].shapeName !== name ||
        effect.order !== j ||
        (effect.repeat ?? 1) !== 1 ||
        (effect.autoReverse ?? false) !== false ||
        effect.phase !== 'entrance' ||
        effect.effect !== build.effect ||
        effect.trigger !== build.trigger ||
        effect.durationMs !== build.duration ||
        effect.delayMs !== start
      )
        throw Error('Route reveal target or timing changed: ' + name)
      return { name, objectId: targets[0].id, startMs: start, durationMs: build.duration }
    })
    pages.push({
      slide: i + 1,
      transition: actual?.kind ?? null,
      durationMs: actual?.durationMs ?? 0,
      reveals,
    })
  }
  return pages
}
