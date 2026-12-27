import { readFileSync, writeFileSync } from 'node:fs'
import { verifyRouteStudy } from './route-readback.mjs'
import {
  routeChoreography,
  supportsRouteCreation,
  supportsRouteMotion,
  verifyRouteMotion,
} from './route-motion.mjs'
import { createAssetContext } from '../assets/asset-manifest.mjs'
import { isRouteStudy, verifyStudyPhoto } from './route-study.mjs'
import { isProductStudy } from './product-study.mjs'
import { verifyRequestObjects, verifyStableObjects } from './request-readback.mjs'
import { requestPrompts } from './request-story.mjs'
import { directedStory } from './story-links.mjs'
import { verifyStoryLinks } from './link-readback.mjs'
import { verifyRequestSource } from './request-delivery.mjs'

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'))

// Resolve opt-in story requirements once. Read the lock and evidence at each
// gate so a change during the run cannot reuse the initial verification.
export function storyDelivery(args, content, artifacts) {
  const route = isRouteStudy(content)
  const directed = directedStory(content)
  const diagramArrows = content.slides?.some((s) =>
    ['process', 'cycle', 'mechanism'].includes(s.data?.diagram?.kind),
  )
  const buildArgs = []
  if (route) buildArgs.push('--route-lock', args.lock)
  if (isProductStudy(content)) buildArgs.push('--product-lock', args.lock)

  function checkCapabilities(capabilities, gate, run) {
    if (route) {
      const study = readJson(args.lock).routeStudy
      const { photo } = study.task
      if (args.choreography) {
        const morph = routeChoreography(study).ops.some((o) => o.kind === 'morph')
        const schema = run({
          name: 'route-motion-schema',
          bin: args.xdocBin,
          args: [
            'schema',
            '--mode',
            'ops',
            '--ops',
            'set-slide-animations,set-slide-transition,set-shape',
            '--minimal',
          ],
          artifact: artifacts.routeMotionSchema,
        })
        gate('route-motion-authoring', supportsRouteMotion(schema, capabilities, morph), {
          message: 'The selected route choreography requires native entrances and transitions.',
        })
      }
      const features = photo ? ['shape', 'media'] : ['shape']
      for (const feature of features) {
        gate(
          'route-' + feature + '-authoring',
          supportsRouteCreation(capabilities, feature, 'native-authoring'),
          {
            message: 'The static route study requires supported native ' + feature + ' creation.',
          },
        )
      }
    }
    if (directed || route || diagramArrows) {
      const arrow = capabilities?.connectorArrows?.['add-connector']
      gate(
        'native-arrow-contract',
        arrow?.headEnd?.types?.includes('none') &&
          arrow.tailEnd?.types?.includes('triangle') &&
          arrow.tailEnd?.widths?.includes('large'),
        {
          message:
            'This story needs add-connector.line.headEnd and tailEnd. Use an xdoc build that discloses native arrows.',
        },
      )
    }
  }

  function checkAssets() {
    if (route) {
      const { photo } = readJson(args.lock).routeStudy.task
      if (photo) verifyStudyPhoto(photo, createAssetContext(readJson(args.assets), args.assets))
    }
  }

  function checkReadback(revision, gate, run) {
    if (route) {
      const study = readJson(args.lock).routeStudy
      const inspect = readJson(artifacts.designInspect)
      const { counts, continuity } = verifyRouteStudy(
        artifacts.candidate,
        inspect,
        readJson(artifacts.patch),
        study,
      )
      if (args.choreography) {
        continuity.motion = verifyRouteMotion(
          continuity,
          inspect,
          routeChoreography(study),
          (from, to) =>
            run({
              name: 'route-morph-check',
              bin: args.xdocBin,
              args: [
                'pptx',
                'morph-check',
                artifacts.candidate,
                '--from-slide',
                String(from),
                '--to-slide',
                String(to),
                '--json',
              ],
              artifact: artifacts.routeMorph,
            }),
        )
        gate('route-motion-readback', true, { pages: continuity.motion.length })
      }
      writeFileSync(artifacts.routeContinuity, JSON.stringify(continuity, null, 2) + '\n', {
        flag: 'wx',
      })
      gate('route-readback', true, { ...counts, focus: continuity.focus })
    }
    if (revision)
      verifyStableObjects(revision.inspect, readJson(artifacts.designInspect), revision.changed)
    if (args.requestSource)
      gate(
        'request-readback',
        true,
        verifyRequestObjects(artifacts.candidate, readJson(artifacts.patch)),
      )
    if (directed) {
      try {
        const counts = verifyStoryLinks(
          artifacts.candidate,
          readJson(args.lock),
          readJson(artifacts.patch),
        )
        gate('native-arrow-readback', true, counts)
      } catch (err) {
        gate('native-arrow-readback', false, { message: err.message })
      }
    }
  }

  function reviewPrompts() {
    return args.requestSource ? requestPrompts(verifyRequestSource(args, artifacts)) : []
  }

  return { buildArgs, checkCapabilities, checkAssets, checkReadback, reviewPrompts }
}
