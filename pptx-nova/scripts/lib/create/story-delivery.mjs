import { readFileSync } from 'node:fs'
import { verifyRouteStudy } from './route-readback.mjs'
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
  const buildArgs = []
  if (route) buildArgs.push('--route-lock', args.lock)
  if (isProductStudy(content)) buildArgs.push('--product-lock', args.lock)

  function checkCapabilities(capabilities, gate) {
    if (route) {
      const { photo } = readJson(args.lock).routeStudy.task
      const features = photo ? ['shape', 'media'] : ['shape']
      for (const feature of features) {
        const entry = capabilities?.capabilityTruth?.entries?.find(
          (e) => e.feature === feature && e.subset === 'native-authoring',
        )
        const status = entry?.axes ? entry.axes.create?.status : entry?.status
        gate('route-' + feature + '-authoring', status === 'supported', {
          message: 'The static route study requires supported native ' + feature + ' creation.',
        })
      }
    }
    if (directed || route) {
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

  function checkReadback(revision, gate) {
    if (route) {
      const { views } = readJson(args.lock).routeStudy
      gate(
        'route-readback',
        true,
        verifyRouteStudy(
          artifacts.candidate,
          readJson(artifacts.designInspect),
          readJson(artifacts.patch),
          views,
        ),
      )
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
