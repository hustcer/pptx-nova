import { hash } from './common.mjs'

// Protocol tests exercise loopback fixtures. No endpoint inherits a live approval.
export const catalog = {
  'openai-images': {
    endpoint: 'https://api.openai.com/v1',
    lastSimulation: '2026-12-19',
    revision: 'images/v1',
  },
  gemini: {
    endpoint: 'https://generativelanguage.googleapis.com/v1beta',
    lastSimulation: '2026-12-19',
    revision: 'interactions/2026-05-20',
  },
  seedream: {
    endpoint: 'https://ark.cn-beijing.volces.com/api/v3',
    lastSimulation: '2026-12-19',
    revision: 'ark/images/generations/v3',
  },
}

// Maintainer-reviewed records only. A successful probe cannot change this list.
const live = []
export function capabilityId(route) {
  const {
    type,
    model,
    baseUrl,
    sizes,
    format,
    quality,
    transparent,
    fixedJpeg,
    downloadOrigins,
    referencePolicy,
    maxMicrosPerRequest,
  } = route
  return hash({
    type,
    revision: catalog[type].revision,
    model,
    baseUrl,
    sizes,
    format,
    quality,
    transparent,
    fixedJpeg,
    downloadOrigins,
    referencePolicy,
    maxMicrosPerRequest,
  })
}
export function certification(route, records = live) {
  const id = capabilityId(route)
  return records.find((r) => r.id === id && r.model === route.model && r.date && r.evidence)
}
